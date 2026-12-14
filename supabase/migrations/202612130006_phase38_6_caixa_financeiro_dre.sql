-- ============================================================================
-- FASE 38.6 — CAIXA (38.14) + FINANCEIRO / CONTAS / DRE (38.16)
-- ----------------------------------------------------------------------------
-- Diagnóstico corrigido (auditoria Fase 38 + estado após unidades 1-5):
-- * esperado da gaveta era calculado no frontend buscando
--   sales.cash_session_id/total_amount (espelhos) e agrupando pelo método
--   primário: venda dividida perdia o dinheiro, devolução em dinheiro
--   (cash_movements kind='estorno_venda', unidade 4) não subtraía e o
--   fechamento gravava esperado/diferença vindos do cliente, sem validação;
-- * financeiro era cadastro manual paralelo: baixa por read-modify-write do
--   saldo da conta no navegador, sem modalidade registrada, sem transferência
--   entre contas (virava receita+despesa), fiado derivado de sales com
--   total_amount, projeção ignorando vencidos e sem fluxo realizado;
-- * DRE do frontend zerada (buildDreReport selecionava sales.discount_amount,
--   sales.payment_status e sale_items.created_at — colunas inexistentes) e a
--   view vw_managerial_dre_summary divergia dela, sem security_invoker
--   (leitura cross-tenant via PostgREST), mês em UTC, devolução sem dedução
--   e CMV por colunas que o estorno não atualiza.
--
-- Fontes oficiais eleitas nesta unidade:
-- * gaveta: sales.session_id + sale_payments.amount de method='dinheiro'
--   (líquido de troco desde a 38.13) + suprimentos - sangrias
--   - estornos em dinheiro (cash_movements kind='estorno_venda')
--   + recebimentos de títulos em dinheiro - pagamentos de títulos em
--   dinheiro. Pix/cartão/online nunca entram na gaveta. Venda cancelada com
--   reembolso em dinheiro conta o pagamento E o estorno (líquido zero);
--   excluir os dois ou subtrair duas vezes contaria em dobro. Exemplo da
--   spec: 100 + 500 + 50 - 200 - 30 = 420.
-- * títulos nascidos das operações (sale_remaining, card_receivables por
--   parcela, omnichannel_order, supplier_payables por recebimento) são o
--   contas a receber/pagar; lançamento manual só para o que não nasce de
--   operação. Baixa é transacional no banco, com modalidade, conta e
--   ledger imutável (bank_account_movements); saldo da conta é mantido
--   pela RPC na mesma transação, nunca por read-modify-write do cliente.
-- * transferência entre contas próprias é tipo próprio
--   (account_transfers + ledger transfer_in/out): fora de receita, despesa,
--   DRE e fluxo realizado. Sangria depositada/suprimento sacado de conta
--   vinculada também é movimentação interna, não fluxo operacional.
-- * receita reconhecida uma única vez: DRE por competência (venda/pedido
--   pago), recebimento é baixa de título (fluxo), nunca nova receita.
--   sale_refund/omnichannel_refund é dedução de receita, não despesa.
--   Compra a prazo é obrigação (supplier_payables) sem saída imediata e o
--   custo entra no DRE pelo CMV histórico, não como despesa ao pagar.
-- * DRE única no banco: vw_managerial_dre_summary redefinida com
--   security_invoker, fuso da empresa (companies.timezone), competência,
--   devolução deduzindo receita no mês da devolução e CMV pelo custo
--   histórico (sale_items.cost_price / omnichannel_order_items.cost_price)
--   líquido do retorno revendável. get_dre_report consome a mesma view.
-- Guard de estoque e fase 37 intactos; privilégio sempre no banco.
-- ============================================================================

-- 1. Fuso da empresa (competência) ------------------------------------------
ALTER TABLE public.companies
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'America/Sao_Paulo';

COMMENT ON COLUMN public.companies.timezone IS
  'Fuso oficial da empresa para competência (DRE/fluxo) da 38.16. Nome IANA validado por trigger.';

CREATE OR REPLACE FUNCTION public.guard_company_timezone()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF NEW.timezone IS NULL OR trim(NEW.timezone) = '' THEN
    NEW.timezone := 'America/Sao_Paulo';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = NEW.timezone) THEN
    RAISE EXCEPTION 'Fuso horário inválido: %. Use um nome IANA (ex.: America/Sao_Paulo).', NEW.timezone;
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_company_timezone ON public.companies;
CREATE TRIGGER trg_guard_company_timezone
  BEFORE INSERT OR UPDATE OF timezone ON public.companies
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_company_timezone();

-- 2. Títulos: baixa parcial, modalidade, competência -------------------------
ALTER TABLE public.financial_entries
  ADD COLUMN IF NOT EXISTS settled_amount numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_method text,
  ADD COLUMN IF NOT EXISTS competence_date date,
  ADD COLUMN IF NOT EXISTS reconciled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

ALTER TABLE public.supplier_payables
  ADD COLUMN IF NOT EXISTS settled_amount numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payment_method text,
  ADD COLUMN IF NOT EXISTS bank_account_id uuid REFERENCES public.bank_accounts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS competence_date date;

ALTER TABLE public.card_receivables
  ADD COLUMN IF NOT EXISTS settled_amount numeric(14,2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.financial_entries.settled_amount IS
  'Quanto do título já foi baixado (38.16). paid = settled_amount >= amount. Só muda pelas RPCs de baixa.';
COMMENT ON COLUMN public.financial_entries.competence_date IS
  'Competência do lançamento (38.16): venda/pedido/manual. due_date é vencimento (fluxo/projeção), não competência.';
COMMENT ON COLUMN public.financial_entries.source IS
  'sale_remaining = saldo parcial/fiado da venda; sale_refund = reembolso (dedução de receita, não despesa); omnichannel_order = recebimento online; omnichannel_refund = estorno online pendente de evidência; NULL = manual/legado.';

SET LOCAL session_replication_role = replica;
-- Backfill honesto do histórico: título pago estava integralmente baixado.
UPDATE public.financial_entries
SET settled_amount = amount
WHERE paid AND settled_amount = 0;
UPDATE public.supplier_payables
SET settled_amount = amount
WHERE paid AND settled_amount = 0;
UPDATE public.card_receivables
SET settled_amount = net_amount
WHERE settled AND settled_amount = 0;

UPDATE public.financial_entries fe
SET competence_date = (s.created_at AT TIME ZONE COALESCE(c.timezone, 'America/Sao_Paulo'))::date
FROM public.sales s
JOIN public.companies c ON c.id = s.company_id
WHERE fe.sale_id = s.id AND fe.competence_date IS NULL
  AND fe.source IN ('sale_remaining', 'sale_refund');
UPDATE public.financial_entries fe
SET competence_date = (COALESCE(o.payment_confirmed_at, o.created_at)
                       AT TIME ZONE COALESCE(c.timezone, 'America/Sao_Paulo'))::date
FROM public.omnichannel_orders o
JOIN public.companies c ON c.id = o.company_id
WHERE fe.omnichannel_order_id = o.id AND fe.competence_date IS NULL;
UPDATE public.financial_entries
SET competence_date = due_date
WHERE competence_date IS NULL;
UPDATE public.supplier_payables sp
SET competence_date = (sp.created_at AT TIME ZONE COALESCE(c.timezone, 'America/Sao_Paulo'))::date
FROM public.companies c
WHERE c.id = sp.company_id AND sp.competence_date IS NULL;

SET LOCAL session_replication_role = DEFAULT;
-- 3. Ledger de contas e transferências ---------------------------------------
CREATE TABLE IF NOT EXISTS public.account_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  from_account_id uuid NOT NULL REFERENCES public.bank_accounts(id) ON DELETE RESTRICT,
  to_account_id uuid NOT NULL REFERENCES public.bank_accounts(id) ON DELETE RESTRICT,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  description text,
  idempotency_key text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (from_account_id <> to_account_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_account_transfers_idempotency
  ON public.account_transfers (company_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

COMMENT ON TABLE public.account_transfers IS
  'Transferência entre contas próprias (38.16): nunca é receita nem despesa; fora do DRE e do fluxo realizado.';

CREATE TABLE IF NOT EXISTS public.bank_account_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  bank_account_id uuid NOT NULL REFERENCES public.bank_accounts(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK (kind IN (
    'opening', 'settlement_in', 'settlement_out',
    'transfer_in', 'transfer_out',
    'cash_sangria_deposit', 'cash_suprimento_withdrawal'
  )),
  amount numeric(14,2) NOT NULL,
  balance_after numeric(14,2) NOT NULL,
  reference_type text,
  reference_id uuid,
  payment_method text,
  description text,
  idempotency_key text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_bank_account_movements_idempotency
  ON public.bank_account_movements (company_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_bank_account_movements_account
  ON public.bank_account_movements (company_id, bank_account_id, created_at DESC);

COMMENT ON TABLE public.bank_account_movements IS
  'Ledger imutável da conta (38.16): amount com sinal, balance_after conferível. bank_accounts.current_balance é mantido pela mesma RPC que grava aqui.';

ALTER TABLE public.financial_entries
  ADD COLUMN IF NOT EXISTS transfer_id uuid REFERENCES public.account_transfers(id) ON DELETE SET NULL;

-- financial_settlements (fase 32) vira o registro de baixa usado de verdade.
ALTER TABLE public.financial_settlements
  ADD COLUMN IF NOT EXISTS bank_account_id uuid REFERENCES public.bank_accounts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS financial_entry_id uuid REFERENCES public.financial_entries(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS supplier_payable_id uuid REFERENCES public.supplier_payables(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS card_receivable_id uuid REFERENCES public.card_receivables(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS transfer_id uuid REFERENCES public.account_transfers(id) ON DELETE SET NULL;

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.financial_settlements'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%title_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.financial_settlements DROP CONSTRAINT %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.financial_settlements
  ADD CONSTRAINT financial_settlements_title_type_chk
    CHECK (title_type IN ('payable', 'receivable', 'card_receivable', 'transfer'));

COMMENT ON TABLE public.financial_settlements IS
  'Baixas financeiras transacionais (38.16): uma linha por baixa (parcial ou total), com modalidade e conta. is_transfer marca transferência entre contas próprias.';

-- RLS: leitura da própria empresa; escrita só pelas RPCs (definer).
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['account_transfers', 'bank_account_movements'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_select', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (company_id = public.current_company_id())',
      tbl || '_select', tbl
    );
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC', tbl);
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', tbl);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.%I FROM authenticated', tbl);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', tbl);
    EXECUTE format('GRANT ALL ON public.%I TO service_role', tbl);
  END LOOP;
END $$;

-- 4. Helpers internos ---------------------------------------------------------
CREATE OR REPLACE FUNCTION public.financial_actor_company(_permissions text[])
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.auth_company_id();
  _perm text;
BEGIN
  IF auth.uid() IS NULL OR _comp IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;
  FOREACH _perm IN ARRAY _permissions LOOP
    IF public.has_company_permission(_perm) THEN
      RETURN _comp;
    END IF;
  END LOOP;
  RAISE EXCEPTION 'Permissão financeira exigida (%).', array_to_string(_permissions, ' ou ');
END;
$function$;

CREATE OR REPLACE FUNCTION public.cash_close_mode()
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _profile record;
  _mode text;
BEGIN
  SELECT p.role, p.role_id, p.company_id, p.status
  INTO _profile
  FROM public.user_profiles p
  WHERE p.id = auth.uid();
  IF NOT FOUND OR lower(coalesce(_profile.status, 'pendente')) <> 'ativo'
     OR _profile.company_id IS NULL THEN
    RETURN 'none';
  END IF;
  IF lower(coalesce(_profile.role, '')) IN ('admin', 'proprietario', 'owner') THEN
    RETURN 'any';
  END IF;
  SELECT cr.close_cash_mode INTO _mode
  FROM public.company_roles cr
  WHERE cr.company_id = _profile.company_id
    AND (cr.id = _profile.role_id
         OR (_profile.role_id IS NULL AND lower(cr.slug) = lower(coalesce(_profile.role, ''))))
  LIMIT 1;
  -- 'all' é o padrão legado de get_my_permissions para dono; normaliza.
  RETURN CASE lower(coalesce(_mode, 'none'))
    WHEN 'any' THEN 'any'
    WHEN 'all' THEN 'any'
    WHEN 'own' THEN 'own'
    ELSE 'none'
  END;
END;
$function$;

-- Movimento de conta com lock da linha: saldo e ledger na mesma transação.
CREATE OR REPLACE FUNCTION public.apply_bank_account_movement(
  _company_id uuid,
  _bank_account_id uuid,
  _kind text,
  _amount numeric,
  _reference_type text,
  _reference_id uuid,
  _payment_method text,
  _description text,
  _idempotency_key text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _existing uuid;
  _balance numeric;
  _movement_id uuid;
BEGIN
  IF _idempotency_key IS NOT NULL THEN
    SELECT id INTO _existing
    FROM public.bank_account_movements
    WHERE company_id = _company_id AND idempotency_key = _idempotency_key;
    IF _existing IS NOT NULL THEN
      RETURN _existing;
    END IF;
  END IF;

  SELECT current_balance INTO _balance
  FROM public.bank_accounts
  WHERE id = _bank_account_id AND company_id = _company_id AND active
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conta bancária não encontrada ou inativa nesta empresa.';
  END IF;

  _balance := ROUND(_balance + _amount, 2);
  UPDATE public.bank_accounts
  SET current_balance = _balance
  WHERE id = _bank_account_id AND company_id = _company_id;

  INSERT INTO public.bank_account_movements (
    company_id, bank_account_id, kind, amount, balance_after,
    reference_type, reference_id, payment_method, description,
    idempotency_key, created_by
  ) VALUES (
    _company_id, _bank_account_id, _kind, ROUND(_amount, 2), _balance,
    _reference_type, _reference_id, _payment_method, _description,
    _idempotency_key, auth.uid()
  )
  RETURNING id INTO _movement_id;
  RETURN _movement_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.financial_actor_company(text[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.cash_close_mode() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.apply_bank_account_movement(uuid, uuid, text, numeric, text, uuid, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.financial_actor_company(text[]) TO service_role;
GRANT EXECUTE ON FUNCTION public.cash_close_mode() TO service_role;
GRANT EXECUTE ON FUNCTION public.apply_bank_account_movement(uuid, uuid, text, numeric, text, uuid, text, text, text)
  TO service_role;

-- 5. Caixa (38.14): esperado calculado no banco ------------------------------
-- Definição oficial única da gaveta. Interno: quem chama valida tenant/permissão.
CREATE OR REPLACE FUNCTION public.cash_session_summary_data(_session_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _session record;
  _cash_sales numeric := 0;
  _by_method jsonb := '{}'::jsonb;
  _gross_sales numeric := 0;
  _refunds_gross numeric := 0;
  _sales_count integer := 0;
  _sup numeric := 0;
  _san numeric := 0;
  _cash_refunds numeric := 0;
  _title_in numeric := 0;
  _title_out numeric := 0;
  _expected numeric;
  _movements jsonb;
BEGIN
  SELECT * INTO _session FROM public.cash_sessions WHERE id = _session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sessão de caixa não encontrada.';
  END IF;

  -- Dinheiro líquido das vendas da sessão (sale_payments.amount já é líquido
  -- de troco). Inclui venda cancelada: o estorno em dinheiro subtrai abaixo,
  -- líquido zero — excluir o pagamento e subtrair o estorno contaria em dobro.
  SELECT COALESCE(jsonb_object_agg(m.method, m.total), '{}'::jsonb)
  INTO _by_method
  FROM (
    SELECT COALESCE(sp.payment_method, sp.method) AS method, ROUND(SUM(sp.amount), 2) AS total
    FROM public.sale_payments sp
    JOIN public.sales s ON s.id = sp.sale_id
    WHERE s.session_id = _session_id AND s.company_id = _session.company_id
      AND COALESCE(sp.payment_method, sp.method) IS NOT NULL
    GROUP BY COALESCE(sp.payment_method, sp.method)
  ) m;

  SELECT COALESCE(ROUND(SUM(sp.amount), 2), 0) INTO _cash_sales
  FROM public.sale_payments sp
  JOIN public.sales s ON s.id = sp.sale_id
  WHERE s.session_id = _session_id AND s.company_id = _session.company_id
    AND COALESCE(sp.payment_method, sp.method) = 'dinheiro';

  SELECT
    COALESCE(ROUND(SUM(s.total), 2), 0),
    COUNT(*)::integer
  INTO _gross_sales, _sales_count
  FROM public.sales s
  WHERE s.session_id = _session_id AND s.company_id = _session.company_id
    AND s.status NOT IN ('cancelled', 'cancelada');

  SELECT COALESCE(ROUND(SUM(COALESCE(sr.gross_amount, sr.refunded_amount)), 2), 0)
  INTO _refunds_gross
  FROM public.sale_refunds sr
  JOIN public.sales s ON s.id = sr.sale_id
  WHERE s.session_id = _session_id AND s.company_id = _session.company_id
    AND s.status NOT IN ('cancelled', 'cancelada');

  SELECT
    COALESCE(ROUND(SUM(amount) FILTER (WHERE kind = 'suprimento'), 2), 0),
    COALESCE(ROUND(SUM(amount) FILTER (WHERE kind = 'sangria'), 2), 0),
    COALESCE(ROUND(SUM(amount) FILTER (WHERE kind = 'estorno_venda'), 2), 0),
    COALESCE(ROUND(SUM(amount) FILTER (WHERE kind = 'recebimento_titulo'), 2), 0),
    COALESCE(ROUND(SUM(amount) FILTER (WHERE kind = 'pagamento_titulo'), 2), 0)
  INTO _sup, _san, _cash_refunds, _title_in, _title_out
  FROM public.cash_movements
  WHERE session_id = _session_id;

  _expected := ROUND(
    COALESCE(_session.opening_amount, 0) + _cash_sales + _sup - _san
    - _cash_refunds + _title_in - _title_out, 2);

  SELECT COALESCE(jsonb_agg(to_jsonb(m) ORDER BY m.created_at DESC), '[]'::jsonb)
  INTO _movements
  FROM (
    SELECT id, session_id, company_id, user_id, kind, amount, reason,
           sale_id, refund_id, created_at
    FROM public.cash_movements
    WHERE session_id = _session_id
    ORDER BY created_at DESC
    LIMIT 100
  ) m;

  RETURN jsonb_build_object(
    'session_id', _session.id,
    'company_id', _session.company_id,
    'status', _session.status,
    'opening_amount', ROUND(COALESCE(_session.opening_amount, 0), 2),
    'cash_sales', _cash_sales,
    'by_method', _by_method,
    'gross_sales', _gross_sales,
    'refunds_gross', _refunds_gross,
    'net_sales', ROUND(_gross_sales - _refunds_gross, 2),
    'sales_count', _sales_count,
    'suprimento', _sup,
    'sangria', _san,
    'cash_refunds', _cash_refunds,
    'title_receipts', _title_in,
    'title_payments', _title_out,
    'expected_cash', _expected,
    'counted_amount', _session.counted_amount,
    'difference_amount', _session.difference_amount,
    'movements', _movements
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.cash_session_summary_data(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cash_session_summary_data(uuid) TO service_role;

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
  _can_see_expected boolean;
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

  -- Fechamento cego de verdade: com a sessão aberta, quem não tem visão
  -- gerencial não recebe o esperado nem a composição (antes só a tela escondia).
  _can_see_expected := NOT COALESCE(_session.blind_closing, false)
    OR _session.status <> 'open'
    OR public.has_company_permission('can_view_profits')
    OR public.cash_close_mode() = 'any';
  IF NOT _can_see_expected THEN
    _summary := _summary || jsonb_build_object(
      'blind', true,
      'expected_cash', NULL,
      'cash_sales', NULL,
      'by_method', '{}'::jsonb,
      'gross_sales', NULL,
      'net_sales', NULL
    );
  ELSE
    _summary := _summary || jsonb_build_object('blind', false);
  END IF;
  RETURN _summary;
END;
$function$;

-- Abertura: valida terminal/operador e baixa pendências pending_cash da
-- empresa na nova gaveta (reembolso em dinheiro que ficou sem caixa aberto).
CREATE OR REPLACE FUNCTION public.open_cash_session_tx(
  _opening_amount numeric DEFAULT 0,
  _register_id uuid DEFAULT NULL,
  _terminal_name text DEFAULT NULL,
  _shift_label text DEFAULT 'Integral',
  _blind_closing boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.auth_company_id();
  _uid uuid := auth.uid();
  _session record;
  _alloc record;
  _movement_id uuid;
  _settled jsonb := '[]'::jsonb;
  _settled_total numeric := 0;
  _remaining_pending integer;
BEGIN
  IF _uid IS NULL OR _comp IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;
  IF NOT (public.has_company_permission('can_open_cash')
          OR public.has_company_permission('can_sell')) THEN
    RAISE EXCEPTION 'Seu cargo não tem permissão para abrir o caixa.';
  END IF;
  IF COALESCE(_opening_amount, 0) < 0 THEN
    RAISE EXCEPTION 'Saldo inicial do caixa não pode ser negativo.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.cash_sessions
    WHERE company_id = _comp AND user_id = _uid AND status = 'open'
  ) THEN
    RAISE EXCEPTION 'Você já possui um caixa aberto. Feche o turno atual antes de abrir outro.';
  END IF;
  IF _register_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.cash_registers
      WHERE id = _register_id AND company_id = _comp AND active
    ) THEN
      RAISE EXCEPTION 'Terminal de caixa não encontrado nesta empresa.';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.cash_sessions
      WHERE company_id = _comp AND register_id = _register_id AND status = 'open'
    ) THEN
      RAISE EXCEPTION 'Este terminal já possui um caixa aberto.';
    END IF;
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  INSERT INTO public.cash_sessions (
    company_id, user_id, register_id, terminal_name, shift_label,
    blind_closing, opening_amount, status, opened_at
  ) VALUES (
    _comp, _uid, _register_id, NULLIF(trim(coalesce(_terminal_name, '')), ''),
    COALESCE(NULLIF(trim(coalesce(_shift_label, '')), ''), 'Integral'),
    COALESCE(_blind_closing, false), ROUND(COALESCE(_opening_amount, 0), 2),
    'open', now()
  )
  RETURNING * INTO _session;

  -- Baixa das pendências em dinheiro: o valor sai desta gaveta agora, com
  -- movimento identificável, e o título/allocation/refund fecham juntos.
  FOR _alloc IN
    SELECT a.*
    FROM public.sale_refund_allocations a
    WHERE a.company_id = _comp AND a.status = 'pending_cash'
    ORDER BY a.created_at, a.id
    FOR UPDATE SKIP LOCKED
  LOOP
    INSERT INTO public.cash_movements (
      company_id, session_id, user_id, kind, amount, reason, sale_id, refund_id
    ) VALUES (
      _comp, _session.id, _uid, 'estorno_venda', _alloc.amount,
      'Baixa de reembolso em dinheiro pendente (pending_cash) na abertura do caixa.',
      _alloc.sale_id, _alloc.refund_id
    )
    RETURNING id INTO _movement_id;

    UPDATE public.sale_refund_allocations
    SET status = 'completed', cash_movement_id = _movement_id
    WHERE id = _alloc.id;

    IF _alloc.financial_entry_id IS NOT NULL THEN
      UPDATE public.financial_entries
      SET paid = true, paid_at = now(), settled_amount = amount,
          payment_method = 'dinheiro'
      WHERE id = _alloc.financial_entry_id AND company_id = _comp;
    END IF;

    UPDATE public.sale_refunds sr
    SET cash_session_id = _session.id,
        cash_movement_id = COALESCE(sr.cash_movement_id, _movement_id),
        refund_status = CASE
          WHEN EXISTS (
            SELECT 1 FROM public.sale_refund_allocations x
            WHERE x.refund_id = sr.id AND x.status = 'pending_provider')
            THEN 'pending_provider'
          WHEN EXISTS (
            SELECT 1 FROM public.sale_refund_allocations x
            WHERE x.refund_id = sr.id AND x.status = 'pending_cash')
            THEN 'pending_cash'
          ELSE 'completed'
        END
    WHERE sr.id = _alloc.refund_id AND sr.company_id = _comp;

    _settled := _settled || jsonb_build_object(
      'allocation_id', _alloc.id, 'refund_id', _alloc.refund_id,
      'sale_id', _alloc.sale_id, 'amount', _alloc.amount,
      'cash_movement_id', _movement_id);
    _settled_total := ROUND(_settled_total + _alloc.amount, 2);
  END LOOP;

  SELECT COUNT(*)::integer INTO _remaining_pending
  FROM public.sale_refund_allocations
  WHERE company_id = _comp AND status = 'pending_cash';

  INSERT INTO public.audit_logs (company_id, user_id, entity_type, entity_id, action, new_data, details)
  VALUES (_comp, _uid, 'cash_session', _session.id, 'cash_session_opened',
          jsonb_build_object('opening_amount', _session.opening_amount,
                             'pending_cash_settled_total', _settled_total),
          'Abertura de caixa (38.14) com baixa de pendências pending_cash.');

  RETURN jsonb_build_object(
    'session', to_jsonb(_session),
    'pending_cash_settled', _settled,
    'pending_cash_settled_total', _settled_total,
    'pending_cash_remaining', _remaining_pending,
    'summary', public.cash_session_summary_data(_session.id)
  );
END;
$function$;

-- Sangria/suprimento validados; com conta vinculada vira movimentação interna.
CREATE OR REPLACE FUNCTION public.register_cash_movement_tx(
  _session_id uuid,
  _kind text,
  _amount numeric,
  _reason text DEFAULT NULL,
  _bank_account_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.auth_company_id();
  _uid uuid := auth.uid();
  _session record;
  _summary jsonb;
  _movement_id uuid;
  _ledger_id uuid;
BEGIN
  IF _uid IS NULL OR _comp IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;
  IF _kind NOT IN ('sangria', 'suprimento') THEN
    RAISE EXCEPTION 'Tipo de movimentação inválido: use sangria ou suprimento.';
  END IF;
  IF COALESCE(_amount, 0) <= 0 THEN
    RAISE EXCEPTION 'Informe um valor maior que zero.';
  END IF;

  SELECT * INTO _session
  FROM public.cash_sessions
  WHERE id = _session_id AND company_id = _comp
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sessão de caixa não encontrada nesta empresa.';
  END IF;
  IF _session.status <> 'open' THEN
    RAISE EXCEPTION 'Não é permitido movimentar uma sessão de caixa já encerrada.';
  END IF;
  IF _session.user_id <> _uid
     AND public.cash_close_mode() <> 'any'
     AND NOT public.has_company_permission('can_view_profits') THEN
    RAISE EXCEPTION 'Sem permissão para movimentar o caixa de outro operador.';
  END IF;

  IF _kind = 'sangria' THEN
    _summary := public.cash_session_summary_data(_session_id);
    IF ROUND(_amount, 2) > (_summary ->> 'expected_cash')::numeric + 0.009 THEN
      RAISE EXCEPTION 'Sangria de % maior que o esperado na gaveta (%).',
        ROUND(_amount, 2), (_summary ->> 'expected_cash')::numeric;
    END IF;
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  INSERT INTO public.cash_movements (
    company_id, session_id, user_id, kind, amount, reason
  ) VALUES (
    _comp, _session_id, _uid, _kind, ROUND(_amount, 2),
    NULLIF(trim(coalesce(_reason, '')), '')
  )
  RETURNING id INTO _movement_id;

  IF _bank_account_id IS NOT NULL THEN
    _ledger_id := public.apply_bank_account_movement(
      _comp, _bank_account_id,
      CASE WHEN _kind = 'sangria' THEN 'cash_sangria_deposit'
           ELSE 'cash_suprimento_withdrawal' END,
      CASE WHEN _kind = 'sangria' THEN ROUND(_amount, 2) ELSE -ROUND(_amount, 2) END,
      'cash_movement', _movement_id, 'dinheiro',
      format('%s do caixa %s', initcap(_kind), _session_id),
      'cash_movement:' || _movement_id::text);
  END IF;

  RETURN jsonb_build_object(
    'movement_id', _movement_id,
    'bank_movement_id', _ledger_id,
    'summary', public.cash_session_summary_data(_session_id)
  );
END;
$function$;

-- Fechamento: o banco recalcula o esperado e grava a diferença.
-- Justificativa obrigatória na divergência, exceto fechamento cego (o
-- operador não conhece o esperado; a conferência é do gerente depois).
CREATE OR REPLACE FUNCTION public.close_cash_session_tx(
  _session_id uuid,
  _counted_amount numeric,
  _justification text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.auth_company_id();
  _uid uuid := auth.uid();
  _session record;
  _mode text := public.cash_close_mode();
  _summary jsonb;
  _expected numeric;
  _difference numeric;
BEGIN
  IF _uid IS NULL OR _comp IS NULL THEN
    RAISE EXCEPTION 'Empresa não identificada.';
  END IF;
  IF COALESCE(_counted_amount, -1) < 0 THEN
    RAISE EXCEPTION 'Informe o valor contado em dinheiro.';
  END IF;

  SELECT * INTO _session
  FROM public.cash_sessions
  WHERE id = _session_id AND company_id = _comp
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sessão de caixa não encontrada nesta empresa.';
  END IF;
  IF _session.status <> 'open' THEN
    RAISE EXCEPTION 'Esta sessão de caixa já foi encerrada.';
  END IF;
  IF _mode = 'none'
     OR (_mode = 'own' AND _session.user_id <> _uid) THEN
    RAISE EXCEPTION 'Seu cargo permite fechar apenas o seu próprio caixa.';
  END IF;

  _summary := public.cash_session_summary_data(_session_id);
  _expected := (_summary ->> 'expected_cash')::numeric;
  _difference := ROUND(ROUND(_counted_amount, 2) - _expected, 2);

  IF ABS(_difference) > 0.009
     AND NOT COALESCE(_session.blind_closing, false)
     AND length(trim(coalesce(_justification, ''))) < 5 THEN
    RAISE EXCEPTION 'Há divergência de % no fechamento. Digite uma justificativa obrigatória (mín. 5 caracteres).',
      _difference;
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  UPDATE public.cash_sessions
  SET status = 'closed',
      closed_at = now(),
      counted_amount = ROUND(_counted_amount, 2),
      expected_amount = _expected,
      difference_amount = _difference,
      difference_justification = NULLIF(trim(coalesce(_justification, '')), '')
  WHERE id = _session_id AND company_id = _comp
  RETURNING * INTO _session;

  INSERT INTO public.audit_logs (company_id, user_id, entity_type, entity_id, action, new_data, details)
  VALUES (_comp, _uid, 'cash_session', _session_id, 'cash_session_closed',
          jsonb_build_object('expected_amount', _expected,
                             'counted_amount', ROUND(_counted_amount, 2),
                             'difference_amount', _difference,
                             'blind_closing', COALESCE(_session.blind_closing, false)),
          'Fechamento de caixa recalculado no banco (38.14).');

  RETURN jsonb_build_object(
    'session', to_jsonb(_session),
    'expected_amount', _expected,
    'counted_amount', ROUND(_counted_amount, 2),
    'difference_amount', _difference,
    'summary', public.cash_session_summary_data(_session_id)
  );
END;
$function$;

-- Conferência gerencial com permissão de verdade (antes qualquer autenticado
-- da empresa marcava como conferido).
CREATE OR REPLACE FUNCTION public.review_cash_session(
  _session_id uuid,
  _notes text DEFAULT NULL::text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.auth_company_id();
BEGIN
  IF _comp IS NULL THEN RAISE EXCEPTION 'Empresa não identificada.'; END IF;
  IF public.cash_close_mode() <> 'any'
     AND NOT public.has_company_permission('can_view_profits') THEN
    RAISE EXCEPTION 'Conferência de caixa exige cargo gerencial/financeiro.';
  END IF;
  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  UPDATE public.cash_sessions
  SET manager_reviewed_by = auth.uid(),
      manager_reviewed_at = now(),
      manager_review_notes = NULLIF(TRIM(_notes), '')
  WHERE id = _session_id AND company_id = _comp AND status = 'closed';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sessão de caixa encerrada não encontrada nesta empresa.';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_cash_session_summary(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.open_cash_session_tx(numeric, uuid, text, text, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.register_cash_movement_tx(uuid, text, numeric, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.close_cash_session_tx(uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_cash_session_summary(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.open_cash_session_tx(numeric, uuid, text, text, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.register_cash_movement_tx(uuid, text, numeric, text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.close_cash_session_tx(uuid, numeric, text) TO authenticated, service_role;

-- 6. Financeiro (38.16): contas, títulos e baixas transacionais --------------
CREATE OR REPLACE FUNCTION public.create_bank_account_tx(
  _name text,
  _bank_name text DEFAULT NULL,
  _initial_balance numeric DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.financial_actor_company(ARRAY['can_view_profits', 'can_pay_suppliers']);
  _account record;
BEGIN
  IF trim(coalesce(_name, '')) = '' THEN
    RAISE EXCEPTION 'Informe o nome da conta.';
  END IF;
  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  INSERT INTO public.bank_accounts (company_id, name, bank_name, initial_balance, current_balance, active)
  VALUES (_comp, trim(_name), NULLIF(trim(coalesce(_bank_name, '')), ''),
          ROUND(COALESCE(_initial_balance, 0), 2), ROUND(COALESCE(_initial_balance, 0), 2), true)
  RETURNING * INTO _account;

  -- Saldo inicial entra no ledger como abertura (não é receita nem fluxo).
  INSERT INTO public.bank_account_movements (
    company_id, bank_account_id, kind, amount, balance_after,
    reference_type, reference_id, description, idempotency_key, created_by
  ) VALUES (
    _comp, _account.id, 'opening', ROUND(COALESCE(_initial_balance, 0), 2),
    ROUND(COALESCE(_initial_balance, 0), 2),
    'bank_account', _account.id, 'Saldo inicial da conta',
    'opening:' || _account.id::text, auth.uid()
  );
  RETURN to_jsonb(_account);
END;
$function$;

-- Efeito de caixa de uma baixa: conta vinculada -> ledger; dinheiro sem
-- conta -> gaveta da sessão aberta do operador; outra modalidade sem conta
-- -> registrada na baixa (fluxo lê financial_settlements), sem inventar conta.
CREATE OR REPLACE FUNCTION public.apply_settlement_cash_effect(
  _company_id uuid,
  _signed_amount numeric,
  _bank_account_id uuid,
  _payment_method text,
  _reference_type text,
  _reference_id uuid,
  _description text,
  _idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _ledger_id uuid;
  _session_id uuid;
  _movement_id uuid;
BEGIN
  IF _bank_account_id IS NOT NULL THEN
    _ledger_id := public.apply_bank_account_movement(
      _company_id, _bank_account_id,
      CASE WHEN _signed_amount >= 0 THEN 'settlement_in' ELSE 'settlement_out' END,
      _signed_amount, _reference_type, _reference_id,
      COALESCE(NULLIF(trim(coalesce(_payment_method, '')), ''), 'transferencia'),
      _description, _idempotency_key);
    RETURN jsonb_build_object('bank_movement_id', _ledger_id, 'cash_movement_id', NULL);
  END IF;

  IF lower(coalesce(_payment_method, '')) = 'dinheiro' THEN
    SELECT id INTO _session_id
    FROM public.cash_sessions
    WHERE company_id = _company_id AND status = 'open' AND user_id = auth.uid()
    ORDER BY opened_at DESC
    LIMIT 1
    FOR UPDATE;
    IF _session_id IS NULL THEN
      RAISE EXCEPTION 'Baixa em dinheiro exige caixa aberto do operador (ou selecione uma conta).';
    END IF;
    INSERT INTO public.cash_movements (
      company_id, session_id, user_id, kind, amount, reason
    ) VALUES (
      _company_id, _session_id, auth.uid(),
      CASE WHEN _signed_amount >= 0 THEN 'recebimento_titulo' ELSE 'pagamento_titulo' END,
      ABS(ROUND(_signed_amount, 2)), _description
    )
    RETURNING id INTO _movement_id;
    RETURN jsonb_build_object('bank_movement_id', NULL, 'cash_movement_id', _movement_id,
                              'cash_session_id', _session_id);
  END IF;

  RETURN jsonb_build_object('bank_movement_id', NULL, 'cash_movement_id', NULL);
END;
$function$;

REVOKE ALL ON FUNCTION public.apply_settlement_cash_effect(uuid, numeric, uuid, text, text, uuid, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_settlement_cash_effect(uuid, numeric, uuid, text, text, uuid, text, text)
  TO service_role;

CREATE OR REPLACE FUNCTION public.create_financial_entry_tx(
  _kind text,
  _expense_type text,
  _category text,
  _description text,
  _amount numeric,
  _due_date date,
  _cost_center_id uuid DEFAULT NULL,
  _bank_account_id uuid DEFAULT NULL,
  _party_name text DEFAULT NULL,
  _document_number text DEFAULT NULL,
  _paid boolean DEFAULT false,
  _payment_method text DEFAULT NULL,
  _notes text DEFAULT NULL,
  _competence_date date DEFAULT NULL,
  _idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.financial_actor_company(ARRAY['can_view_profits', 'can_pay_suppliers']);
  _entry record;
  _effect jsonb := '{}'::jsonb;
  _method text := lower(NULLIF(trim(coalesce(_payment_method, '')), ''));
BEGIN
  IF _kind NOT IN ('income', 'expense') THEN
    RAISE EXCEPTION 'Tipo de lançamento inválido.';
  END IF;
  IF COALESCE(_amount, 0) <= 0 THEN
    RAISE EXCEPTION 'Informe um valor maior que zero.';
  END IF;
  IF _due_date IS NULL THEN
    RAISE EXCEPTION 'Informe o vencimento.';
  END IF;
  IF _cost_center_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.cost_centers WHERE id = _cost_center_id AND company_id = _comp
  ) THEN
    RAISE EXCEPTION 'Centro de custo não encontrado nesta empresa.';
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  INSERT INTO public.financial_entries (
    company_id, kind, expense_type, category, cost_center_id, bank_account_id,
    description, party_name, document_number, amount, due_date, competence_date,
    paid, paid_at, settled_amount, payment_method, reconciled, notes, source
  ) VALUES (
    _comp, _kind, COALESCE(NULLIF(trim(coalesce(_expense_type, '')), ''), 'variable'),
    trim(_category), _cost_center_id, _bank_account_id,
    trim(_description), NULLIF(trim(coalesce(_party_name, '')), ''),
    NULLIF(trim(coalesce(_document_number, '')), ''),
    ROUND(_amount, 2), _due_date, COALESCE(_competence_date, _due_date),
    COALESCE(_paid, false), CASE WHEN COALESCE(_paid, false) THEN now() END,
    CASE WHEN COALESCE(_paid, false) THEN ROUND(_amount, 2) ELSE 0 END,
    CASE WHEN COALESCE(_paid, false) THEN _method END,
    false, NULLIF(trim(coalesce(_notes, '')), ''), NULL
  )
  RETURNING * INTO _entry;

  IF COALESCE(_paid, false) THEN
    _effect := public.apply_settlement_cash_effect(
      _comp,
      CASE WHEN _kind = 'income' THEN ROUND(_amount, 2) ELSE -ROUND(_amount, 2) END,
      _bank_account_id, _method, 'financial_entry', _entry.id,
      format('Lançamento manual: %s', _entry.description),
      COALESCE(_idempotency_key, 'entry:' || _entry.id::text));
    INSERT INTO public.financial_settlements (
      company_id, title_type, title_id, settlement_key, principal_amount,
      net_settled_amount, payment_method, account_id, is_transfer, settled_by,
      bank_account_id, financial_entry_id
    ) VALUES (
      _comp, CASE WHEN _kind = 'income' THEN 'receivable' ELSE 'payable' END,
      _entry.id, COALESCE(_idempotency_key, 'entry:' || _entry.id::text),
      ROUND(_amount, 2), ROUND(_amount, 2), COALESCE(_method, 'transferencia'),
      COALESCE(_bank_account_id::text, CASE WHEN _method = 'dinheiro' THEN 'caixa' ELSE 'sem_conta' END),
      false, auth.uid(), _bank_account_id, _entry.id
    );
  END IF;

  RETURN jsonb_build_object('entry', to_jsonb(_entry), 'effect', _effect);
END;
$function$;

-- Baixa de título do financeiro (manual ou nascido de operação), parcial ou
-- total, idempotente, com modalidade e efeito de caixa na mesma transação.
CREATE OR REPLACE FUNCTION public.settle_financial_entry_tx(
  _entry_id uuid,
  _amount numeric DEFAULT NULL,
  _bank_account_id uuid DEFAULT NULL,
  _payment_method text DEFAULT NULL,
  _evidence_reference text DEFAULT NULL,
  _idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.financial_actor_company(ARRAY['can_view_profits', 'can_pay_suppliers']);
  _entry record;
  _remaining numeric;
  _settle numeric;
  _method text := lower(NULLIF(trim(coalesce(_payment_method, '')), ''));
  _key text := COALESCE(NULLIF(trim(coalesce(_idempotency_key, '')), ''),
                        'entry-settle:' || gen_random_uuid()::text);
  _existing record;
  _effect jsonb;
BEGIN
  SELECT * INTO _existing
  FROM public.financial_settlements
  WHERE company_id = _comp AND settlement_key = _key;
  IF FOUND THEN
    RETURN jsonb_build_object('already_settled', true, 'settlement', to_jsonb(_existing));
  END IF;

  SELECT * INTO _entry
  FROM public.financial_entries
  WHERE id = _entry_id AND company_id = _comp
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Título financeiro não encontrado nesta empresa.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.sale_refund_allocations
    WHERE financial_entry_id = _entry_id AND company_id = _comp
      AND status IN ('pending_cash', 'pending_provider')
  ) THEN
    RAISE EXCEPTION 'Estorno pendente: pending_cash baixa na abertura do caixa; pending_provider baixa com evidência do provedor (conciliação).';
  END IF;
  IF _entry.source = 'omnichannel_refund'
     AND trim(coalesce(_evidence_reference, '')) = '' THEN
    RAISE EXCEPTION 'Estorno online só baixa com evidência de devolução do provedor (referência obrigatória).';
  END IF;

  _remaining := ROUND(_entry.amount - COALESCE(_entry.settled_amount, 0), 2);
  IF _remaining <= 0.009 THEN
    RAISE EXCEPTION 'Este título já está totalmente baixado.';
  END IF;
  _settle := ROUND(COALESCE(_amount, _remaining), 2);
  IF _settle <= 0 OR _settle > _remaining + 0.009 THEN
    RAISE EXCEPTION 'Valor de baixa inválido: saldo do título é %.', _remaining;
  END IF;
  _method := COALESCE(_method, _entry.payment_method,
                      CASE WHEN _bank_account_id IS NOT NULL THEN 'transferencia' ELSE 'pix' END);

  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  _effect := public.apply_settlement_cash_effect(
    _comp,
    CASE WHEN _entry.kind = 'income' THEN _settle ELSE -_settle END,
    _bank_account_id, _method, 'financial_entry', _entry.id,
    format('Baixa: %s', _entry.description), _key);

  UPDATE public.financial_entries
  SET settled_amount = ROUND(COALESCE(settled_amount, 0) + _settle, 2),
      paid = ROUND(COALESCE(settled_amount, 0) + _settle, 2) >= amount - 0.009,
      paid_at = CASE
        WHEN ROUND(COALESCE(settled_amount, 0) + _settle, 2) >= amount - 0.009
          THEN COALESCE(paid_at, now())
        ELSE paid_at END,
      bank_account_id = COALESCE(_bank_account_id, bank_account_id),
      payment_method = _method,
      notes = CASE
        WHEN trim(coalesce(_evidence_reference, '')) <> ''
          THEN trim(coalesce(notes, '') || ' Evidência: ' || trim(_evidence_reference))
        ELSE notes END
  WHERE id = _entry.id AND company_id = _comp
  RETURNING * INTO _entry;

  INSERT INTO public.financial_settlements (
    company_id, title_type, title_id, settlement_key, principal_amount,
    net_settled_amount, payment_method, account_id, is_transfer, settled_by,
    bank_account_id, financial_entry_id, notes
  ) VALUES (
    _comp, CASE WHEN _entry.kind = 'income' THEN 'receivable' ELSE 'payable' END,
    _entry.id, _key, _settle, _settle, _method,
    COALESCE(_bank_account_id::text, CASE WHEN _method = 'dinheiro' THEN 'caixa' ELSE 'sem_conta' END),
    false, auth.uid(), _bank_account_id, _entry.id,
    NULLIF(trim(coalesce(_evidence_reference, '')), '')
  );

  RETURN jsonb_build_object('entry', to_jsonb(_entry), 'settled_amount', _settle,
                            'remaining_amount', ROUND(_entry.amount - _entry.settled_amount, 2),
                            'effect', _effect);
END;
$function$;

CREATE OR REPLACE FUNCTION public.settle_supplier_payable_tx(
  _payable_id uuid,
  _amount numeric DEFAULT NULL,
  _bank_account_id uuid DEFAULT NULL,
  _payment_method text DEFAULT NULL,
  _idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.financial_actor_company(ARRAY['can_pay_suppliers', 'can_view_profits']);
  _payable record;
  _remaining numeric;
  _settle numeric;
  _method text := lower(NULLIF(trim(coalesce(_payment_method, '')), ''));
  _key text := COALESCE(NULLIF(trim(coalesce(_idempotency_key, '')), ''),
                        'payable-settle:' || gen_random_uuid()::text);
  _existing record;
  _effect jsonb;
BEGIN
  SELECT * INTO _existing
  FROM public.financial_settlements
  WHERE company_id = _comp AND settlement_key = _key;
  IF FOUND THEN
    RETURN jsonb_build_object('already_settled', true, 'settlement', to_jsonb(_existing));
  END IF;

  SELECT * INTO _payable
  FROM public.supplier_payables
  WHERE id = _payable_id AND company_id = _comp
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Conta a pagar não encontrada nesta empresa.';
  END IF;

  _remaining := ROUND(_payable.amount - COALESCE(_payable.settled_amount, 0), 2);
  IF _remaining <= 0.009 THEN
    RAISE EXCEPTION 'Esta conta a pagar já está totalmente baixada.';
  END IF;
  _settle := ROUND(COALESCE(_amount, _remaining), 2);
  IF _settle <= 0 OR _settle > _remaining + 0.009 THEN
    RAISE EXCEPTION 'Valor de baixa inválido: saldo da conta a pagar é %.', _remaining;
  END IF;
  _method := COALESCE(_method, _payable.payment_method,
                      CASE WHEN _bank_account_id IS NOT NULL THEN 'transferencia' ELSE 'pix' END);

  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  _effect := public.apply_settlement_cash_effect(
    _comp, -_settle, _bank_account_id, _method, 'supplier_payable', _payable.id,
    format('Pagamento a fornecedor: %s', COALESCE(_payable.description, _payable.supplier_name)),
    _key);

  UPDATE public.supplier_payables
  SET settled_amount = ROUND(COALESCE(settled_amount, 0) + _settle, 2),
      paid = ROUND(COALESCE(settled_amount, 0) + _settle, 2) >= amount - 0.009,
      paid_at = CASE
        WHEN ROUND(COALESCE(settled_amount, 0) + _settle, 2) >= amount - 0.009
          THEN COALESCE(paid_at, now())
        ELSE paid_at END,
      bank_account_id = COALESCE(_bank_account_id, bank_account_id),
      payment_method = _method
  WHERE id = _payable.id AND company_id = _comp
  RETURNING * INTO _payable;

  INSERT INTO public.financial_settlements (
    company_id, title_type, title_id, settlement_key, principal_amount,
    net_settled_amount, payment_method, account_id, is_transfer, settled_by,
    bank_account_id, supplier_payable_id
  ) VALUES (
    _comp, 'payable', _payable.id, _key, _settle, _settle, _method,
    COALESCE(_bank_account_id::text, CASE WHEN _method = 'dinheiro' THEN 'caixa' ELSE 'sem_conta' END),
    false, auth.uid(), _bank_account_id, _payable.id
  );

  RETURN jsonb_build_object('payable', to_jsonb(_payable), 'settled_amount', _settle,
                            'remaining_amount', ROUND(_payable.amount - _payable.settled_amount, 2),
                            'effect', _effect);
END;
$function$;

CREATE OR REPLACE FUNCTION public.settle_card_receivable_tx(
  _receivable_id uuid,
  _bank_account_id uuid DEFAULT NULL,
  _idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.financial_actor_company(ARRAY['can_view_profits', 'can_pay_suppliers']);
  _recv record;
  _remaining numeric;
  _key text := COALESCE(NULLIF(trim(coalesce(_idempotency_key, '')), ''),
                        'card-settle:' || gen_random_uuid()::text);
  _existing record;
  _effect jsonb;
BEGIN
  SELECT * INTO _existing
  FROM public.financial_settlements
  WHERE company_id = _comp AND settlement_key = _key;
  IF FOUND THEN
    RETURN jsonb_build_object('already_settled', true, 'settlement', to_jsonb(_existing));
  END IF;

  SELECT * INTO _recv
  FROM public.card_receivables
  WHERE id = _receivable_id AND company_id = _comp
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Recebível de cartão não encontrado nesta empresa.';
  END IF;
  IF COALESCE(_recv.status, 'pending') = 'cancelled' THEN
    RAISE EXCEPTION 'Recebível cancelado (estorno) não pode ser liquidado.';
  END IF;

  _remaining := ROUND(_recv.net_amount - COALESCE(_recv.settled_amount, 0), 2);
  IF _remaining <= 0.009 THEN
    RAISE EXCEPTION 'Este recebível já está liquidado.';
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  _effect := public.apply_settlement_cash_effect(
    _comp, _remaining, _bank_account_id, 'cartao', 'card_receivable', _recv.id,
    format('Liquidação de cartão %s parcela %s/%s', _recv.brand,
           COALESCE(_recv.installment_number, 1), COALESCE(_recv.installment_count, _recv.installments, 1)),
    _key);

  UPDATE public.card_receivables
  SET settled_amount = net_amount,
      settled = true,
      settled_at = COALESCE(settled_at, now()),
      status = 'settled',
      bank_account_id = COALESCE(_bank_account_id, bank_account_id)
  WHERE id = _recv.id AND company_id = _comp
  RETURNING * INTO _recv;

  INSERT INTO public.financial_settlements (
    company_id, title_type, title_id, settlement_key, principal_amount,
    net_settled_amount, payment_method, account_id, is_transfer, settled_by,
    bank_account_id, card_receivable_id
  ) VALUES (
    _comp, 'card_receivable', _recv.id, _key, _remaining, _remaining, 'cartao',
    COALESCE(_bank_account_id::text, 'sem_conta'),
    false, auth.uid(), _bank_account_id, _recv.id
  );

  RETURN jsonb_build_object('receivable', to_jsonb(_recv),
                            'settled_amount', _remaining, 'effect', _effect);
END;
$function$;

-- Transferência entre contas próprias: neutra para receita/despesa/DRE/fluxo.
CREATE OR REPLACE FUNCTION public.transfer_between_accounts_tx(
  _from_account_id uuid,
  _to_account_id uuid,
  _amount numeric,
  _description text DEFAULT NULL,
  _idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.financial_actor_company(ARRAY['can_view_profits', 'can_pay_suppliers']);
  _key text := NULLIF(trim(coalesce(_idempotency_key, '')), '');
  _existing record;
  _transfer record;
  _from_balance numeric;
BEGIN
  IF _from_account_id IS NULL OR _to_account_id IS NULL
     OR _from_account_id = _to_account_id THEN
    RAISE EXCEPTION 'Selecione contas de origem e destino diferentes.';
  END IF;
  IF COALESCE(_amount, 0) <= 0 THEN
    RAISE EXCEPTION 'Informe um valor maior que zero.';
  END IF;
  IF _key IS NOT NULL THEN
    SELECT * INTO _existing
    FROM public.account_transfers
    WHERE company_id = _comp AND idempotency_key = _key;
    IF FOUND THEN
      RETURN jsonb_build_object('already_transferred', true, 'transfer', to_jsonb(_existing));
    END IF;
  END IF;

  -- Lock nas duas contas em ordem estável (sem deadlock entre transferências).
  PERFORM 1 FROM public.bank_accounts
  WHERE company_id = _comp AND id IN (_from_account_id, _to_account_id) AND active
  ORDER BY id
  FOR UPDATE;
  IF (SELECT COUNT(*) FROM public.bank_accounts
      WHERE company_id = _comp AND id IN (_from_account_id, _to_account_id) AND active) <> 2 THEN
    RAISE EXCEPTION 'Conta de origem ou destino não encontrada/inativa nesta empresa.';
  END IF;
  SELECT current_balance INTO _from_balance
  FROM public.bank_accounts WHERE id = _from_account_id AND company_id = _comp;
  IF _from_balance + 0.009 < ROUND(_amount, 2) THEN
    RAISE EXCEPTION 'Saldo insuficiente na conta de origem (%).', _from_balance;
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  INSERT INTO public.account_transfers (
    company_id, from_account_id, to_account_id, amount, description,
    idempotency_key, created_by
  ) VALUES (
    _comp, _from_account_id, _to_account_id, ROUND(_amount, 2),
    NULLIF(trim(coalesce(_description, '')), ''), _key, auth.uid()
  )
  RETURNING * INTO _transfer;

  PERFORM public.apply_bank_account_movement(
    _comp, _from_account_id, 'transfer_out', -ROUND(_amount, 2),
    'account_transfer', _transfer.id, 'transferencia',
    COALESCE(_transfer.description, 'Transferência entre contas próprias'),
    'transfer-out:' || _transfer.id::text);
  PERFORM public.apply_bank_account_movement(
    _comp, _to_account_id, 'transfer_in', ROUND(_amount, 2),
    'account_transfer', _transfer.id, 'transferencia',
    COALESCE(_transfer.description, 'Transferência entre contas próprias'),
    'transfer-in:' || _transfer.id::text);

  INSERT INTO public.financial_settlements (
    company_id, title_type, title_id, settlement_key, principal_amount,
    net_settled_amount, payment_method, account_id, is_transfer, settled_by,
    bank_account_id, transfer_id
  ) VALUES (
    _comp, 'transfer', _transfer.id, 'transfer:' || _transfer.id::text,
    ROUND(_amount, 2), ROUND(_amount, 2), 'transferencia',
    _from_account_id::text, true, auth.uid(), _from_account_id, _transfer.id
  );

  RETURN jsonb_build_object('transfer', to_jsonb(_transfer));
END;
$function$;

-- Fiado legado sem título: gera o sale_remaining que faltava (sem duplicar).
CREATE OR REPLACE FUNCTION public.create_sale_remaining_title_tx(_sale_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.financial_actor_company(ARRAY['can_view_profits', 'can_pay_suppliers']);
  _sale record;
  _entry record;
  _remaining numeric;
BEGIN
  SELECT * INTO _sale FROM public.sales
  WHERE id = _sale_id AND company_id = _comp FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Venda não encontrada nesta empresa.';
  END IF;
  SELECT * INTO _entry FROM public.financial_entries
  WHERE company_id = _comp AND sale_id = _sale_id AND source = 'sale_remaining'
  LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object('entry', to_jsonb(_entry), 'already_exists', true);
  END IF;
  _remaining := ROUND(GREATEST(
    COALESCE(NULLIF(_sale.remaining_amount, 0), _sale.total - COALESCE(_sale.amount_paid, 0)), 0), 2);
  IF _remaining <= 0.009 THEN
    RAISE EXCEPTION 'Venda sem saldo a receber para gerar título.';
  END IF;
  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  INSERT INTO public.financial_entries (
    company_id, kind, expense_type, category, description, party_name,
    document_number, amount, due_date, competence_date, paid, notes, sale_id, source
  ) VALUES (
    _comp, 'income', 'variable', 'Contas a receber — vendas',
    format('Saldo da venda #%s', _sale.number), _sale.customer_name,
    _sale.number::text, _remaining, CURRENT_DATE,
    (_sale.created_at AT TIME ZONE COALESCE(
      (SELECT timezone FROM public.companies WHERE id = _comp), 'America/Sao_Paulo'))::date,
    false, 'Título gerado na integração financeira (38.16) para fiado legado.',
    _sale_id, 'sale_remaining'
  )
  RETURNING * INTO _entry;
  RETURN jsonb_build_object('entry', to_jsonb(_entry), 'already_exists', false);
END;
$function$;

CREATE OR REPLACE FUNCTION public.set_financial_entry_reconciled_tx(
  _entry_id uuid,
  _reconciled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.financial_actor_company(ARRAY['can_view_profits', 'can_pay_suppliers']);
  _entry record;
BEGIN
  SELECT * INTO _entry FROM public.financial_entries
  WHERE id = _entry_id AND company_id = _comp FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Título financeiro não encontrado nesta empresa.';
  END IF;
  IF COALESCE(_reconciled, false) AND NOT _entry.paid THEN
    RAISE EXCEPTION 'Só título baixado pode ser conciliado com o extrato.';
  END IF;
  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  UPDATE public.financial_entries
  SET reconciled = COALESCE(_reconciled, false),
      reconciled_at = CASE WHEN COALESCE(_reconciled, false) THEN now() ELSE NULL END,
      reconciled_by = CASE WHEN COALESCE(_reconciled, false) THEN auth.uid() ELSE NULL END
  WHERE id = _entry_id AND company_id = _comp
  RETURNING * INTO _entry;
  RETURN to_jsonb(_entry);
END;
$function$;

-- 7. Conciliação básica: pendências com baixa por evidência -------------------
CREATE OR REPLACE FUNCTION public.list_pending_reconciliations()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.financial_actor_company(ARRAY['can_view_profits', 'can_pay_suppliers']);
  _result jsonb;
BEGIN
  SELECT COALESCE(jsonb_agg(item ORDER BY item ->> 'created_at'), '[]'::jsonb)
  INTO _result
  FROM (
    SELECT jsonb_build_object(
      'kind', a.status,
      'allocation_id', a.id,
      'entry_id', a.financial_entry_id,
      'refund_id', a.refund_id,
      'sale_id', a.sale_id,
      'method', a.method,
      'amount', a.amount,
      'description', CASE WHEN a.status = 'pending_cash'
        THEN 'Reembolso em dinheiro aguardando abertura de caixa'
        ELSE 'Estorno aguardando evidência do provedor' END,
      'created_at', a.created_at
    ) AS item
    FROM public.sale_refund_allocations a
    WHERE a.company_id = _comp AND a.status IN ('pending_cash', 'pending_provider')
    UNION ALL
    SELECT jsonb_build_object(
      'kind', 'omnichannel_refund',
      'allocation_id', NULL,
      'entry_id', fe.id,
      'refund_id', NULL,
      'sale_id', NULL,
      'method', fe.payment_method,
      'amount', ROUND(fe.amount - COALESCE(fe.settled_amount, 0), 2),
      'description', fe.description,
      'created_at', fe.created_at
    )
    FROM public.financial_entries fe
    WHERE fe.company_id = _comp AND fe.source = 'omnichannel_refund' AND NOT fe.paid
  ) pending;
  RETURN _result;
END;
$function$;

CREATE OR REPLACE FUNCTION public.settle_pending_provider_refund_tx(
  _allocation_id uuid,
  _evidence_reference text,
  _bank_account_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.financial_actor_company(ARRAY['can_view_profits', 'can_pay_suppliers']);
  _alloc record;
  _effect jsonb := '{}'::jsonb;
BEGIN
  IF trim(coalesce(_evidence_reference, '')) = '' THEN
    RAISE EXCEPTION 'Baixa de estorno do provedor exige evidência (referência do provedor).';
  END IF;
  SELECT * INTO _alloc
  FROM public.sale_refund_allocations
  WHERE id = _allocation_id AND company_id = _comp
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pendência de estorno não encontrada nesta empresa.';
  END IF;
  IF _alloc.status = 'pending_cash' THEN
    RAISE EXCEPTION 'Pendência em dinheiro baixa na abertura do caixa, não por evidência.';
  END IF;
  IF _alloc.status <> 'pending_provider' THEN
    RAISE EXCEPTION 'Esta pendência já foi baixada.';
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);
  IF _alloc.financial_entry_id IS NOT NULL THEN
    _effect := public.apply_settlement_cash_effect(
      _comp, -_alloc.amount, _bank_account_id, _alloc.method,
      'financial_entry', _alloc.financial_entry_id,
      format('Estorno confirmado pelo provedor: %s', trim(_evidence_reference)),
      'pending-provider:' || _alloc.id::text);
    UPDATE public.financial_entries
    SET paid = true, paid_at = COALESCE(paid_at, now()),
        settled_amount = amount, payment_method = _alloc.method,
        bank_account_id = COALESCE(_bank_account_id, bank_account_id),
        notes = trim(coalesce(notes, '') || ' Evidência do provedor: ' || trim(_evidence_reference))
    WHERE id = _alloc.financial_entry_id AND company_id = _comp;
  END IF;

  UPDATE public.sale_refund_allocations
  SET status = 'completed'
  WHERE id = _alloc.id;

  UPDATE public.sale_refunds sr
  SET refund_status = CASE
        WHEN EXISTS (SELECT 1 FROM public.sale_refund_allocations x
                     WHERE x.refund_id = sr.id AND x.status = 'pending_cash')
          THEN 'pending_cash'
        WHEN EXISTS (SELECT 1 FROM public.sale_refund_allocations x
                     WHERE x.refund_id = sr.id AND x.status = 'pending_provider')
          THEN 'pending_provider'
        ELSE 'completed' END
  WHERE sr.id = _alloc.refund_id AND sr.company_id = _comp;

  UPDATE public.payment_refunds
  SET status = 'completed', completed_at = COALESCE(completed_at, now()),
      provider_refund_id = COALESCE(provider_refund_id, trim(_evidence_reference))
  WHERE company_id = _comp AND status = 'pending'
    AND transaction_id IN (
      SELECT pt.id FROM public.payment_transactions pt
      WHERE pt.company_id = _comp AND pt.sale_id = _alloc.sale_id);

  RETURN jsonb_build_object('allocation_id', _alloc.id, 'status', 'completed',
                            'amount', _alloc.amount, 'effect', _effect);
END;
$function$;

-- 8. Fluxo de caixa realizado (entradas/saídas efetivas) ----------------------
-- Separado da projeção (títulos em aberto) e do DRE (competência).
-- Transferências entre contas, abertura de conta, sangria/suprimento com
-- conta vinculada e cartão ainda não liquidado NÃO são fluxo realizado.
CREATE OR REPLACE FUNCTION public.get_cash_flow_realized(
  _from date,
  _to date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.financial_actor_company(ARRAY['can_view_profits', 'can_pay_suppliers']);
  _tz text;
  _result jsonb;
BEGIN
  IF _from IS NULL OR _to IS NULL OR _to < _from THEN
    RAISE EXCEPTION 'Período inválido para o fluxo de caixa.';
  END IF;
  SELECT COALESCE(timezone, 'America/Sao_Paulo') INTO _tz
  FROM public.companies WHERE id = _comp;

  WITH movements AS (
    -- Baixas com conta vinculada (ledger).
    SELECT 'conta_bancaria' AS channel, m.amount
    FROM public.bank_account_movements m
    WHERE m.company_id = _comp
      AND m.kind IN ('settlement_in', 'settlement_out')
      AND (m.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to
    UNION ALL
    -- Dinheiro de vendas na gaveta (líquido de troco).
    SELECT 'caixa_dinheiro', sp.amount
    FROM public.sale_payments sp
    JOIN public.sales s ON s.id = sp.sale_id
    WHERE s.company_id = _comp
      AND COALESCE(sp.payment_method, sp.method) = 'dinheiro'
      AND (s.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to
    UNION ALL
    -- Saídas/entradas da gaveta por estorno e títulos em dinheiro.
    SELECT 'caixa_dinheiro',
           CASE WHEN cm.kind = 'recebimento_titulo' THEN cm.amount ELSE -cm.amount END
    FROM public.cash_movements cm
    JOIN public.cash_sessions cs ON cs.id = cm.session_id
    WHERE cs.company_id = _comp
      AND cm.kind IN ('estorno_venda', 'recebimento_titulo', 'pagamento_titulo')
      AND (cm.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to
    UNION ALL
    -- Pix/transferência/vale recebidos na venda (manual ou confirmado).
    -- charge_generated não entrou; quando baixar o título, a baixa conta.
    SELECT CASE WHEN COALESCE(sp.payment_method, sp.method) = 'pix'
                THEN 'pix' ELSE 'outros_recebimentos' END,
           sp.amount
    FROM public.sale_payments sp
    JOIN public.sales s ON s.id = sp.sale_id
    WHERE s.company_id = _comp
      AND COALESCE(sp.payment_method, sp.method) IN
          ('pix', 'transferencia', 'vale_alimentacao', 'vale_refeicao')
      AND COALESCE(sp.status, 'manual_registered') IN ('manual_registered', 'provider_confirmed')
      AND (s.created_at AT TIME ZONE _tz)::date BETWEEN _from AND _to
    UNION ALL
    -- Baixas de títulos sem conta e sem dinheiro (modalidade registrada).
    SELECT 'baixa_titulos',
           CASE WHEN fs.title_type = 'payable' THEN -fs.net_settled_amount
                ELSE fs.net_settled_amount END
    FROM public.financial_settlements fs
    WHERE fs.company_id = _comp
      AND NOT fs.is_transfer
      AND fs.bank_account_id IS NULL
      AND COALESCE(fs.payment_method, '') <> 'dinheiro'
      AND (fs.settled_at AT TIME ZONE _tz)::date BETWEEN _from AND _to
    UNION ALL
    -- Recebimento online (título já nasce pago, sem conta de gaveta).
    SELECT 'online', fe.amount
    FROM public.financial_entries fe
    WHERE fe.company_id = _comp AND fe.source = 'omnichannel_order'
      AND fe.paid AND fe.bank_account_id IS NULL
      AND (COALESCE(fe.paid_at, fe.created_at) AT TIME ZONE _tz)::date BETWEEN _from AND _to
    UNION ALL
    -- Estorno Pix/cartão manual pago sem conta (sem linha de baixa própria).
    SELECT 'estornos', -fe.amount
    FROM public.financial_entries fe
    WHERE fe.company_id = _comp AND fe.source = 'sale_refund'
      AND fe.paid AND fe.bank_account_id IS NULL
      AND COALESCE(fe.payment_method, '') <> 'dinheiro'
      AND (COALESCE(fe.paid_at, fe.created_at) AT TIME ZONE _tz)::date BETWEEN _from AND _to
  ),
  totals AS (
    SELECT
      COALESCE(ROUND(SUM(amount) FILTER (WHERE amount > 0), 2), 0) AS inflows,
      COALESCE(ROUND(-SUM(amount) FILTER (WHERE amount < 0), 2), 0) AS outflows,
      COALESCE(ROUND(SUM(amount), 2), 0) AS net
    FROM movements
  ),
  by_channel AS (
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
             'channel', channel, 'net', net,
             'inflows', inflows, 'outflows', outflows)
             ORDER BY channel), '[]'::jsonb) AS channels
    FROM (
      SELECT channel,
             ROUND(SUM(amount), 2) AS net,
             COALESCE(ROUND(SUM(amount) FILTER (WHERE amount > 0), 2), 0) AS inflows,
             COALESCE(ROUND(-SUM(amount) FILTER (WHERE amount < 0), 2), 0) AS outflows
      FROM movements
      GROUP BY channel
    ) grouped
  )
  SELECT jsonb_build_object(
    'from', _from, 'to', _to, 'timezone', _tz,
    'inflows', t.inflows, 'outflows', t.outflows, 'net', t.net,
    'by_channel', b.channels
  )
  INTO _result
  FROM totals t CROSS JOIN by_channel b;
  RETURN _result;
END;
$function$;

-- 9. DRE única (38.16): view com security_invoker + RPC consumindo a view -----
DROP VIEW IF EXISTS public.vw_managerial_dre_summary;
CREATE VIEW public.vw_managerial_dre_summary
WITH (security_invoker = true) AS
WITH company_tz AS (
  SELECT id AS company_id, COALESCE(timezone, 'America/Sao_Paulo') AS tz
  FROM public.companies
),
sales_included AS (
  -- Venda cancelada só entra se há reversão registrada: aí o bruto da venda
  -- e a dedução da devolução se anulam. Cancelada legada sem reversão fica
  -- fora (não inventa receita nem dedução).
  SELECT s.*
  FROM public.sales s
  WHERE s.status IN ('completed', 'concluida', 'parcialmente_cancelada', 'partially_refunded')
     OR (s.status IN ('cancelled', 'cancelada')
         AND EXISTS (SELECT 1 FROM public.sale_refunds sr WHERE sr.sale_id = s.id))
),
sales_agg AS (
  SELECT
    s.company_id,
    date_trunc('month', (s.created_at AT TIME ZONE ct.tz))::date AS competence_month,
    ROUND(SUM(COALESCE(s.subtotal, 0)
              + GREATEST(COALESCE(s.surcharge, 0), COALESCE(s.surcharge_amount, 0))
              + COALESCE(s.delivery_fee, 0) + COALESCE(s.service_fee, 0)), 2) AS gross_revenue,
    ROUND(SUM(COALESCE(s.discount, 0)), 2) AS sales_discounts,
    ROUND(SUM(CASE WHEN s.status IN ('cancelled', 'cancelada')
                   THEN COALESCE(s.total, 0) ELSE 0 END), 2) AS cancelled_sales_amount,
    COUNT(*) FILTER (WHERE s.status NOT IN ('cancelled', 'cancelada')) AS completed_sales_count,
    ROUND(COALESCE(SUM((
      SELECT COALESCE(SUM(si.quantity
                          * COALESCE(NULLIF(si.cost_price, 0), si.unit_cost_at_sale, 0)), 0)
      FROM public.sale_items si WHERE si.sale_id = s.id
    )), 0), 2) AS cmv_cost
  FROM sales_included s
  JOIN company_tz ct ON ct.company_id = s.company_id
  GROUP BY s.company_id, date_trunc('month', (s.created_at AT TIME ZONE ct.tz))::date
),
refunds_agg AS (
  -- Devolução deduz receita no mês da devolução (competência), pelo valor
  -- bruto revertido proporcional; CMV reverte só o retorno revendável.
  SELECT
    sr.company_id,
    date_trunc('month', (sr.created_at AT TIME ZONE ct.tz))::date AS competence_month,
    ROUND(SUM(COALESCE(sr.gross_amount,
                       sr.refunded_amount + COALESCE(sr.receivable_reduction_amount, 0))), 2)
      AS refunds_deduction,
    ROUND(COALESCE(SUM((
      SELECT COALESCE(SUM(sri.quantity
                          * COALESCE(NULLIF(si.cost_price, 0), si.unit_cost_at_sale, 0)), 0)
      FROM public.sale_refund_items sri
      JOIN public.sale_items si ON si.id = sri.sale_item_id
      WHERE sri.refund_id = sr.id
        AND (sri.condition = 'revendavel'
             OR (sri.condition IS NULL AND COALESCE(sri.returned_to_stock, false)))
    )), 0), 2) AS cmv_reversal
  FROM public.sale_refunds sr
  JOIN company_tz ct ON ct.company_id = sr.company_id
  GROUP BY sr.company_id, date_trunc('month', (sr.created_at AT TIME ZONE ct.tz))::date
),
online_agg AS (
  -- Pedido online só reconhece receita com pagamento (evidência/manual
  -- auditado); estorno pendente/concluído deduz. CMV pelo custo histórico
  -- do item, líquido do cancelado/devolvido.
  SELECT
    o.company_id,
    date_trunc('month', (COALESCE(o.payment_confirmed_at, o.created_at) AT TIME ZONE ct.tz))::date
      AS competence_month,
    ROUND(SUM(o.paid_amount), 2) AS gross_revenue,
    ROUND(SUM(LEAST(o.paid_amount,
                    COALESCE(o.refunded_amount, 0) + COALESCE(o.refund_pending_amount, 0))), 2)
      AS refunds_deduction,
    COUNT(*) AS orders_count,
    ROUND(COALESCE(SUM((
      SELECT COALESCE(SUM(GREATEST(oi.quantity - COALESCE(oi.cancelled_quantity, 0), 0)
                          * COALESCE(oi.cost_price, 0)), 0)
      FROM public.omnichannel_order_items oi WHERE oi.order_id = o.id
    )), 0), 2) AS cmv_cost
  FROM public.omnichannel_orders o
  JOIN company_tz ct ON ct.company_id = o.company_id
  WHERE COALESCE(o.paid_amount, 0) > 0
  GROUP BY o.company_id,
           date_trunc('month', (COALESCE(o.payment_confirmed_at, o.created_at) AT TIME ZONE ct.tz))::date
),
entries_agg AS (
  -- Só lançamento manual entra como outra receita/despesa operacional.
  -- Título de operação (sale_remaining/omnichannel/sale_refund) já está na
  -- receita/dedução acima; contá-lo aqui duplicaria. Fornecedor não é
  -- despesa: mercadoria entra pelo CMV, pagamento é baixa de obrigação.
  SELECT
    fe.company_id,
    date_trunc('month', COALESCE(fe.competence_date, fe.due_date))::date AS competence_month,
    ROUND(COALESCE(SUM(fe.amount) FILTER (WHERE fe.kind = 'income'), 0), 2) AS other_income,
    ROUND(COALESCE(SUM(fe.amount) FILTER (
      WHERE fe.kind = 'expense' AND fe.expense_type = 'tax'), 0), 2) AS taxes,
    ROUND(COALESCE(SUM(fe.amount) FILTER (
      WHERE fe.kind = 'expense' AND fe.expense_type IN ('fixed', 'payroll')), 0), 2)
      AS fixed_expenses,
    ROUND(COALESCE(SUM(fe.amount) FILTER (
      WHERE fe.kind = 'expense' AND fe.expense_type = 'variable'), 0), 2) AS variable_expenses
  FROM public.financial_entries fe
  WHERE fe.source IS NULL
  GROUP BY fe.company_id, date_trunc('month', COALESCE(fe.competence_date, fe.due_date))::date
),
card_fees_agg AS (
  -- Taxa pela competência da venda (recebível gerado no checkout, já líquido
  -- da redução por estorno); recebível manual, pelo vencimento esperado.
  SELECT
    cr.company_id,
    COALESCE(
      date_trunc('month', (s.created_at AT TIME ZONE ct.tz))::date,
      date_trunc('month', cr.expected_date)::date
    ) AS competence_month,
    ROUND(SUM(COALESCE(NULLIF(cr.fee_amount, 0),
                       GREATEST(cr.gross_amount - cr.net_amount, 0))), 2) AS card_fees
  FROM public.card_receivables cr
  JOIN company_tz ct ON ct.company_id = cr.company_id
  LEFT JOIN public.sales s ON s.id = cr.sale_id
  WHERE COALESCE(cr.status, 'pending') <> 'cancelled'
  GROUP BY cr.company_id,
           COALESCE(date_trunc('month', (s.created_at AT TIME ZONE ct.tz))::date,
                    date_trunc('month', cr.expected_date)::date)
),
months AS (
  SELECT company_id, competence_month FROM sales_agg
  UNION SELECT company_id, competence_month FROM refunds_agg
  UNION SELECT company_id, competence_month FROM online_agg
  UNION SELECT company_id, competence_month FROM entries_agg
  UNION SELECT company_id, competence_month FROM card_fees_agg
)
SELECT
  m.company_id,
  m.competence_month::timestamptz AS competence_month,
  ROUND(COALESCE(sa.gross_revenue, 0) + COALESCE(oa.gross_revenue, 0), 2) AS gross_revenue,
  COALESCE(sa.sales_discounts, 0) AS sales_discounts,
  COALESCE(sa.cancelled_sales_amount, 0) AS cancelled_sales_amount,
  ROUND(COALESCE(sa.gross_revenue, 0) + COALESCE(oa.gross_revenue, 0)
        - COALESCE(sa.sales_discounts, 0)
        - COALESCE(ra.refunds_deduction, 0) - COALESCE(oa.refunds_deduction, 0)
        - COALESCE(ea.taxes, 0) + COALESCE(ea.other_income, 0), 2) AS net_revenue,
  ROUND(COALESCE(sa.cmv_cost, 0) + COALESCE(oa.cmv_cost, 0)
        - COALESCE(ra.cmv_reversal, 0), 2) AS cmv_cost,
  COALESCE(sa.completed_sales_count, 0) + COALESCE(oa.orders_count, 0) AS completed_sales_count,
  ROUND(COALESCE(ra.refunds_deduction, 0) + COALESCE(oa.refunds_deduction, 0), 2)
    AS refunds_deduction,
  COALESCE(ea.other_income, 0) AS other_income,
  COALESCE(ea.taxes, 0) AS taxes,
  COALESCE(ea.fixed_expenses, 0) AS fixed_expenses,
  COALESCE(ea.variable_expenses, 0) AS variable_expenses,
  COALESCE(cf.card_fees, 0) AS card_fees,
  ROUND(COALESCE(sa.gross_revenue, 0) + COALESCE(oa.gross_revenue, 0)
        - COALESCE(sa.sales_discounts, 0)
        - COALESCE(ra.refunds_deduction, 0) - COALESCE(oa.refunds_deduction, 0)
        - COALESCE(ea.taxes, 0) + COALESCE(ea.other_income, 0)
        - (COALESCE(sa.cmv_cost, 0) + COALESCE(oa.cmv_cost, 0)
           - COALESCE(ra.cmv_reversal, 0)), 2) AS gross_profit,
  COALESCE(oa.gross_revenue, 0) AS online_gross_revenue,
  COALESCE(oa.orders_count, 0) AS online_orders_count
FROM months m
LEFT JOIN sales_agg sa
  ON sa.company_id = m.company_id AND sa.competence_month = m.competence_month
LEFT JOIN refunds_agg ra
  ON ra.company_id = m.company_id AND ra.competence_month = m.competence_month
LEFT JOIN online_agg oa
  ON oa.company_id = m.company_id AND oa.competence_month = m.competence_month
LEFT JOIN entries_agg ea
  ON ea.company_id = m.company_id AND ea.competence_month = m.competence_month
LEFT JOIN card_fees_agg cf
  ON cf.company_id = m.company_id AND cf.competence_month = m.competence_month;

COMMENT ON VIEW public.vw_managerial_dre_summary IS
  'DRE gerencial única por competência (38.16): security_invoker (RLS do chamador), fuso da empresa, devolução como dedução de receita, CMV histórico líquido de retorno revendável, online só com pagamento.';

REVOKE ALL ON public.vw_managerial_dre_summary FROM PUBLIC, anon;
GRANT SELECT ON public.vw_managerial_dre_summary TO authenticated, service_role;
-- security_invoker exige SELECT nas tabelas-base; a RLS de cada uma continua
-- sendo quem isola o tenant (grant sem policy não libera linha nenhuma).
GRANT SELECT ON public.companies, public.sales, public.sale_items,
  public.sale_refunds, public.sale_refund_items, public.omnichannel_orders,
  public.omnichannel_order_items, public.financial_entries,
  public.card_receivables, public.cost_centers, public.bank_accounts,
  public.supplier_payables, public.cash_sessions, public.cash_movements,
  public.sale_payments
  TO authenticated;

CREATE OR REPLACE FUNCTION public.get_dre_report(_month text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  _comp uuid := public.financial_actor_company(ARRAY['can_view_profits']);
  _month_date date;
  _row record;
  _by_cost_center jsonb;
BEGIN
  IF _month !~ '^\d{4}-\d{2}$' THEN
    RAISE EXCEPTION 'Mês inválido: use YYYY-MM.';
  END IF;
  _month_date := (_month || '-01')::date;

  SELECT * INTO _row
  FROM public.vw_managerial_dre_summary
  WHERE company_id = _comp AND competence_month::date = _month_date;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('name', name, 'total', total)
                            ORDER BY total DESC), '[]'::jsonb)
  INTO _by_cost_center
  FROM (
    SELECT COALESCE(cc.name, 'Sem Centro de Custo') AS name,
           ROUND(SUM(fe.amount), 2) AS total
    FROM public.financial_entries fe
    LEFT JOIN public.cost_centers cc ON cc.id = fe.cost_center_id
    WHERE fe.company_id = _comp AND fe.source IS NULL AND fe.kind = 'expense'
      AND date_trunc('month', COALESCE(fe.competence_date, fe.due_date))::date = _month_date
    GROUP BY COALESCE(cc.name, 'Sem Centro de Custo')
  ) grouped;

  RETURN jsonb_build_object(
    'month', _month,
    'gross_revenue', COALESCE(_row.gross_revenue, 0),
    'sales_discounts', COALESCE(_row.sales_discounts, 0),
    'refunds_deduction', COALESCE(_row.refunds_deduction, 0),
    'other_income', COALESCE(_row.other_income, 0),
    'taxes', COALESCE(_row.taxes, 0),
    'net_revenue', COALESCE(_row.net_revenue, 0),
    'cmv_cost', COALESCE(_row.cmv_cost, 0),
    'gross_profit', COALESCE(_row.gross_profit, 0),
    'fixed_expenses', COALESCE(_row.fixed_expenses, 0),
    'variable_expenses', COALESCE(_row.variable_expenses, 0),
    'card_fees', COALESCE(_row.card_fees, 0),
    'completed_sales_count', COALESCE(_row.completed_sales_count, 0),
    'online_gross_revenue', COALESCE(_row.online_gross_revenue, 0),
    'by_cost_center', _by_cost_center
  );
END;
$function$;

-- 10. Guardas: estado financeiro/caixa só muda pelas RPCs ----------------------
-- Correção de trigger quebrado da fase 32: guard_closed_cash_register_session
-- referenciava NEW.cash_register_id, coluna que cash_movements não tem —
-- qualquer INSERT em cash_movements (sangria/suprimento/estorno) falhava num
-- banco montado só pelas migrations. A regra pretendida é: sem movimento em
-- sessão encerrada, resolvida por session_id.
CREATE OR REPLACE FUNCTION public.guard_closed_cash_register_session()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_status text;
  v_company uuid;
BEGIN
  SELECT status, company_id INTO v_status, v_company
  FROM public.cash_sessions
  WHERE id = NEW.session_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'BLOQUEIO DE CAIXA: Sessão de caixa do movimento não existe.';
  END IF;
  IF v_status <> 'open' THEN
    RAISE EXCEPTION 'BLOQUEIO DE CAIXA: Não é permitido registrar movimentações em uma sessão de caixa já encerrada.';
  END IF;
  IF NEW.company_id IS NOT NULL AND v_company IS NOT NULL
     AND NEW.company_id <> v_company THEN
    RAISE EXCEPTION 'BLOQUEIO DE CAIXA: Movimento de outra empresa na sessão.';
  END IF;
  IF NEW.company_id IS NULL THEN
    NEW.company_id := v_company;
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_cash_session_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public.is_trusted_mutation() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION 'BLOQUEIO (38.14): Abertura de caixa só por open_cash_session_tx.';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.opening_amount IS DISTINCT FROM OLD.opening_amount
     OR NEW.expected_amount IS DISTINCT FROM OLD.expected_amount
     OR NEW.counted_amount IS DISTINCT FROM OLD.counted_amount
     OR NEW.difference_amount IS DISTINCT FROM OLD.difference_amount
     OR NEW.closed_at IS DISTINCT FROM OLD.closed_at
     OR NEW.company_id IS DISTINCT FROM OLD.company_id
     OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.manager_reviewed_by IS DISTINCT FROM OLD.manager_reviewed_by
     OR NEW.manager_reviewed_at IS DISTINCT FROM OLD.manager_reviewed_at THEN
    RAISE EXCEPTION 'BLOQUEIO (38.14): Fechamento/conferência de caixa só pelas RPCs (o banco recalcula o esperado).';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_cash_session_mutation ON public.cash_sessions;
CREATE TRIGGER trg_guard_cash_session_mutation
  BEFORE INSERT OR UPDATE ON public.cash_sessions
  FOR EACH ROW EXECUTE FUNCTION public.guard_cash_session_mutation();

CREATE OR REPLACE FUNCTION public.guard_cash_movement_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public.is_trusted_mutation() THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  RAISE EXCEPTION 'BLOQUEIO (38.14): Movimento de gaveta só pelas RPCs de caixa/reversão/baixa.';
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_cash_movement_mutation ON public.cash_movements;
CREATE TRIGGER trg_guard_cash_movement_mutation
  BEFORE INSERT OR UPDATE OR DELETE ON public.cash_movements
  FOR EACH ROW EXECUTE FUNCTION public.guard_cash_movement_mutation();

COMMENT ON COLUMN public.cash_movements.kind IS
  'suprimento | sangria | estorno_venda (reembolso em dinheiro) | recebimento_titulo | pagamento_titulo (baixa de título em dinheiro na gaveta, 38.16). amount sempre positivo; sinal vem do kind.';

CREATE OR REPLACE FUNCTION public.guard_bank_account_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public.is_trusted_mutation() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    -- Cadastro direto legado: saldo nasce igual ao inicial, nunca arbitrário.
    NEW.current_balance := COALESCE(NEW.initial_balance, 0);
    RETURN NEW;
  END IF;
  IF NEW.current_balance IS DISTINCT FROM OLD.current_balance
     OR NEW.initial_balance IS DISTINCT FROM OLD.initial_balance
     OR NEW.company_id IS DISTINCT FROM OLD.company_id THEN
    RAISE EXCEPTION 'BLOQUEIO (38.16): Saldo de conta só muda por baixa/transferência transacional com ledger.';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_bank_account_mutation ON public.bank_accounts;
CREATE TRIGGER trg_guard_bank_account_mutation
  BEFORE INSERT OR UPDATE ON public.bank_accounts
  FOR EACH ROW EXECUTE FUNCTION public.guard_bank_account_mutation();

CREATE OR REPLACE FUNCTION public.guard_financial_entry_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public.is_trusted_mutation() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.source IS NOT NULL THEN
      RAISE EXCEPTION 'BLOQUEIO (38.16): Título de operação só nasce da operação (checkout/online/reversão).';
    END IF;
    IF COALESCE(NEW.paid, false) OR COALESCE(NEW.settled_amount, 0) <> 0 THEN
      RAISE EXCEPTION 'BLOQUEIO (38.16): Lançamento já baixado só por create_financial_entry_tx.';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.paid IS DISTINCT FROM OLD.paid
     OR NEW.paid_at IS DISTINCT FROM OLD.paid_at
     OR NEW.settled_amount IS DISTINCT FROM OLD.settled_amount
     OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.source IS DISTINCT FROM OLD.source
     OR NEW.sale_id IS DISTINCT FROM OLD.sale_id
     OR NEW.refund_id IS DISTINCT FROM OLD.refund_id
     OR NEW.omnichannel_order_id IS DISTINCT FROM OLD.omnichannel_order_id
     OR NEW.reconciled IS DISTINCT FROM OLD.reconciled
     OR NEW.company_id IS DISTINCT FROM OLD.company_id THEN
    RAISE EXCEPTION 'BLOQUEIO (38.16): Baixa/conciliação de título só pelas RPCs financeiras.';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_financial_entry_mutation ON public.financial_entries;
CREATE TRIGGER trg_guard_financial_entry_mutation
  BEFORE INSERT OR UPDATE ON public.financial_entries
  FOR EACH ROW EXECUTE FUNCTION public.guard_financial_entry_mutation();

CREATE OR REPLACE FUNCTION public.guard_supplier_payable_settlement()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public.is_trusted_mutation() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.paid, false) OR COALESCE(NEW.settled_amount, 0) <> 0 THEN
      RAISE EXCEPTION 'BLOQUEIO (38.16): Conta a pagar nasce em aberto; baixa só por settle_supplier_payable_tx.';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.paid IS DISTINCT FROM OLD.paid
     OR NEW.paid_at IS DISTINCT FROM OLD.paid_at
     OR NEW.settled_amount IS DISTINCT FROM OLD.settled_amount
     OR NEW.amount IS DISTINCT FROM OLD.amount
     OR NEW.company_id IS DISTINCT FROM OLD.company_id THEN
    RAISE EXCEPTION 'BLOQUEIO (38.16): Baixa de conta a pagar só por settle_supplier_payable_tx.';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_supplier_payable_settlement ON public.supplier_payables;
CREATE TRIGGER trg_guard_supplier_payable_settlement
  BEFORE INSERT OR UPDATE ON public.supplier_payables
  FOR EACH ROW EXECUTE FUNCTION public.guard_supplier_payable_settlement();

CREATE OR REPLACE FUNCTION public.guard_card_receivable_settlement()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public.is_trusted_mutation() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.sale_id IS NOT NULL OR NEW.sale_payment_id IS NOT NULL THEN
      RAISE EXCEPTION 'BLOQUEIO (38.16): Recebível de venda só nasce do checkout.';
    END IF;
    IF COALESCE(NEW.settled, false) OR COALESCE(NEW.settled_amount, 0) <> 0 THEN
      RAISE EXCEPTION 'BLOQUEIO (38.16): Recebível nasce pendente; liquidação só por settle_card_receivable_tx.';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.settled IS DISTINCT FROM OLD.settled
     OR NEW.settled_at IS DISTINCT FROM OLD.settled_at
     OR NEW.settled_amount IS DISTINCT FROM OLD.settled_amount
     OR NEW.gross_amount IS DISTINCT FROM OLD.gross_amount
     OR NEW.net_amount IS DISTINCT FROM OLD.net_amount
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.company_id IS DISTINCT FROM OLD.company_id THEN
    RAISE EXCEPTION 'BLOQUEIO (38.16): Liquidação de recebível só por settle_card_receivable_tx.';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_card_receivable_settlement ON public.card_receivables;
CREATE TRIGGER trg_guard_card_receivable_settlement
  BEFORE INSERT OR UPDATE ON public.card_receivables
  FOR EACH ROW EXECUTE FUNCTION public.guard_card_receivable_settlement();

CREATE OR REPLACE FUNCTION public.guard_financial_ledger_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public.is_trusted_mutation() THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  RAISE EXCEPTION 'BLOQUEIO (38.16): Ledger/transferência/baixa só pelas RPCs financeiras.';
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_bank_account_movements ON public.bank_account_movements;
CREATE TRIGGER trg_guard_bank_account_movements
  BEFORE INSERT OR UPDATE OR DELETE ON public.bank_account_movements
  FOR EACH ROW EXECUTE FUNCTION public.guard_financial_ledger_mutation();
DROP TRIGGER IF EXISTS trg_guard_account_transfers ON public.account_transfers;
CREATE TRIGGER trg_guard_account_transfers
  BEFORE INSERT OR UPDATE OR DELETE ON public.account_transfers
  FOR EACH ROW EXECUTE FUNCTION public.guard_financial_ledger_mutation();
DROP TRIGGER IF EXISTS trg_guard_financial_settlements ON public.financial_settlements;
CREATE TRIGGER trg_guard_financial_settlements
  BEFORE INSERT OR UPDATE OR DELETE ON public.financial_settlements
  FOR EACH ROW EXECUTE FUNCTION public.guard_financial_ledger_mutation();

-- 11. Grants das RPCs públicas -------------------------------------------------
REVOKE ALL ON FUNCTION public.create_bank_account_tx(text, text, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_financial_entry_tx(text, text, text, text, numeric, date, uuid, uuid, text, text, boolean, text, text, date, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.settle_financial_entry_tx(uuid, numeric, uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.settle_supplier_payable_tx(uuid, numeric, uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.settle_card_receivable_tx(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.transfer_between_accounts_tx(uuid, uuid, numeric, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_sale_remaining_title_tx(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_financial_entry_reconciled_tx(uuid, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.list_pending_reconciliations() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.settle_pending_provider_refund_tx(uuid, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_cash_flow_realized(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_dre_report(text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_bank_account_tx(text, text, numeric) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_financial_entry_tx(text, text, text, text, numeric, date, uuid, uuid, text, text, boolean, text, text, date, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.settle_financial_entry_tx(uuid, numeric, uuid, text, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.settle_supplier_payable_tx(uuid, numeric, uuid, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.settle_card_receivable_tx(uuid, uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.transfer_between_accounts_tx(uuid, uuid, numeric, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.create_sale_remaining_title_tx(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_financial_entry_reconciled_tx(uuid, boolean) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.list_pending_reconciliations() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.settle_pending_provider_refund_tx(uuid, text, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_cash_flow_realized(date, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_dre_report(text) TO authenticated, service_role;
