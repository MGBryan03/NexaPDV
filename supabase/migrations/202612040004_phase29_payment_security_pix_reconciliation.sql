-- ==============================================================================
-- NEXAPDV v1.20.0 - FASE 29: SEGURANÇA DE PAGAMENTOS, PIX, WEBHOOKS & CONCILIAÇÃO
-- ==============================================================================

-- 1. Provedores de Pagamento por Empresa (camada plugável; confirmação automática desabilitada sem homologação)
CREATE TABLE IF NOT EXISTS public.payment_providers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  provider_code text NOT NULL, -- manual | gerencianet_efi | mercadopago | asaas | pagseguro | stripe
  display_name text NOT NULL,
  environment text NOT NULL DEFAULT 'disabled', -- disabled | sandbox | production
  auto_confirm_enabled boolean NOT NULL DEFAULT false,
  webhook_secret_hash text,
  receiver_account_id text,
  supported_methods text[] NOT NULL DEFAULT ARRAY['pix'],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, provider_code)
);

-- 2. Evolução de pix_charges para Pix Dinâmico Real (sem inventar identificadores bancários)
ALTER TABLE public.pix_charges
  ADD COLUMN IF NOT EXISTS provider_code text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS provider_charge_id text,
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'BRL',
  ADD COLUMN IF NOT EXISTS confirmed_amount numeric,
  ADD COLUMN IF NOT EXISTS divergence_amount numeric NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS divergence_reason text,
  ADD COLUMN IF NOT EXISTS channel text NOT NULL DEFAULT 'pos', -- pos | online | delivery
  ADD COLUMN IF NOT EXISTS verified_by_provider boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS state_version integer NOT NULL DEFAULT 1;

-- 3. Transações de Pagamento Individuais (suporta pagamentos múltiplos e distinção manual vs. integrado)
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  sale_id uuid REFERENCES public.sales(id) ON DELETE RESTRICT,
  omnichannel_order_id uuid REFERENCES public.omnichannel_orders(id) ON DELETE RESTRICT,
  pix_charge_id uuid REFERENCES public.pix_charges(id) ON DELETE RESTRICT,
  channel text NOT NULL DEFAULT 'pos', -- pos | online | delivery
  payment_method text NOT NULL, -- cash | pix | credit_card | debit_card | store_credit | voucher
  capture_mode text NOT NULL DEFAULT 'manual', -- manual | gateway_api | tef_pos
  verified_by_provider boolean NOT NULL DEFAULT false,
  provider_code text,
  provider_tx_id text,
  card_brand text,
  card_last4 text CHECK (card_last4 IS NULL OR char_length(card_last4) = 4),
  installments integer NOT NULL DEFAULT 1 CHECK (installments >= 1),
  gross_amount numeric NOT NULL CHECK (gross_amount > 0),
  fee_amount numeric NOT NULL DEFAULT 0 CHECK (fee_amount >= 0),
  net_amount numeric NOT NULL DEFAULT 0,
  change_given numeric NOT NULL DEFAULT 0 CHECK (change_given >= 0),
  refunded_amount numeric NOT NULL DEFAULT 0 CHECK (refunded_amount >= 0),
  currency text NOT NULL DEFAULT 'BRL',
  status text NOT NULL DEFAULT 'pending', -- pending | processing | paid | expired | cancelled | failed | partially_refunded | refunded
  expected_settlement_date date,
  state_version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_refunded_not_exceeds_gross CHECK (refunded_amount <= gross_amount)
);

-- 4. Histórico Imutável de Estados de Pagamento (impede regressão por eventos antigos)
CREATE TABLE IF NOT EXISTS public.payment_state_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  transaction_id uuid REFERENCES public.payment_transactions(id) ON DELETE CASCADE,
  pix_charge_id uuid REFERENCES public.pix_charges(id) ON DELETE CASCADE,
  previous_status text,
  new_status text NOT NULL,
  source text NOT NULL DEFAULT 'system', -- system | webhook | operator | reconciliation
  provider_event_id text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Estornos e Reembolsos Financeiros (separados do cancelamento comercial)
CREATE TABLE IF NOT EXISTS public.payment_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  transaction_id uuid NOT NULL REFERENCES public.payment_transactions(id) ON DELETE RESTRICT,
  idempotency_key text NOT NULL,
  amount numeric NOT NULL CHECK (amount > 0),
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending', -- pending | processing | completed | failed
  provider_refund_id text,
  authorized_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (company_id, idempotency_key)
);

-- 6. Registro Idempotente de Webhooks de Pagamento e Assinaturas SaaS
CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scope text NOT NULL DEFAULT 'tenant_payment', -- tenant_payment | saas_billing
  company_id uuid REFERENCES public.companies(id) ON DELETE CASCADE,
  provider_code text NOT NULL,
  provider_event_id text NOT NULL,
  event_type text NOT NULL,
  signature_valid boolean NOT NULL DEFAULT false,
  processing_status text NOT NULL DEFAULT 'received', -- received | processed | ignored_duplicate | ignored_out_of_order | rejected
  rejection_reason text,
  raw_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (scope, provider_code, provider_event_id)
);

-- 7. Conciliação Financeira por Período e Canal
CREATE TABLE IF NOT EXISTS public.payment_reconciliations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  period_start date NOT NULL,
  period_end date NOT NULL,
  channel text NOT NULL DEFAULT 'all', -- all | pos | online | delivery
  total_sales_recorded numeric NOT NULL DEFAULT 0,
  total_charges_generated numeric NOT NULL DEFAULT 0,
  total_payments_confirmed numeric NOT NULL DEFAULT 0,
  total_card_receivables numeric NOT NULL DEFAULT 0,
  total_fees numeric NOT NULL DEFAULT 0,
  total_refunds numeric NOT NULL DEFAULT 0,
  total_divergences numeric NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'open', -- open | reconciled | divergent
  reconciled_by uuid REFERENCES auth.users(id),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Blindagem RLS em todas as novas tabelas da Fase 29
DO $$
DECLARE
  tbl text;
  pay_tables text[] := ARRAY[
    'payment_providers', 'payment_transactions', 'payment_state_history',
    'payment_refunds', 'payment_reconciliations'
  ];
BEGIN
  FOREACH tbl IN ARRAY pay_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "strict_company_isolation" ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY "strict_company_isolation" ON public.%I FOR ALL TO authenticated USING (company_id = public.current_company_id()) WITH CHECK (company_id = public.current_company_id())',
      tbl
    );
  END LOOP;
END $$;

ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "webhook_events_scoped_read" ON public.payment_webhook_events;
CREATE POLICY "webhook_events_scoped_read"
  ON public.payment_webhook_events FOR SELECT TO authenticated
  USING (
    (scope = 'tenant_payment' AND company_id = public.current_company_id())
    OR (scope = 'saas_billing' AND public.is_superadmin())
  );
-- 8. Validador de hierarquia de estados (impede que eventos antigos revertam um pagamento pago/estornado)
CREATE OR REPLACE FUNCTION public.payment_status_rank(p_status text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE p_status
    WHEN 'pending' THEN 10
    WHEN 'processing' THEN 20
    WHEN 'expired' THEN 30
    WHEN 'cancelled' THEN 30
    WHEN 'failed' THEN 30
    WHEN 'paid' THEN 50
    WHEN 'partially_refunded' THEN 60
    WHEN 'refunded' THEN 70
    ELSE 0
  END;
$$;

-- 9. RPC Transacional: Processamento seguro de confirmação Pix via Webhook autenticado
CREATE OR REPLACE FUNCTION public.process_verified_pix_webhook_tx(
  p_provider_code text,
  p_provider_event_id text,
  p_txid text,
  p_paid_amount numeric,
  p_currency text DEFAULT 'BRL',
  p_new_status text DEFAULT 'paid',
  p_payer_name text DEFAULT NULL,
  p_payer_document text DEFAULT NULL,
  p_raw_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_charge record;
  v_provider record;
  v_existing_ev record;
  v_diff numeric;
BEGIN
  -- 1. Idempotência por (scope, provider_code, provider_event_id)
  SELECT * INTO v_existing_ev
  FROM public.payment_webhook_events
  WHERE scope = 'tenant_payment'
    AND provider_code = p_provider_code
    AND provider_event_id = p_provider_event_id;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'status', v_existing_ev.processing_status
    );
  END IF;

  -- 2. Localiza cobrança Pix com trava FOR UPDATE
  SELECT * INTO v_charge
  FROM public.pix_charges
  WHERE txid = p_txid
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.payment_webhook_events (
      scope, provider_code, provider_event_id, event_type, signature_valid,
      processing_status, rejection_reason, raw_payload, processed_at
    ) VALUES (
      'tenant_payment', p_provider_code, p_provider_event_id, 'pix.' || p_new_status, true,
      'rejected', 'Cobrança txid inexistente', p_raw_payload, now()
    );
    RETURN jsonb_build_object('ok', false, 'error', 'Cobrança Pix não encontrada', 'code', 'CHARGE_NOT_FOUND');
  END IF;

  -- 3. Verifica se o estabelecimento possui provedor homologado com confirmação automática habilitada
  SELECT * INTO v_provider
  FROM public.payment_providers
  WHERE company_id = v_charge.company_id
    AND provider_code = p_provider_code
    AND auto_confirm_enabled = true
    AND environment IN ('sandbox', 'production');

  IF NOT FOUND THEN
    INSERT INTO public.payment_webhook_events (
      scope, company_id, provider_code, provider_event_id, event_type, signature_valid,
      processing_status, rejection_reason, raw_payload, processed_at
    ) VALUES (
      'tenant_payment', v_charge.company_id, p_provider_code, p_provider_event_id, 'pix.' || p_new_status, true,
      'rejected', 'Provedor não homologado ou confirmação automática desabilitada', p_raw_payload, now()
    );
    RETURN jsonb_build_object('ok', false, 'error', 'Confirmação automática desabilitada para este provedor', 'code', 'PROVIDER_DISABLED');
  END IF;

  -- 4. Impede regressão de estado (evento antigo chegando fora de ordem)
  IF public.payment_status_rank(p_new_status) <= public.payment_status_rank(v_charge.status) THEN
    INSERT INTO public.payment_webhook_events (
      scope, company_id, provider_code, provider_event_id, event_type, signature_valid,
      processing_status, rejection_reason, raw_payload, processed_at
    ) VALUES (
      'tenant_payment', v_charge.company_id, p_provider_code, p_provider_event_id, 'pix.' || p_new_status, true,
      'ignored_out_of_order', format('Status atual (%s) já é igual ou superior ao evento (%s)', v_charge.status, p_new_status), p_raw_payload, now()
    );
    RETURN jsonb_build_object('ok', true, 'ignored', true, 'reason', 'out_of_order_event', 'current_status', v_charge.status);
  END IF;

  -- 5. Valida moeda e divergência de valor
  IF UPPER(COALESCE(p_currency, 'BRL')) <> UPPER(COALESCE(v_charge.currency, 'BRL')) THEN
    INSERT INTO public.payment_webhook_events (
      scope, company_id, provider_code, provider_event_id, event_type, signature_valid,
      processing_status, rejection_reason, raw_payload, processed_at
    ) VALUES (
      'tenant_payment', v_charge.company_id, p_provider_code, p_provider_event_id, 'pix.' || p_new_status, true,
      'rejected', 'Moeda divergente', p_raw_payload, now()
    );
    RETURN jsonb_build_object('ok', false, 'error', 'Moeda divergente', 'code', 'CURRENCY_MISMATCH');
  END IF;

  v_diff := ROUND(COALESCE(p_paid_amount, 0) - COALESCE(v_charge.amount, 0), 2);
  IF p_new_status = 'paid' AND ABS(v_diff) > 0.01 THEN
    UPDATE public.pix_charges
    SET confirmed_amount = p_paid_amount,
        divergence_amount = v_diff,
        divergence_reason = format('Valor recebido (%s) difere do cobrado (%s)', p_paid_amount, v_charge.amount)
    WHERE id = v_charge.id;

    INSERT INTO public.payment_webhook_events (
      scope, company_id, provider_code, provider_event_id, event_type, signature_valid,
      processing_status, rejection_reason, raw_payload, processed_at
    ) VALUES (
      'tenant_payment', v_charge.company_id, p_provider_code, p_provider_event_id, 'pix.paid', true,
      'rejected', format('Divergência de valor: esperado %s, recebido %s', v_charge.amount, p_paid_amount), p_raw_payload, now()
    );
    RETURN jsonb_build_object('ok', false, 'error', 'Divergência de valor registrada', 'code', 'AMOUNT_MISMATCH', 'divergence', v_diff);
  END IF;

  -- 6. Atualiza cobrança, transação vinculada e histórico imutável
  UPDATE public.pix_charges
  SET status = p_new_status,
      confirmed_amount = CASE WHEN p_new_status = 'paid' THEN p_paid_amount ELSE confirmed_amount END,
      paid_at = CASE WHEN p_new_status = 'paid' THEN now() ELSE paid_at END,
      payer_name = COALESCE(p_payer_name, payer_name),
      payer_document = COALESCE(p_payer_document, payer_document),
      verified_by_provider = true,
      state_version = state_version + 1
  WHERE id = v_charge.id;

  UPDATE public.payment_transactions
  SET status = p_new_status,
      verified_by_provider = true,
      provider_code = p_provider_code,
      provider_tx_id = p_provider_event_id,
      state_version = state_version + 1,
      updated_at = now()
  WHERE pix_charge_id = v_charge.id;

  INSERT INTO public.payment_state_history (
    company_id, pix_charge_id, previous_status, new_status, source, provider_event_id, notes
  ) VALUES (
    v_charge.company_id, v_charge.id, v_charge.status, p_new_status, 'webhook', p_provider_event_id,
    'Confirmação validada pelo provedor'
  );

  INSERT INTO public.payment_webhook_events (
    scope, company_id, provider_code, provider_event_id, event_type, signature_valid,
    processing_status, raw_payload, processed_at
  ) VALUES (
    'tenant_payment', v_charge.company_id, p_provider_code, p_provider_event_id, 'pix.' || p_new_status, true,
    'processed', p_raw_payload, now()
  );

  RETURN jsonb_build_object('ok', true, 'txid', p_txid, 'status', p_new_status, 'company_id', v_charge.company_id);
END;
$$;
-- 10. RPC Transacional: Registro validado de Pagamentos Múltiplos (arredondamento, troco e saldo pendente)
CREATE OR REPLACE FUNCTION public.record_sale_payments_tx(
  p_company_id uuid,
  p_sale_id uuid,
  p_sale_total numeric,
  p_payments jsonb,
  p_channel text DEFAULT 'pos'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pay jsonb;
  v_amount numeric;
  v_fee numeric;
  v_method text;
  v_total_paid numeric := 0;
  v_cash_paid numeric := 0;
  v_change numeric := 0;
  v_remaining numeric := 0;
BEGIN
  IF p_payments IS NULL OR jsonb_typeof(p_payments) <> 'array' OR jsonb_array_length(p_payments) = 0 THEN
    RAISE EXCEPTION 'Informe ao menos uma forma de pagamento válida.';
  END IF;

  FOR v_pay IN SELECT * FROM jsonb_array_elements(p_payments)
  LOOP
    v_amount := ROUND(COALESCE((v_pay->>'amount')::numeric, 0), 2);
    v_fee := ROUND(COALESCE((v_pay->>'fee_amount')::numeric, 0), 2);
    v_method := COALESCE(NULLIF(v_pay->>'payment_method', ''), 'cash');

    IF v_amount <= 0 THEN
      RAISE EXCEPTION 'Valor de pagamento inválido ou negativo para %', v_method;
    END IF;

    v_total_paid := v_total_paid + v_amount;
    IF v_method = 'cash' THEN
      v_cash_paid := v_cash_paid + v_amount;
    END IF;
  END LOOP;

  IF ROUND(v_total_paid, 2) < ROUND(p_sale_total, 2) THEN
    v_remaining := ROUND(p_sale_total - v_total_paid, 2);
    RAISE EXCEPTION 'Saldo pendente de R$ %. Não é permitido finalizar venda incompleta.', v_remaining;
  END IF;

  IF v_total_paid > p_sale_total THEN
    v_change := ROUND(v_total_paid - p_sale_total, 2);
    IF v_change > v_cash_paid THEN
      RAISE EXCEPTION 'Troco (R$ %) não pode exceder o valor pago em dinheiro (R$ %).', v_change, v_cash_paid;
    END IF;
  END IF;

  FOR v_pay IN SELECT * FROM jsonb_array_elements(p_payments)
  LOOP
    v_amount := ROUND((v_pay->>'amount')::numeric, 2);
    v_fee := ROUND(COALESCE((v_pay->>'fee_amount')::numeric, 0), 2);
    v_method := COALESCE(NULLIF(v_pay->>'payment_method', ''), 'cash');

    INSERT INTO public.payment_transactions (
      company_id, sale_id, channel, payment_method, capture_mode, verified_by_provider,
      provider_code, card_brand, card_last4, installments,
      gross_amount, fee_amount, net_amount, change_given, status
    ) VALUES (
      p_company_id,
      p_sale_id,
      p_channel,
      v_method,
      COALESCE(NULLIF(v_pay->>'capture_mode', ''), 'manual'),
      COALESCE((v_pay->>'verified_by_provider')::boolean, false),
      v_pay->>'provider_code',
      v_pay->>'card_brand',
      v_pay->>'card_last4',
      GREATEST(1, COALESCE((v_pay->>'installments')::integer, 1)),
      v_amount,
      v_fee,
      GREATEST(0, v_amount - v_fee - CASE WHEN v_method = 'cash' THEN v_change ELSE 0 END),
      CASE WHEN v_method = 'cash' THEN v_change ELSE 0 END,
      COALESCE(NULLIF(v_pay->>'status', ''), 'paid')
    );
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'sale_total', ROUND(p_sale_total, 2),
    'total_paid', ROUND(v_total_paid, 2),
    'change_given', v_change
  );
END;
$$;

-- 11. RPC Transacional: Estorno Financeiro Integral ou Parcial Idempotente
CREATE OR REPLACE FUNCTION public.create_payment_refund_tx(
  p_company_id uuid,
  p_transaction_id uuid,
  p_idempotency_key text,
  p_amount numeric,
  p_reason text,
  p_authorized_by uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_tx record;
  v_existing record;
  v_refund_id uuid;
  v_available_to_refund numeric;
  v_new_refunded numeric;
  v_new_status text;
BEGIN
  SELECT * INTO v_existing
  FROM public.payment_refunds
  WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key;

  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'refund_id', v_existing.id, 'idempotent_replay', true, 'status', v_existing.status);
  END IF;

  SELECT * INTO v_tx
  FROM public.payment_transactions
  WHERE id = p_transaction_id AND company_id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Transação de pagamento não encontrada neste estabelecimento.';
  END IF;

  IF v_tx.status NOT IN ('paid', 'partially_refunded') THEN
    RAISE EXCEPTION 'Apenas transações pagas podem ser estornadas (status atual: %).', v_tx.status;
  END IF;

  v_available_to_refund := ROUND(v_tx.gross_amount - v_tx.refunded_amount, 2);
  IF ROUND(p_amount, 2) <= 0 OR ROUND(p_amount, 2) > v_available_to_refund THEN
    RAISE EXCEPTION 'Valor de estorno inválido (solicitado: %, disponível: %).', p_amount, v_available_to_refund;
  END IF;

  v_new_refunded := ROUND(v_tx.refunded_amount + p_amount, 2);
  v_new_status := CASE WHEN v_new_refunded >= v_tx.gross_amount THEN 'refunded' ELSE 'partially_refunded' END;

  INSERT INTO public.payment_refunds (
    company_id, transaction_id, idempotency_key, amount, reason, status, authorized_by, completed_at
  ) VALUES (
    p_company_id, v_tx.id, p_idempotency_key, ROUND(p_amount, 2), p_reason, 'completed', p_authorized_by, now()
  )
  RETURNING id INTO v_refund_id;

  UPDATE public.payment_transactions
  SET refunded_amount = v_new_refunded,
      status = v_new_status,
      state_version = state_version + 1,
      updated_at = now()
  WHERE id = v_tx.id;

  INSERT INTO public.payment_state_history (
    company_id, transaction_id, previous_status, new_status, source, notes
  ) VALUES (
    p_company_id, v_tx.id, v_tx.status, v_new_status, 'operator', format('Estorno de R$ %s: %s', ROUND(p_amount, 2), p_reason)
  );

  -- Lançamento financeiro compensatório de saída
  INSERT INTO public.financial_entries (
    company_id, type, description, amount, category, payment_method, status, due_date, paid_date
  ) VALUES (
    p_company_id,
    'expense',
    format('Estorno financeiro (%s) - %s', v_tx.payment_method, p_reason),
    ROUND(p_amount, 2),
    'Estornos e Reembolsos',
    v_tx.payment_method,
    'paid',
    CURRENT_DATE,
    CURRENT_DATE
  );

  RETURN jsonb_build_object(
    'ok', true,
    'refund_id', v_refund_id,
    'transaction_status', v_new_status,
    'refunded_total', v_new_refunded
  );
END;
$$;

-- 12. RPC de Conciliação Financeira por Período e Canal
CREATE OR REPLACE FUNCTION public.generate_payment_reconciliation(
  p_company_id uuid,
  p_period_start date,
  p_period_end date,
  p_channel text DEFAULT 'all'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sales numeric := 0;
  v_charges numeric := 0;
  v_confirmed numeric := 0;
  v_fees numeric := 0;
  v_refunds numeric := 0;
  v_divergences numeric := 0;
  v_rec_id uuid;
BEGIN
  SELECT COALESCE(SUM(total), 0) INTO v_sales
  FROM public.sales
  WHERE company_id = p_company_id
    AND status = 'completed'
    AND created_at::date BETWEEN p_period_start AND p_period_end;

  SELECT COALESCE(SUM(amount), 0), COALESCE(SUM(ABS(divergence_amount)), 0)
  INTO v_charges, v_divergences
  FROM public.pix_charges
  WHERE company_id = p_company_id
    AND (p_channel = 'all' OR channel = p_channel)
    AND created_at::date BETWEEN p_period_start AND p_period_end;

  SELECT COALESCE(SUM(gross_amount), 0), COALESCE(SUM(fee_amount), 0), COALESCE(SUM(refunded_amount), 0)
  INTO v_confirmed, v_fees, v_refunds
  FROM public.payment_transactions
  WHERE company_id = p_company_id
    AND status IN ('paid', 'partially_refunded', 'refunded')
    AND (p_channel = 'all' OR channel = p_channel)
    AND created_at::date BETWEEN p_period_start AND p_period_end;

  INSERT INTO public.payment_reconciliations (
    company_id, period_start, period_end, channel,
    total_sales_recorded, total_charges_generated, total_payments_confirmed,
    total_fees, total_refunds, total_divergences,
    status
  ) VALUES (
    p_company_id, p_period_start, p_period_end, p_channel,
    v_sales, v_charges, v_confirmed, v_fees, v_refunds, v_divergences,
    CASE WHEN v_divergences > 0 THEN 'divergent' ELSE 'reconciled' END
  )
  RETURNING id INTO v_rec_id;

  RETURN jsonb_build_object(
    'reconciliation_id', v_rec_id,
    'total_sales_recorded', v_sales,
    'total_charges_generated', v_charges,
    'total_payments_confirmed', v_confirmed,
    'total_fees', v_fees,
    'total_refunds', v_refunds,
    'total_divergences', v_divergences
  );
END;
$$;

REVOKE ALL ON FUNCTION public.process_verified_pix_webhook_tx(text, text, text, numeric, text, text, text, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_sale_payments_tx(uuid, uuid, numeric, jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_payment_refund_tx(uuid, uuid, text, numeric, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.generate_payment_reconciliation(uuid, date, date, text) FROM PUBLIC, anon;
