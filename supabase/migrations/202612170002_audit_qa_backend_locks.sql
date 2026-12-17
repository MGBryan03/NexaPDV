-- ============================================================================
-- Migration 70 — QA visual 17/12/2026: travas de backend (decisão Miguel:
-- antes da virada). A tela já escondia; a RPC direta entregava/permitia:
--  1. esperado/composição do fechamento cego a gerencial com caixa aberto;
--  2. Financeiro (can_view_profits) movimentando gaveta alheia;
--  3. reversão com _cash_session_id de outro operador + rate-limit do PIN
--     depois da validação (tentativa errada nunca contava: RAISE desfazia);
--  4. config fiscal/CSC por proprietário (modelo: só superadmin Nexa);
--  5. justificativa significativa só na UI (fatura/aprovação/inspeção).
-- Extra da varredura: PIN do gerente legível por qualquer membro em
-- companies.manager_pin — sai da tabela legível para tabela privada.
-- Residual registrado (não é correção mínima): RLS de vendas/pagamentos é
-- company-wide; somar sale_payments via PostgREST reconstrói o esperado.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Helpers
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_meaningful_justification(
  p_text text, p_min_length integer DEFAULT 10)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  WITH n AS (
    SELECT trim(regexp_replace(coalesce(p_text, ''), '\s+', ' ', 'g')) AS t
  )
  SELECT char_length(t) >= p_min_length
     AND char_length(regexp_replace(t, '[^A-Za-zÀ-ÿ]', '', 'g'))
         >= least(8, p_min_length)
     AND regexp_replace(t, ' ', '', 'g') !~ '^(.)\1+$'
     AND (SELECT count(*) FROM regexp_split_to_table(t, ' ') AS w
           WHERE w ~ '[A-Za-zÀ-ÿ]{2,}') >= 2
  FROM n;
$$;
REVOKE ALL ON FUNCTION public.is_meaningful_justification(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_meaningful_justification(text, integer)
  TO authenticated, service_role;

-- Máscara única do fechamento cego aberto: esperado e composição inteira.
CREATE OR REPLACE FUNCTION public.cash_summary_mask_blind(_summary jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT _summary || jsonb_build_object(
    'blind', true,
    'expected_cash', NULL,
    'cash_sales', NULL,
    'by_method', '{}'::jsonb,
    'gross_sales', NULL,
    'refunds_gross', NULL,
    'net_sales', NULL,
    'suprimento', NULL,
    'sangria', NULL,
    'cash_refunds', NULL,
    'title_receipts', NULL,
    'title_payments', NULL,
    'movements', '[]'::jsonb
  );
$$;
REVOKE ALL ON FUNCTION public.cash_summary_mask_blind(jsonb)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cash_summary_mask_blind(jsonb) TO service_role;

-- Patch cirúrgico com prova: se o trecho esperado não existir, a migration
-- falha em vez de fingir que corrigiu.
CREATE OR REPLACE FUNCTION public._qa70_patch(
  _fn regprocedure, _old text, _new text)
RETURNS void
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  -- Corpos aplicados via Windows podem vir com CRLF (dev): normaliza.
  _def text := replace(pg_get_functiondef(_fn), E'\r\n', E'\n');
BEGIN
  IF position(_old IN _def) = 0 THEN
    RAISE EXCEPTION 'QA70: trecho não encontrado em % — migration abortada.', _fn;
  END IF;
  EXECUTE replace(_def, _old, _new);
END;
$$;
REVOKE ALL ON FUNCTION public._qa70_patch(regprocedure, text, text)
  FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 1. Fechamento cego: ninguém recebe esperado/composição com caixa aberto
--    (nem gerencial, nem proprietário, nem superadmin — igual à tela).
--    Após fechar, a conferência revela (regra existente).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_cash_session_summary(_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.auth_company_id();
  _session record;
  _summary jsonb;
BEGIN
  IF auth.uid() IS NULL OR _comp IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;
  SELECT * INTO _session
  FROM public.cash_sessions
  WHERE id = _session_id AND company_id = _comp;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sessão de caixa não encontrada nesta empresa.';
  END IF;
  IF _session.user_id <> auth.uid()
     AND public.cash_close_mode() <> 'any'
     AND NOT public.has_company_permission('can_view_profits') THEN
    RAISE EXCEPTION 'Sem permissão para ver o caixa de outro operador.';
  END IF;

  _summary := public.cash_session_summary_data(_session_id);
  IF COALESCE(_session.blind_closing, false) AND _session.status = 'open' THEN
    RETURN public.cash_summary_mask_blind(_summary);
  END IF;
  RETURN _summary || jsonb_build_object('blind', false);
END;
$function$;
REVOKE ALL ON FUNCTION public.get_cash_session_summary(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_cash_session_summary(uuid)
  TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 2. Gaveta alheia: só close_cash_mode='any' (gerente/proprietário/superadmin).
--    Financeiro (can_view_profits, close='none') não sangra/supre caixa alheio.
--    Retorno mascarado no cego aberto; erro de sangria sem oráculo de valor.
-- ----------------------------------------------------------------------------
SELECT public._qa70_patch(
  'public.register_cash_movement_tx(uuid, text, numeric, text, uuid)',
  $old$  IF _session.user_id <> _uid
     AND public.cash_close_mode() <> 'any'
     AND NOT public.has_company_permission('can_view_profits') THEN
    RAISE EXCEPTION 'Sem permissão para movimentar o caixa de outro operador.';
  END IF;$old$,
  $new$  IF _session.user_id <> _uid
     AND public.cash_close_mode() <> 'any' THEN
    RAISE EXCEPTION 'Sem permissão para movimentar o caixa de outro operador.';
  END IF;$new$);

SELECT public._qa70_patch(
  'public.register_cash_movement_tx(uuid, text, numeric, text, uuid)',
  $old$    IF ROUND(_amount, 2) > (_summary ->> 'expected_cash')::numeric + 0.009 THEN
      RAISE EXCEPTION 'Sangria de % maior que o esperado na gaveta (%).',
        ROUND(_amount, 2), (_summary ->> 'expected_cash')::numeric;
    END IF;$old$,
  $new$    IF ROUND(_amount, 2) > (_summary ->> 'expected_cash')::numeric + 0.009 THEN
      IF COALESCE(_session.blind_closing, false) THEN
        RAISE EXCEPTION 'Sangria maior que o disponível na gaveta.';
      END IF;
      RAISE EXCEPTION 'Sangria de % maior que o esperado na gaveta (%).',
        ROUND(_amount, 2), (_summary ->> 'expected_cash')::numeric;
    END IF;$new$);

SELECT public._qa70_patch(
  'public.register_cash_movement_tx(uuid, text, numeric, text, uuid)',
  $old$  RETURN jsonb_build_object(
    'movement_id', _movement_id,
    'bank_movement_id', _ledger_id,
    'summary', public.cash_session_summary_data(_session_id)
  );$old$,
  $new$  _summary := public.cash_session_summary_data(_session_id);
  IF COALESCE(_session.blind_closing, false) THEN
    _summary := public.cash_summary_mask_blind(_summary);
  END IF;
  RETURN jsonb_build_object(
    'movement_id', _movement_id,
    'bank_movement_id', _ledger_id,
    'summary', _summary
  );$new$);

-- Abertura de sessão cega: summary de retorno também mascarado.
SELECT public._qa70_patch(
  'public.open_cash_session_tx(numeric, uuid, text, text, boolean)',
  $old$    'pending_cash_remaining', _remaining_pending,
    'summary', public.cash_session_summary_data(_session.id)$old$,
  $new$    'pending_cash_remaining', _remaining_pending,
    'summary', CASE WHEN COALESCE(_session.blind_closing, false)
      THEN public.cash_summary_mask_blind(
             public.cash_session_summary_data(_session.id))
      ELSE public.cash_session_summary_data(_session.id) END$new$);

-- Fechamento cego: quem fecha sem visão gerencial não recebe esperado/
-- diferença no retorno (a conferência gerencial posterior revela).
SELECT public._qa70_patch(
  'public.close_cash_session_tx(uuid, numeric, text)',
  $old$  RETURN jsonb_build_object(
    'session', to_jsonb(_session),
    'expected_amount', _expected,
    'counted_amount', ROUND(_counted_amount, 2),
    'difference_amount', _difference,
    'summary', public.cash_session_summary_data(_session_id)
  );$old$,
  $new$  IF COALESCE(_session.blind_closing, false)
     AND public.cash_close_mode() <> 'any'
     AND NOT public.has_company_permission('can_view_profits') THEN
    RETURN jsonb_build_object(
      'session', to_jsonb(_session)
        - 'expected_amount' - 'difference_amount',
      'expected_amount', NULL,
      'counted_amount', ROUND(_counted_amount, 2),
      'difference_amount', NULL,
      'blind', true,
      'summary', public.cash_summary_mask_blind(
                   public.cash_session_summary_data(_session_id))
    );
  END IF;
  RETURN jsonb_build_object(
    'session', to_jsonb(_session),
    'expected_amount', _expected,
    'counted_amount', ROUND(_counted_amount, 2),
    'difference_amount', _difference,
    'summary', public.cash_session_summary_data(_session_id)
  );$new$);

-- ----------------------------------------------------------------------------
-- 3. PIN do gerente fora da tabela legível + reversão travada
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.company_manager_pins (
  company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  pin text NOT NULL,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.company_manager_pins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.company_manager_pins FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.company_manager_pins TO service_role;

INSERT INTO public.company_manager_pins (company_id, pin)
SELECT id, trim(manager_pin) FROM public.companies
WHERE NULLIF(trim(coalesce(manager_pin, '')), '') IS NOT NULL
ON CONFLICT (company_id) DO NOTHING;
UPDATE public.companies SET manager_pin = NULL
WHERE manager_pin IS NOT NULL;

CREATE OR REPLACE FUNCTION public.has_manager_pin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.company_manager_pins
    WHERE company_id = public.auth_company_id()
  );
$$;
REVOKE ALL ON FUNCTION public.has_manager_pin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_manager_pin() TO authenticated, service_role;

SELECT public._qa70_patch(
  'public.set_manager_pin(text)',
  $old$  UPDATE public.companies SET manager_pin = trim(_new_pin) WHERE id = _comp;$old$,
  $new$  INSERT INTO public.company_manager_pins (company_id, pin, updated_by)
  VALUES (_comp, trim(_new_pin), auth.uid())
  ON CONFLICT (company_id) DO UPDATE
    SET pin = EXCLUDED.pin, updated_by = EXCLUDED.updated_by, updated_at = now();
  UPDATE public.companies SET manager_pin = NULL WHERE id = _comp;$new$);

-- Reversão: PIN lido da tabela privada; rate-limit ANTES de comparar e
-- tentativa errada RETORNA (commita contador+log) em vez de RAISE (rollback).
SELECT public._qa70_patch(
  'public.reverse_sale_tx(uuid, text, text, text, jsonb, text, jsonb, numeric, uuid, uuid)',
  $old$  IF _mode = 'pin' THEN
    SELECT manager_pin INTO _real_pin FROM public.companies WHERE id = _comp;$old$,
  $new$  IF _mode = 'pin' THEN
    PERFORM public.check_rate_limit('reverse_sale_pin', 5, 60);
    SELECT pin INTO _real_pin FROM public.company_manager_pins
    WHERE company_id = _comp;$new$);

SELECT public._qa70_patch(
  'public.reverse_sale_tx(uuid, text, text, text, jsonb, text, jsonb, numeric, uuid, uuid)',
  $old$      INSERT INTO public.security_logs (user_id, company_id, event_type, details)
      VALUES (_uid, _comp, 'INVALID_MANAGER_PIN',
        'Tentativa de ' || _kind_norm || ' com PIN de gerente incorreto na venda: ' || coalesce(_sale_id::text, 'null'));
      RAISE EXCEPTION 'PIN do gerente inválido. Autorização negada.';$old$,
  $new$      INSERT INTO public.security_logs (user_id, company_id, event_type, details)
      VALUES (_uid, _comp, 'INVALID_MANAGER_PIN',
        'Tentativa de ' || _kind_norm || ' com PIN de gerente incorreto na venda: ' || coalesce(_sale_id::text, 'null'));
      -- Retorno (não RAISE): contador do rate-limit e log precisam commitar.
      RETURN jsonb_build_object('ok', false, 'code', 'INVALID_MANAGER_PIN',
        'error', 'PIN do gerente inválido. Autorização negada.');$new$);

-- Reversão: sessão de caixa informada tem que ser do próprio operador
-- (regra estrita do checkout; front nunca envia o parâmetro).
SELECT public._qa70_patch(
  'public.reverse_sale_tx(uuid, text, text, text, jsonb, text, jsonb, numeric, uuid, uuid)',
  $old$  _hash := md5(jsonb_build_object($old$,
  $new$  IF _cash_session_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.cash_sessions
    WHERE id = _cash_session_id AND company_id = _comp AND user_id <> _uid
  ) THEN
    RAISE EXCEPTION 'Sessão de caixa pertence a outro operador.';
  END IF;

  _hash := md5(jsonb_build_object($new$);

SELECT public._qa70_patch(
  'public.reverse_sale_tx(uuid, text, text, text, jsonb, text, jsonb, numeric, uuid, uuid)',
  $old$        SELECT * INTO _session FROM public.cash_sessions
        WHERE id = _cash_session_id AND company_id = _comp
        FOR UPDATE;$old$,
  $new$        SELECT * INTO _session FROM public.cash_sessions
        WHERE id = _cash_session_id AND company_id = _comp AND user_id = _uid
        FOR UPDATE;$new$);

-- Wrapper legado void não pode virar no-op silencioso com PIN inválido.
CREATE OR REPLACE FUNCTION public.cancel_sale(
  _sale_id uuid,
  _reason text DEFAULT 'Cancelamento operacional'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _result jsonb;
BEGIN
  _result := public.reverse_sale_tx(
    _sale_id := _sale_id,
    _kind := 'cancelamento',
    _reason := _reason
  );
  IF coalesce(_result ->> 'ok', 'true') = 'false' THEN
    RAISE EXCEPTION '%', coalesce(_result ->> 'error', 'Reversão negada.');
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION public.cancel_sale(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_sale(uuid, text)
  TO authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Fiscal/CSC: só superadmin Nexa (platform_staff nexa_admin ativo).
--    Proprietário/caixa não lê config, não grava emitente/provedor/CSC,
--    não auto-verifica homologação nem auto-aprova produção.
--    Consulta de notas emitidas (fiscal_documents) continua do cliente.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.assert_fiscal_config_permission(p_company_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_nexa_superadmin_actor() THEN
    RAISE EXCEPTION 'Acesso negado: módulo fiscal é exclusivo do Administrador Nexa.'
      USING ERRCODE = '42501';
  END IF;
  RETURN auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.assert_fiscal_config_permission(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assert_fiscal_config_permission(uuid)
  TO service_role;

SELECT public._qa70_patch(
  'public.get_fiscal_config_tx(uuid)',
  $old$  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Acesso negado: autenticação obrigatória.';
  END IF;
  IF p_company_id IS DISTINCT FROM public.current_company_id()
     AND NOT public.is_superadmin() THEN
    RAISE EXCEPTION 'Acesso negado: empresa fora do contexto do operador.';
  END IF;
  IF NOT (public.has_company_permission('can_configure_company')
          OR public.has_company_permission('can_sell')
          OR public.is_superadmin()) THEN
    RAISE EXCEPTION 'Acesso negado: sem permissão para ler a configuração fiscal.';
  END IF;$old$,
  $new$  IF NOT public.is_nexa_superadmin_actor() THEN
    RAISE EXCEPTION 'Acesso negado: módulo fiscal é exclusivo do Administrador Nexa.'
      USING ERRCODE = '42501';
  END IF;$new$);

-- Acesso direto às tabelas de config: só superadmin (sem amarrar à empresa
-- do perfil, para configurar o cliente). Escrita da UI é via RPC.
DO $$
DECLARE
  t text;
  op text;
BEGIN
  FOREACH t IN ARRAY ARRAY['fiscal_settings', 'fiscal_providers',
                           'product_fiscal_profiles']
  LOOP
    FOREACH op IN ARRAY ARRAY['select', 'insert', 'update', 'delete']
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I',
                     t || '_' || op, t);
    END LOOP;
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated '
      'USING (public.is_nexa_superadmin_actor())', t || '_select', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR INSERT TO authenticated '
      'WITH CHECK (public.is_nexa_superadmin_actor())', t || '_insert', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR UPDATE TO authenticated '
      'USING (public.is_nexa_superadmin_actor()) '
      'WITH CHECK (public.is_nexa_superadmin_actor())', t || '_update', t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR DELETE TO authenticated '
      'USING (public.is_nexa_superadmin_actor())', t || '_delete', t);
  END LOOP;
END $$;
REVOKE INSERT, UPDATE, DELETE ON public.fiscal_settings FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. Justificativa significativa no banco (espelho da UI): fatura,
--    alteração manual de assinatura e inspeção de empresa.
--    Funções internas com texto gerado pelo sistema ficam fora.
-- ----------------------------------------------------------------------------
SELECT public._qa70_patch(
  'public.superadmin_review_invoice(uuid, text, text, text)',
  $old$  IF length(v_just) < 10 THEN
    RAISE EXCEPTION 'Justificativa obrigatória (mínimo 10 caracteres) para auditoria.';
  END IF;$old$,
  $new$  IF NOT public.is_meaningful_justification(v_just, 10) THEN
    RAISE EXCEPTION 'Informe uma justificativa de verdade (mínimo 10 caracteres, com palavras) para auditoria.';
  END IF;$new$);

SELECT public._qa70_patch(
  'public.superadmin_update_subscription(uuid, text, text, timestamptz, text, text, text, text, text, text, text)',
  $old$  IF length(trim(coalesce(_justification, ''))) < 10 THEN
    RAISE EXCEPTION 'Justificativa obrigatória (mínimo 10 caracteres) para auditoria.';
  END IF;$old$,
  $new$  IF NOT public.is_meaningful_justification(_justification, 10) THEN
    RAISE EXCEPTION 'Informe uma justificativa de verdade (mínimo 10 caracteres, com palavras) para auditoria.';
  END IF;$new$);

SELECT public._qa70_patch(
  'public.superadmin_inspect_company(uuid, text)',
  $old$  IF length(trim(coalesce(_justification, ''))) < 15 THEN
    RAISE EXCEPTION 'Informe uma justificativa detalhada (mínimo 15 caracteres) antes de acessar dados do cliente.';
  END IF;$old$,
  $new$  IF NOT public.is_meaningful_justification(_justification, 15) THEN
    RAISE EXCEPTION 'Informe uma justificativa detalhada (mínimo 15 caracteres, com palavras) antes de acessar dados do cliente.';
  END IF;$new$);

DROP FUNCTION public._qa70_patch(regprocedure, text, text);
