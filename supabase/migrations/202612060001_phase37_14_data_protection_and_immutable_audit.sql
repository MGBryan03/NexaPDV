-- =============================================================================
-- ETAPA 37.14: PROTEÇÃO DE DADOS PESSOAIS (LGPD) E AUDITORIA IMUTÁVEL
-- =============================================================================

-- 1. Minimização e Consentimento Explícito (Opt-in) em public.customers
ALTER TABLE public.customers
  ALTER COLUMN consent_marketing SET DEFAULT false;

ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS legal_basis text NOT NULL DEFAULT 'execucao_contrato'
    CHECK (legal_basis IN ('execucao_contrato', 'consentimento', 'obrigacao_legal', 'legitimo_interesse')),
  ADD COLUMN IF NOT EXISTS consent_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS retention_until timestamptz,
  ADD COLUMN IF NOT EXISTS deletion_requested_at timestamptz,
  ADD COLUMN IF NOT EXISTS deletion_reason text;

-- 2. Política Formal de Acesso, Retenção, Exportação, Exclusão e Recuperação por Empresa
CREATE TABLE IF NOT EXISTS public.company_data_governance_policies (
  company_id uuid PRIMARY KEY REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_retention_months integer NOT NULL DEFAULT 60 CHECK (customer_retention_months >= 60),
  audit_log_retention_months integer NOT NULL DEFAULT 60 CHECK (audit_log_retention_months >= 60),
  recovery_window_days integer NOT NULL DEFAULT 30 CHECK (recovery_window_days BETWEEN 7 AND 90),
  mask_pii_for_operators boolean NOT NULL DEFAULT true,
  require_reason_for_export boolean NOT NULL DEFAULT true,
  require_reason_for_erasure boolean NOT NULL DEFAULT true,
  allow_customer_hard_delete_without_sales boolean NOT NULL DEFAULT true,
  dpo_name text,
  dpo_email text,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.company_data_governance_policies ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "company_governance_select" ON public.company_data_governance_policies;
CREATE POLICY "company_governance_select" ON public.company_data_governance_policies
  FOR SELECT TO authenticated
  USING (company_id = public.current_company_id() OR public.is_superadmin());

DROP POLICY IF EXISTS "company_governance_manage" ON public.company_data_governance_policies;
CREATE POLICY "company_governance_manage" ON public.company_data_governance_policies
  FOR ALL TO authenticated
  USING (
    (company_id = public.current_company_id() AND EXISTS (SELECT 1 FROM public.user_profiles up WHERE up.id = auth.uid() AND up.company_id = company_data_governance_policies.company_id AND up.status = 'ativo' AND up.role IN ('proprietario', 'gerente')))
    OR public.is_superadmin()
  )
  WITH CHECK (
    (company_id = public.current_company_id() AND EXISTS (SELECT 1 FROM public.user_profiles up WHERE up.id = auth.uid() AND up.company_id = company_data_governance_policies.company_id AND up.status = 'ativo' AND up.role IN ('proprietario', 'gerente')))
    OR public.is_superadmin()
  );

-- 3. Cofre Isolado de Recuperação Temporária (Backup de Contingência LGPD / Erro Operacional)
CREATE SCHEMA IF NOT EXISTS private_security;
REVOKE ALL ON SCHEMA private_security FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS private_security.customer_recovery_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  snapshot_data jsonb NOT NULL,
  reason text NOT NULL,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  restored_at timestamptz,
  restored_by uuid
);

REVOKE ALL ON TABLE private_security.customer_recovery_snapshots FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE private_security.customer_recovery_snapshots TO service_role;

-- 4. Evolução da Tabela de Auditoria com Todos os Campos Obrigatórios
-- Empresa, Usuário, Data e horário, Operação, Registro, Motivo, Origem, Resultado + Encadeamento SHA-256
ALTER TABLE public.audit_logs
  ADD COLUMN IF NOT EXISTS actor_email text,
  ADD COLUMN IF NOT EXISTS reason text,
  ADD COLUMN IF NOT EXISTS source_origin text NOT NULL DEFAULT 'web_app',
  ADD COLUMN IF NOT EXISTS terminal_id text,
  ADD COLUMN IF NOT EXISTS outcome text NOT NULL DEFAULT 'success'
    CHECK (outcome IN ('success', 'rejected', 'failure')),
  ADD COLUMN IF NOT EXISTS prev_hash text,
  ADD COLUMN IF NOT EXISTS entry_hash text;

ALTER TABLE public.security_logs
  ADD COLUMN IF NOT EXISTS source_origin text NOT NULL DEFAULT 'system',
  ADD COLUMN IF NOT EXISTS terminal_id text,
  ADD COLUMN IF NOT EXISTS outcome text NOT NULL DEFAULT 'rejected'
    CHECK (outcome IN ('success', 'rejected', 'failure'));

-- 5. Sanitizador Automático de Logs (Impede Gravar Senhas, Tokens ou Dados Financeiros Sensíveis)
CREATE OR REPLACE FUNCTION public.redact_sensitive_text(p_input text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_out text := p_input;
BEGIN
  IF v_out IS NULL THEN RETURN NULL; END IF;
  -- Redige Bearer tokens e JWTs
  v_out := regexp_replace(v_out, 'Bearer\s+[A-Za-z0-9\-_\.=]+', 'Bearer [REDACTED]', 'gi');
  v_out := regexp_replace(v_out, 'eyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+', '[REDACTED_JWT]', 'g');
  -- Redige pares chave=valor ou JSON contendo segredos/cartões
  v_out := regexp_replace(
    v_out,
    '("?(password|senha|pin|token|access_token|refresh_token|secret|api_key|private_jwk|private_key|cvv|cvc|card_number|numero_cartao|authorization)"?\s*[:=]\s*"?)[^",\}\s]+',
    '\1[REDACTED]',
    'gi'
  );
  RETURN v_out;
END;
$$;

CREATE OR REPLACE FUNCTION public.sanitize_audit_jsonb(p_data jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_key text;
  v_val jsonb;
  v_result jsonb := '{}'::jsonb;
  v_arr jsonb := '[]'::jsonb;
BEGIN
  IF p_data IS NULL THEN RETURN NULL; END IF;

  IF jsonb_typeof(p_data) = 'object' THEN
    FOR v_key, v_val IN SELECT * FROM jsonb_each(p_data) LOOP
      IF lower(v_key) ~ '(password|senha|pin|token|secret|api_key|private_jwk|private_key|cvv|cvc|card_number|numero_cartao|authorization|hash_senha)' THEN
        v_result := v_result || jsonb_build_object(v_key, '[REDACTED]');
      ELSE
        v_result := v_result || jsonb_build_object(v_key, public.sanitize_audit_jsonb(v_val));
      END IF;
    END LOOP;
    RETURN v_result;
  ELSIF jsonb_typeof(p_data) = 'array' THEN
    FOR v_val IN SELECT * FROM jsonb_array_elements(p_data) LOOP
      v_arr := v_arr || jsonb_build_array(public.sanitize_audit_jsonb(v_val));
    END LOOP;
    RETURN v_arr;
  ELSIF jsonb_typeof(p_data) = 'string' THEN
    RETURN to_jsonb(public.redact_sensitive_text(p_data #>> '{}'));
  ELSE
    RETURN p_data;
  END IF;
END;
$$;

-- 6. Trigger de Sanitização + Encadeamento Criptográfico SHA-256 + Timestamp do Servidor
CREATE OR REPLACE FUNCTION public.trg_audit_logs_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prev_hash text;
  v_email text;
BEGIN
  NEW.created_at := now();
  IF NEW.user_id IS NULL THEN
    NEW.user_id := auth.uid();
  END IF;

  IF NEW.actor_email IS NULL AND NEW.user_id IS NOT NULL THEN
    SELECT email INTO v_email FROM auth.users WHERE id = NEW.user_id;
    NEW.actor_email := v_email;
  END IF;

  NEW.old_data := public.sanitize_audit_jsonb(NEW.old_data);
  NEW.new_data := public.sanitize_audit_jsonb(NEW.new_data);
  NEW.details := public.redact_sensitive_text(NEW.details);
  NEW.reason := public.redact_sensitive_text(NEW.reason);

  SELECT entry_hash INTO v_prev_hash
  FROM public.audit_logs
  WHERE company_id IS NOT DISTINCT FROM NEW.company_id
  ORDER BY created_at DESC, id DESC
  LIMIT 1;

  NEW.prev_hash := COALESCE(v_prev_hash, 'GENESIS');
  NEW.entry_hash := encode(
    extensions.digest(
      convert_to(
        NEW.prev_hash || '|' ||
        COALESCE(NEW.company_id::text, 'SYSTEM') || '|' ||
        COALESCE(NEW.user_id::text, 'ANON') || '|' ||
        NEW.created_at::text || '|' ||
        NEW.action || '|' ||
        NEW.entity_type || '|' ||
        COALESCE(NEW.entity_id::text, '') || '|' ||
        COALESCE(NEW.reason, '') || '|' ||
        COALESCE(NEW.source_origin, '') || '|' ||
        COALESCE(NEW.terminal_id, '') || '|' ||
        NEW.outcome,
        'UTF8'
      ),
      'sha256'
    ),
    'hex'
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_logs_sanitized_chain ON public.audit_logs;
CREATE TRIGGER trg_audit_logs_sanitized_chain
  BEFORE INSERT ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.trg_audit_logs_before_insert();

CREATE OR REPLACE FUNCTION public.trg_security_logs_before_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.created_at := now();
  IF NEW.user_id IS NULL THEN NEW.user_id := auth.uid(); END IF;
  NEW.details := public.redact_sensitive_text(NEW.details);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_security_logs_sanitize ON public.security_logs;
CREATE TRIGGER trg_security_logs_sanitize
  BEFORE INSERT ON public.security_logs
  FOR EACH ROW EXECUTE FUNCTION public.trg_security_logs_before_insert();

-- 7. Proteção de Imutabilidade Absoluta (Append-Only) nos Registros de Auditoria
CREATE OR REPLACE FUNCTION public.prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Registros de auditoria são imutáveis (append-only) e protegidos por política de integridade.';
END;
$$;

REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.audit_logs FROM PUBLIC, anon, authenticated;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.security_logs FROM PUBLIC, anon, authenticated;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.superadmin_audit_logs FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_immutable_audit_logs ON public.audit_logs;
CREATE TRIGGER trg_immutable_audit_logs
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

DROP TRIGGER IF EXISTS trg_immutable_security_logs ON public.security_logs;
CREATE TRIGGER trg_immutable_security_logs
  BEFORE UPDATE OR DELETE ON public.security_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

DROP TRIGGER IF EXISTS trg_immutable_superadmin_audit_logs ON public.superadmin_audit_logs;
CREATE TRIGGER trg_immutable_superadmin_audit_logs
  BEFORE UPDATE OR DELETE ON public.superadmin_audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.prevent_audit_log_mutation();

-- 8. RPC Padronizada de Registro de Auditoria (8 Campos Obrigatórios + Sanitização)
CREATE OR REPLACE FUNCTION public.record_audit_event(
  p_action text,
  p_entity_type text,
  p_entity_id uuid DEFAULT NULL,
  p_old_data jsonb DEFAULT NULL,
  p_new_data jsonb DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_source_origin text DEFAULT 'web_app',
  p_terminal_id text DEFAULT NULL,
  p_outcome text DEFAULT 'success',
  p_details text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id uuid;
  v_user_id uuid;
  v_audit_id uuid;
BEGIN
  v_user_id := auth.uid();
  v_company_id := public.current_company_id();

  IF p_outcome NOT IN ('success', 'rejected', 'failure') THEN
    RAISE EXCEPTION 'Outcome inválido para auditoria: %', p_outcome;
  END IF;

  INSERT INTO public.audit_logs (
    company_id, user_id, entity_type, entity_id, action,
    old_data, new_data, reason, source_origin, terminal_id, outcome, details
  )
  VALUES (
    v_company_id, v_user_id, p_entity_type, p_entity_id, p_action,
    p_old_data, p_new_data, p_reason,
    COALESCE(NULLIF(trim(p_source_origin), ''), 'web_app'),
    NULLIF(trim(p_terminal_id), ''), p_outcome, p_details
  )
  RETURNING id INTO v_audit_id;

  RETURN v_audit_id;
END;
$$;

-- 9. Exportação Portável de Dados Pessoais do Titular (LGPD Art. 18, V)
CREATE OR REPLACE FUNCTION public.export_customer_personal_data(
  p_customer_id uuid,
  p_reason text,
  p_source_origin text DEFAULT 'web_app',
  p_terminal_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id uuid;
  v_customer record;
  v_sales jsonb;
  v_ledger jsonb;
  v_export jsonb;
BEGIN
  v_company_id := public.current_company_id();
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) < 5 THEN
    PERFORM public.record_audit_event(
      'lgpd_export_customer', 'customer', p_customer_id, NULL, NULL,
      p_reason, p_source_origin, p_terminal_id, 'rejected',
      'Exportação recusada por ausência de justificativa válida.'
    );
    RAISE EXCEPTION 'Justificativa obrigatória (mínimo 5 caracteres) para exportar dados pessoais.';
  END IF;

  SELECT * INTO v_customer
  FROM public.customers
  WHERE id = p_customer_id AND company_id = v_company_id;

  IF NOT FOUND THEN
    PERFORM public.record_audit_event(
      'lgpd_export_customer', 'customer', p_customer_id, NULL, NULL,
      p_reason, p_source_origin, p_terminal_id, 'rejected',
      'Cliente não encontrado ou pertence a outra empresa.'
    );
    RAISE EXCEPTION 'Titular não encontrado.';
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'sale_id', s.id, 'created_at', s.created_at, 'total', s.total, 'status', s.status
  ) ORDER BY s.created_at DESC), '[]'::jsonb)
  INTO v_sales
  FROM public.sales s
  WHERE s.company_id = v_company_id AND s.customer_id = p_customer_id;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', l.id, 'type', l.entry_type, 'amount', l.amount, 'created_at', l.created_at
  ) ORDER BY l.created_at DESC), '[]'::jsonb)
  INTO v_ledger
  FROM public.customer_ledger l
  WHERE l.company_id = v_company_id AND l.customer_id = p_customer_id;

  v_export := jsonb_build_object(
    'schema_version', 'LGPD-PORTABILITY-V1',
    'exported_at', now(),
    'company_id', v_company_id,
    'data_subject', jsonb_build_object(
      'id', v_customer.id, 'full_name', v_customer.full_name, 'document', v_customer.document,
      'email', v_customer.email, 'phone', v_customer.phone, 'birth_date', v_customer.birth_date,
      'address', v_customer.address, 'neighborhood', v_customer.neighborhood, 'city', v_customer.city,
      'legal_basis', v_customer.legal_basis, 'consent_marketing', v_customer.consent_marketing,
      'consent_updated_at', v_customer.consent_updated_at, 'anonymized_at', v_customer.anonymized_at,
      'created_at', v_customer.created_at
    ),
    'financial_and_loyalty_summary', jsonb_build_object(
      'points_balance', v_customer.points_balance, 'cashback_balance', v_customer.cashback_balance,
      'credit_limit', v_customer.credit_limit, 'fiado_balance', v_customer.fiado_balance
    ),
    'sales_history', v_sales,
    'ledger_history', v_ledger
  );

  PERFORM public.record_audit_event(
    'lgpd_export_customer', 'customer', p_customer_id, NULL,
    jsonb_build_object('exported_sales_count', jsonb_array_length(v_sales)),
    p_reason, p_source_origin, p_terminal_id, 'success',
    'Portabilidade de dados pessoais exportada.'
  );

  RETURN v_export;
END;
$$;

-- 10. Exclusão / Anonimização Controlada pela LGPD (Art. 16 e Art. 18, VI)
CREATE OR REPLACE FUNCTION public.process_customer_lgpd_erasure(
  p_customer_id uuid,
  p_reason text,
  p_source_origin text DEFAULT 'web_app',
  p_terminal_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id uuid;
  v_customer record;
  v_sales_count integer := 0;
  v_recovery_days integer := 30;
  v_mode text;
  v_snapshot_id uuid;
BEGIN
  v_company_id := public.current_company_id();
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) < 5 THEN
    PERFORM public.record_audit_event(
      'lgpd_erasure_customer', 'customer', p_customer_id, NULL, NULL,
      p_reason, p_source_origin, p_terminal_id, 'rejected',
      'Solicitação recusada: justificativa obrigatória ausente.'
    );
    RAISE EXCEPTION 'Informe o motivo formal da exclusão/anonimização (mínimo 5 caracteres).';
  END IF;

  SELECT * INTO v_customer
  FROM public.customers
  WHERE id = p_customer_id AND company_id = v_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    PERFORM public.record_audit_event(
      'lgpd_erasure_customer', 'customer', p_customer_id, NULL, NULL,
      p_reason, p_source_origin, p_terminal_id, 'rejected',
      'Cliente não encontrado.'
    );
    RAISE EXCEPTION 'Cliente não encontrado.';
  END IF;

  IF COALESCE(v_customer.fiado_balance, 0) > 0 THEN
    PERFORM public.record_audit_event(
      'lgpd_erasure_customer', 'customer', p_customer_id, NULL, NULL,
      p_reason, p_source_origin, p_terminal_id, 'rejected',
      'Bloqueado por saldo devedor (fiado) em aberto.'
    );
    RAISE EXCEPTION 'Exclusão/anonimização bloqueada: cliente possui saldo de fiado em aberto.';
  END IF;

  SELECT COALESCE(recovery_window_days, 30) INTO v_recovery_days
  FROM public.company_data_governance_policies
  WHERE company_id = v_company_id;

  INSERT INTO private_security.customer_recovery_snapshots (
    company_id, customer_id, snapshot_data, reason, created_by, expires_at
  )
  VALUES (
    v_company_id, p_customer_id, to_jsonb(v_customer), p_reason, auth.uid(),
    now() + make_interval(days => COALESCE(v_recovery_days, 30))
  )
  RETURNING id INTO v_snapshot_id;

  SELECT count(*) INTO v_sales_count
  FROM public.sales
  WHERE company_id = v_company_id AND customer_id = p_customer_id;

  IF v_sales_count > 0 THEN
    v_mode := 'anonymized_fiscal_retention';
    UPDATE public.customers
    SET
      full_name = 'Titular Anonimizado #' || substr(id::text, 1, 6),
      phone = NULL, email = NULL, document = NULL, birth_date = NULL,
      address = NULL, neighborhood = NULL, city = NULL,
      delivery_notes = NULL, preferences = NULL,
      consent_marketing = false, legal_basis = 'obrigacao_legal',
      anonymized_at = now(), deletion_requested_at = now(),
      deletion_reason = p_reason, updated_at = now()
    WHERE id = p_customer_id AND company_id = v_company_id;
  ELSE
    v_mode := 'hard_deleted';
    DELETE FROM public.customers
    WHERE id = p_customer_id AND company_id = v_company_id;
  END IF;

  PERFORM public.record_audit_event(
    'lgpd_erasure_customer', 'customer', p_customer_id,
    jsonb_build_object('had_sales', v_sales_count > 0, 'sales_count', v_sales_count),
    jsonb_build_object('erasure_mode', v_mode, 'recovery_snapshot_id', v_snapshot_id),
    p_reason, p_source_origin, p_terminal_id, 'success',
    'Processo de eliminação/anonimização LGPD concluído.'
  );

  RETURN jsonb_build_object(
    'ok', true, 'mode', v_mode,
    'recovery_snapshot_id', v_snapshot_id,
    'recovery_window_days', COALESCE(v_recovery_days, 30)
  );
END;
$$;

-- 11. Recuperação Auditada (Restauração pelo Proprietário dentro da Janela de Contingência)
CREATE OR REPLACE FUNCTION public.recover_customer_snapshot(
  p_snapshot_id uuid,
  p_reason text,
  p_source_origin text DEFAULT 'web_app',
  p_terminal_id text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_company_id uuid;
  v_snap record;
  v_data jsonb;
BEGIN
  v_company_id := public.current_company_id();
  IF v_company_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.user_profiles up WHERE up.id = auth.uid() AND up.company_id = v_company_id AND up.status = 'ativo' AND up.role = 'proprietario') THEN
    PERFORM public.record_audit_event(
      'lgpd_recover_customer', 'customer', NULL, NULL, NULL,
      p_reason, p_source_origin, p_terminal_id, 'rejected',
      'Somente o proprietário pode executar recuperação de snapshot.'
    );
    RAISE EXCEPTION 'Apenas o proprietário do estabelecimento pode restaurar dados de contingência.';
  END IF;

  IF p_reason IS NULL OR length(trim(p_reason)) < 5 THEN
    RAISE EXCEPTION 'Justificativa obrigatória para recuperação de dados.';
  END IF;

  SELECT * INTO v_snap
  FROM private_security.customer_recovery_snapshots
  WHERE id = p_snapshot_id AND company_id = v_company_id
  FOR UPDATE;

  IF NOT FOUND OR v_snap.restored_at IS NOT NULL OR v_snap.expires_at < now() THEN
    PERFORM public.record_audit_event(
      'lgpd_recover_customer', 'customer', NULL, NULL, NULL,
      p_reason, p_source_origin, p_terminal_id, 'rejected',
      'Snapshot inexistente, já restaurado ou prazo de retenção expirado.'
    );
    RAISE EXCEPTION 'Snapshot indisponível ou expirado para recuperação.';
  END IF;

  v_data := v_snap.snapshot_data;

  INSERT INTO public.customers (
    id, company_id, full_name, phone, email, document, birth_date,
    address, neighborhood, city, delivery_notes, preferences,
    points_balance, cashback_balance, credit_limit, fiado_balance,
    consent_marketing, legal_basis, anonymized_at, created_at, updated_at
  )
  VALUES (
    (v_data->>'id')::uuid, v_company_id, v_data->>'full_name',
    v_data->>'phone', v_data->>'email', v_data->>'document',
    NULLIF(v_data->>'birth_date', '')::date,
    v_data->>'address', v_data->>'neighborhood', v_data->>'city',
    v_data->>'delivery_notes', v_data->>'preferences',
    COALESCE((v_data->>'points_balance')::integer, 0),
    COALESCE((v_data->>'cashback_balance')::numeric, 0),
    COALESCE((v_data->>'credit_limit')::numeric, 0),
    COALESCE((v_data->>'fiado_balance')::numeric, 0),
    COALESCE((v_data->>'consent_marketing')::boolean, false),
    COALESCE(v_data->>'legal_basis', 'execucao_contrato'),
    NULL, COALESCE((v_data->>'created_at')::timestamptz, now()), now()
  )
  ON CONFLICT (id) DO UPDATE SET
    full_name = EXCLUDED.full_name, phone = EXCLUDED.phone, email = EXCLUDED.email,
    document = EXCLUDED.document, birth_date = EXCLUDED.birth_date,
    address = EXCLUDED.address, neighborhood = EXCLUDED.neighborhood, city = EXCLUDED.city,
    delivery_notes = EXCLUDED.delivery_notes, preferences = EXCLUDED.preferences,
    consent_marketing = EXCLUDED.consent_marketing, legal_basis = EXCLUDED.legal_basis,
    anonymized_at = NULL, updated_at = now();

  UPDATE private_security.customer_recovery_snapshots
  SET restored_at = now(), restored_by = auth.uid()
  WHERE id = p_snapshot_id;

  PERFORM public.record_audit_event(
    'lgpd_recover_customer', 'customer', (v_data->>'id')::uuid, NULL,
    jsonb_build_object('snapshot_id', p_snapshot_id),
    p_reason, p_source_origin, p_terminal_id, 'success',
    'Dados do cliente restaurados a partir de snapshot de contingência.'
  );

  RETURN jsonb_build_object('ok', true, 'customer_id', v_data->>'id');
END;
$$;

REVOKE ALL ON FUNCTION public.record_audit_event(text, text, uuid, jsonb, jsonb, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_audit_event(text, text, uuid, jsonb, jsonb, text, text, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.export_customer_personal_data(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.export_customer_personal_data(uuid, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.process_customer_lgpd_erasure(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.process_customer_lgpd_erasure(uuid, text, text, text) TO authenticated;

REVOKE ALL ON FUNCTION public.recover_customer_snapshot(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.recover_customer_snapshot(uuid, text, text, text) TO authenticated;
