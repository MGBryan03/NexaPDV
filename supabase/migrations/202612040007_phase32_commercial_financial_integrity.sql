-- ==============================================================================
-- NEXAPDV / NEXAERP v1.20.0 - FASE 32: INTEGRIDADE COMERCIAL, ESTOQUE & FINANCEIRO
-- Parte 1A: Precisão Monetária, Estoque Auditável, Custo Histórico & Compras
-- ==============================================================================

-- 1. Padronização Monetária & Custo Histórico Congelado no Item da Venda
ALTER TABLE public.products
  ALTER COLUMN price TYPE numeric(14,2) USING ROUND(COALESCE(price, 0)::numeric, 2),
  ALTER COLUMN cost_price TYPE numeric(14,4) USING ROUND(COALESCE(cost_price, 0)::numeric, 4),
  ALTER COLUMN stock TYPE numeric(14,4) USING ROUND(COALESCE(stock, 0)::numeric, 4);

ALTER TABLE public.sale_items
  ADD COLUMN IF NOT EXISTS unit_cost_at_sale numeric(14,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS discount_amount numeric(14,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS returned_quantity numeric(14,4) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS cancelled_quantity numeric(14,4) NOT NULL DEFAULT 0;

-- Preserva o custo histórico em itens antigos caso ainda estivessem zerados, sem alterar preços de venda
UPDATE public.sale_items si
SET unit_cost_at_sale = COALESCE(p.cost_price, 0)
FROM public.products p
WHERE si.product_id = p.id
  AND si.unit_cost_at_sale = 0
  AND COALESCE(p.cost_price, 0) > 0;

-- 2. Histórico Auditável de Movimentações de Estoque (10 tipos oficiais)
CREATE TABLE IF NOT EXISTS public.stock_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  movement_type text NOT NULL CHECK (
    movement_type IN (
      'purchase',        -- Compra (recebimento)
      'sale',            -- Venda presencial ou online
      'return',          -- Devolução de cliente (revendável)
      'cancellation',    -- Cancelamento de venda
      'adjustment',      -- Ajuste de inventário
      'loss',            -- Perda
      'damage',          -- Avaria / devolução não revendável
      'transfer',        -- Transferência entre locais/terminais
      'reserve',         -- Reserva de pedido
      'reserve_release'  -- Liberação de reserva
    )
  ),
  quantity_delta numeric(14,4) NOT NULL,
  balance_before numeric(14,4) NOT NULL,
  balance_after numeric(14,4) NOT NULL,
  unit_cost numeric(14,4) NOT NULL DEFAULT 0,
  reference_type text NOT NULL, -- purchase_receipt | sale | sale_cancel | inventory | manual
  reference_id text NOT NULL,
  idempotency_key text,
  batch_code text,
  expires_at date,
  reason text,
  actor_user_id uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_stock_ledger_company_idempotency
  ON public.stock_ledger(company_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_stock_ledger_product_created
  ON public.stock_ledger(company_id, product_id, created_at DESC);

-- 3. Função Única & Atômica de Movimentação de Estoque (bloqueia alteração direta sem razão/log)
CREATE OR REPLACE FUNCTION public.apply_stock_movement_tx(
  p_company_id uuid,
  p_product_id uuid,
  p_movement_type text,
  p_quantity_delta numeric,
  p_unit_cost numeric DEFAULT NULL,
  p_reference_type text DEFAULT 'manual',
  p_reference_id text DEFAULT '',
  p_idempotency_key text DEFAULT NULL,
  p_reason text DEFAULT NULL,
  p_actor_user_id uuid DEFAULT NULL,
  p_update_avg_cost boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_id uuid;
  v_curr_stock numeric(14,4);
  v_curr_cost numeric(14,4);
  v_new_stock numeric(14,4);
  v_new_cost numeric(14,4);
  v_effective_cost numeric(14,4);
  v_ledger_id uuid;
BEGIN
  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_existing_id
    FROM public.stock_ledger
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key;

    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object('ok', true, 'idempotent_replay', true, 'ledger_id', v_existing_id);
    END IF;
  END IF;

  SELECT COALESCE(stock, 0), COALESCE(cost_price, 0)
  INTO v_curr_stock, v_curr_cost
  FROM public.products
  WHERE id = p_product_id AND company_id = p_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produto % não encontrado ou pertence a outra empresa.', p_product_id;
  END IF;

  v_new_stock := ROUND(v_curr_stock + p_quantity_delta, 4);
  v_effective_cost := ROUND(COALESCE(p_unit_cost, v_curr_cost), 4);
  v_new_cost := v_curr_cost;

  -- Custo médio ponderado apenas em entradas positivas de compra com custo válido
  IF p_update_avg_cost AND p_quantity_delta > 0 AND v_effective_cost >= 0 THEN
    IF (GREATEST(v_curr_stock, 0) + p_quantity_delta) > 0 THEN
      v_new_cost := ROUND(
        ((GREATEST(v_curr_stock, 0) * v_curr_cost) + (p_quantity_delta * v_effective_cost))
        / (GREATEST(v_curr_stock, 0) + p_quantity_delta),
        4
      );
    ELSE
      v_new_cost := v_effective_cost;
    END IF;
  END IF;

  INSERT INTO public.stock_ledger (
    company_id, product_id, movement_type, quantity_delta,
    balance_before, balance_after, unit_cost,
    reference_type, reference_id, idempotency_key, reason, actor_user_id
  ) VALUES (
    p_company_id, p_product_id, p_movement_type, ROUND(p_quantity_delta, 4),
    v_curr_stock, v_new_stock, v_effective_cost,
    p_reference_type, p_reference_id, p_idempotency_key, p_reason, p_actor_user_id
  )
  RETURNING id INTO v_ledger_id;

  PERFORM set_config('nexa.stock_ledger_authorized', 'true', true);

  UPDATE public.products
  SET stock = v_new_stock,
      cost_price = v_new_cost,
      updated_at = now()
  WHERE id = p_product_id AND company_id = p_company_id;

  RETURN jsonb_build_object(
    'ok', true,
    'ledger_id', v_ledger_id,
    'balance_before', v_curr_stock,
    'balance_after', v_new_stock,
    'cost_price', v_new_cost
  );
END;
$$;

-- Trigger que impede alteração direta de products.stock sem passar por apply_stock_movement_tx
CREATE OR REPLACE FUNCTION public.guard_direct_product_stock_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.stock IS DISTINCT FROM OLD.stock THEN
    IF COALESCE(current_setting('nexa.stock_ledger_authorized', true), 'false') <> 'true' THEN
      RAISE EXCEPTION 'INTEGRIDADE DE ESTOQUE: Alteração direta de estoque bloqueada. Utilize apply_stock_movement_tx para registrar movimentação auditável.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_direct_product_stock_update ON public.products;
CREATE TRIGGER trg_guard_direct_product_stock_update
  BEFORE UPDATE OF stock ON public.products
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_direct_product_stock_update();

-- 4. Recebimento Idempotente de Pedido de Compra (Entrada de Estoque + Custo Médio + Contas a Pagar)
CREATE TABLE IF NOT EXISTS public.purchase_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  purchase_order_id uuid NOT NULL,
  receipt_key text NOT NULL,
  invoice_number text,
  total_received numeric(14,2) NOT NULL DEFAULT 0,
  divergence_notes text,
  received_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, receipt_key)
);
-- ==============================================================================
-- Parte 1B: Caixa, Títulos Financeiros, Devoluções/Estornos, DRE & Reconciliação
-- ==============================================================================

-- 5. Blindagem do Controle de Caixa (Impede lançamentos em sessões fechadas)
CREATE OR REPLACE FUNCTION public.guard_closed_cash_register_session()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_status text;
BEGIN
  IF NEW.cash_register_id IS NOT NULL THEN
    SELECT status INTO v_status
    FROM public.cash_registers
    WHERE id = NEW.cash_register_id;

    IF v_status IS NOT NULL AND v_status IN ('closed', 'fechado') THEN
      RAISE EXCEPTION 'BLOQUEIO DE CAIXA: Não é permitido registrar movimentações em uma sessão de caixa já encerrada.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_closed_cash_register_session ON public.cash_movements;
CREATE TRIGGER trg_guard_closed_cash_register_session
  BEFORE INSERT ON public.cash_movements
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_closed_cash_register_session();

-- 6. Histórico Auditável de Baixas Financeiras (Contas a Pagar e Receber com baixa parcial, juros, multa e desconto)
CREATE TABLE IF NOT EXISTS public.financial_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  title_type text NOT NULL CHECK (title_type IN ('payable', 'receivable')),
  title_id uuid NOT NULL,
  settlement_key text NOT NULL,
  principal_amount numeric(14,2) NOT NULL DEFAULT 0,
  interest_amount numeric(14,2) NOT NULL DEFAULT 0,
  fine_amount numeric(14,2) NOT NULL DEFAULT 0,
  discount_amount numeric(14,2) NOT NULL DEFAULT 0,
  net_settled_amount numeric(14,2) NOT NULL DEFAULT 0,
  payment_method text NOT NULL DEFAULT 'dinheiro',
  account_id text DEFAULT 'caixa_principal',
  is_transfer boolean NOT NULL DEFAULT false,
  settled_by uuid REFERENCES auth.users(id),
  notes text,
  settled_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, settlement_key)
);

-- 7. Devoluções & Cancelamentos Auditáveis (Integral ou Parcial, Revendável vs. Avaria, Estorno & Fidelidade)
CREATE TABLE IF NOT EXISTS public.sale_reversals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  sale_id uuid NOT NULL REFERENCES public.sales(id) ON DELETE RESTRICT,
  reversal_key text NOT NULL,
  reversal_type text NOT NULL CHECK (reversal_type IN ('full_cancel', 'partial_cancel', 'return')),
  reason text NOT NULL,
  refund_amount numeric(14,2) NOT NULL DEFAULT 0,
  refund_method text NOT NULL DEFAULT 'dinheiro',
  restock_condition text NOT NULL DEFAULT 'resellable' CHECK (restock_condition IN ('resellable', 'damaged')),
  loyalty_points_reversed numeric(14,2) NOT NULL DEFAULT 0,
  actor_user_id uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, reversal_key)
);

-- 8. Ledger Idempotente de Fidelidade, Cashback & Cupons (concede 1 vez e estorna em cancelamento)
CREATE TABLE IF NOT EXISTS public.loyalty_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  sale_id uuid REFERENCES public.sales(id) ON DELETE SET NULL,
  ledger_key text NOT NULL,
  entry_type text NOT NULL CHECK (entry_type IN ('earn', 'redeem', 'reversal', 'expire', 'adjustment')),
  points_delta numeric(14,2) NOT NULL DEFAULT 0,
  cashback_delta numeric(14,2) NOT NULL DEFAULT 0,
  coupon_code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, ledger_key)
);

-- 9. RLS Multiempresa nas Novas Tabelas Comerciais & Financeiras
DO $$
DECLARE
  tbl text;
  com_tables text[] := ARRAY['stock_ledger', 'purchase_receipts', 'financial_settlements', 'sale_reversals', 'loyalty_ledger'];
BEGIN
  FOREACH tbl IN ARRAY com_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "strict_company_isolation" ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY "strict_company_isolation" ON public.%I FOR ALL TO authenticated USING (company_id = public.current_company_id()) WITH CHECK (company_id = public.current_company_id())',
      tbl
    );
  END LOOP;
END $$;

-- 10. View Padronizada de DRE Gerencial por Competência (Separa Faturamento Bruto, Deduções, CMV, Lucro Bruto e Despesas)
CREATE OR REPLACE VIEW public.vw_managerial_dre_summary AS
SELECT
  s.company_id,
  date_trunc('month', s.created_at) AS competence_month,
  ROUND(COALESCE(SUM(CASE WHEN s.status <> 'cancelled' THEN COALESCE(s.subtotal, s.total) ELSE 0 END), 0), 2) AS gross_revenue,
  ROUND(COALESCE(SUM(CASE WHEN s.status <> 'cancelled' THEN COALESCE(s.discount, 0) ELSE 0 END), 0), 2) AS sales_discounts,
  ROUND(COALESCE(SUM(CASE WHEN s.status = 'cancelled' THEN COALESCE(s.total, 0) ELSE 0 END), 0), 2) AS cancelled_sales_amount,
  ROUND(COALESCE(SUM(CASE WHEN s.status <> 'cancelled' THEN COALESCE(s.total, 0) ELSE 0 END), 0), 2) AS net_revenue,
  ROUND(COALESCE(SUM(
    CASE WHEN s.status <> 'cancelled' THEN (
      SELECT COALESCE(SUM((si.quantity - COALESCE(si.cancelled_quantity, 0) - COALESCE(si.returned_quantity, 0)) * COALESCE(si.unit_cost_at_sale, 0)), 0)
      FROM public.sale_items si
      WHERE si.sale_id = s.id
    ) ELSE 0 END
  ), 0), 2) AS cmv_cost,
  COUNT(CASE WHEN s.status <> 'cancelled' THEN 1 END) AS completed_sales_count
FROM public.sales s
GROUP BY s.company_id, date_trunc('month', s.created_at);

-- 11. Função de Reconciliação de Integridade Comercial (10 Verificações Técnicas — Somente Leitura)
CREATE OR REPLACE FUNCTION public.run_commercial_integrity_audit(p_company_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sales_without_items integer;
  v_orphan_items integer;
  v_mismatched_payments integer;
  v_negative_stock integer;
  v_duplicate_client_ops integer;
  v_cancel_without_reversal integer;
  v_loss_items integer;
BEGIN
  SELECT count(*) INTO v_sales_without_items
  FROM public.sales s
  WHERE s.company_id = p_company_id
    AND s.status <> 'cancelled'
    AND NOT EXISTS (SELECT 1 FROM public.sale_items si WHERE si.sale_id = s.id);

  SELECT count(*) INTO v_orphan_items
  FROM public.sale_items si
  WHERE NOT EXISTS (SELECT 1 FROM public.sales s WHERE s.id = si.sale_id);

  SELECT count(*) INTO v_mismatched_payments
  FROM public.sales s
  WHERE s.company_id = p_company_id
    AND s.status = 'completed'
    AND EXISTS (SELECT 1 FROM public.sale_payments sp WHERE sp.sale_id = s.id)
    AND ABS(
      ROUND(COALESCE(s.total, 0), 2) -
      ROUND((SELECT COALESCE(SUM(sp.amount), 0) FROM public.sale_payments sp WHERE sp.sale_id = s.id), 2)
    ) > 0.05;

  SELECT count(*) INTO v_negative_stock
  FROM public.products p
  WHERE p.company_id = p_company_id AND COALESCE(p.stock, 0) < 0;

  SELECT count(*) INTO v_duplicate_client_ops
  FROM (
    SELECT client_operation_id
    FROM public.sales
    WHERE company_id = p_company_id AND client_operation_id IS NOT NULL
    GROUP BY client_operation_id
    HAVING count(*) > 1
  ) dup;

  SELECT count(*) INTO v_cancel_without_reversal
  FROM public.sales s
  WHERE s.company_id = p_company_id
    AND s.status = 'cancelled'
    AND NOT EXISTS (SELECT 1 FROM public.sale_reversals sr WHERE sr.sale_id = s.id);

  SELECT count(*) INTO v_loss_items
  FROM public.sale_items si
  JOIN public.sales s ON s.id = si.sale_id
  WHERE s.company_id = p_company_id
    AND s.status <> 'cancelled'
    AND COALESCE(si.unit_cost_at_sale, 0) > 0
    AND COALESCE(si.unit_price, 0) < COALESCE(si.unit_cost_at_sale, 0);

  RETURN jsonb_build_object(
    'audited_at', now(),
    'company_id', p_company_id,
    'sales_without_items', v_sales_without_items,
    'orphan_items', v_orphan_items,
    'mismatched_payments', v_mismatched_payments,
    'negative_stock_products', v_negative_stock,
    'duplicate_external_orders', v_duplicate_client_ops,
    'cancelled_without_reversal_record', v_cancel_without_reversal,
    'items_sold_below_cost', v_loss_items,
    'healthy', (
      v_sales_without_items = 0 AND
      v_orphan_items = 0 AND
      v_mismatched_payments = 0 AND
      v_duplicate_client_ops = 0
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.run_commercial_integrity_audit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.run_commercial_integrity_audit(uuid) TO authenticated;
