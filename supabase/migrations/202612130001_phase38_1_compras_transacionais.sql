-- ============================================================================
-- FASE 38.1 — COMPRAS TRANSACIONAIS (38.7) + CUSTO MÉDIO (38.8)
-- ----------------------------------------------------------------------------
-- Problema corrigido: o recebimento de compra alterava products.stock/cost
-- direto via PostgREST, o guard_direct_product_stock_update (fases 32/37.5)
-- bloqueava a alteração e o erro era ignorado pelo frontend — o pedido era
-- marcado como recebido e a conta a pagar era criada sem entrada de estoque
-- nem atualização do custo médio. Idem na devolução ao fornecedor.
--
-- Desenho:
-- * Ciclo real do pedido: draft (intenção, sem estoque) -> ordered
--   (aprovado) -> partially_received/received (entrada só no recebimento
--   efetivo, parcial só pela quantidade recebida) -> returned/cancelled
--   (cancelamento só do que ainda é reversível).
-- * Toda movimentação de estoque passa pelo núcleo apply_stock_movement_tx
--   (stock_ledger + guard preservados; nenhuma proteção da fase 37 é
--   enfraquecida). O custo médio ponderado é recalculado no núcleo.
-- * purchase_receipts é o registro idempotente do recebimento
--   (UNIQUE company_id+receipt_key): reenvio com a mesma chave retorna o
--   resultado anterior sem duplicar estoque, custo ou conta a pagar.
-- * A conta a pagar nasce do valor EFETIVAMENTE recebido, vinculada ao
--   recebimento (supplier_payables.purchase_receipt_id), sem opção de omitir.
-- * Recebimento acima do autorizado exige justificativa registrada
--   (purchase_receipts.divergence_notes).
-- * Devolução ao fornecedor baixa o estoque pelo núcleo (movement_type
--   'purchase_return'), recalcula o custo médio removendo quantidade x custo
--   da compra original e aplica o crédito às contas a pagar abertas do
--   pedido; o excedente fica registrado como crédito do fornecedor em
--   purchase_returns.unapplied_credit_amount (integração com o financeiro
--   completo é a unidade 38.16).
-- * Empresa é derivada de current_company_id() (nunca do cliente) e a
--   permissão é validada no banco em cada RPC.
-- ============================================================================

-- 1. Colunas do ciclo de vida do pedido de compra -----------------------------
ALTER TABLE public.purchase_orders
  ADD COLUMN IF NOT EXISTS approved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancelled_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamptz,
  ADD COLUMN IF NOT EXISTS cancellation_reason text,
  ADD COLUMN IF NOT EXISTS received_amount numeric(14,2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN public.purchase_orders.received_amount IS
  'Valor acumulado efetivamente recebido (soma dos purchase_receipts). total_amount é o valor pedido/autorizado.';

-- Backfill conservador: pedidos já recebidos pelo fluxo antigo têm
-- received_amount = total_amount apenas como registro histórico aproximado;
-- recebimentos novos acumulam a partir daqui.
UPDATE public.purchase_orders
SET received_amount = total_amount
WHERE status = 'received' AND received_amount = 0 AND total_amount > 0;

-- 2. purchase_receipts: vínculo e dados do documento de entrada --------------
ALTER TABLE public.purchase_receipts
  ADD COLUMN IF NOT EXISTS invoice_key text,
  ADD COLUMN IF NOT EXISTS due_date date;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'purchase_receipts_purchase_order_id_fkey'
  ) THEN
    -- NOT VALID: não bloqueia a migration por eventual registro órfão antigo,
    -- mas passa a valer para toda linha nova/alterada.
    ALTER TABLE public.purchase_receipts
      ADD CONSTRAINT purchase_receipts_purchase_order_id_fkey
      FOREIGN KEY (purchase_order_id) REFERENCES public.purchase_orders(id)
      ON DELETE RESTRICT NOT VALID;
  END IF;
END $$;

-- 3. Conta a pagar vinculada ao recebimento que a originou -------------------
ALTER TABLE public.supplier_payables
  ADD COLUMN IF NOT EXISTS purchase_receipt_id uuid
    REFERENCES public.purchase_receipts(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_supplier_payables_purchase_receipt
  ON public.supplier_payables(purchase_receipt_id)
  WHERE purchase_receipt_id IS NOT NULL;

-- 4. Registro idempotente das devoluções ao fornecedor -----------------------
CREATE TABLE IF NOT EXISTS public.purchase_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  purchase_order_id uuid NOT NULL REFERENCES public.purchase_orders(id) ON DELETE RESTRICT,
  purchase_order_item_id uuid NOT NULL REFERENCES public.purchase_order_items(id) ON DELETE RESTRICT,
  return_key text NOT NULL,
  quantity numeric(14,4) NOT NULL CHECK (quantity > 0),
  unit_cost numeric(14,4) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  credit_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (credit_amount >= 0),
  applied_credit_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (applied_credit_amount >= 0),
  unapplied_credit_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (unapplied_credit_amount >= 0),
  reason text NOT NULL,
  returned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, return_key)
);

COMMENT ON TABLE public.purchase_returns IS
  'Devoluções ao fornecedor (38.7): registro idempotente por return_key; unapplied_credit_amount é crédito do fornecedor quando não há conta a pagar aberta para absorver.';

ALTER TABLE public.purchase_returns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "purchase_returns_select" ON public.purchase_returns;
CREATE POLICY "purchase_returns_select" ON public.purchase_returns
  FOR SELECT TO authenticated
  USING (
    company_id = public.current_company_id()
    AND (
      public.has_company_permission('can_move_stock')
      OR public.has_company_permission('can_view_costs')
      OR public.has_company_permission('can_manage_products')
    )
  );
-- Escrita somente pelas RPCs SECURITY DEFINER desta migration (sem policy de
-- INSERT/UPDATE/DELETE para authenticated).

-- 5. CHECKs de status e quantidades (NOT VALID p/ não travar dados antigos) --
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_status_chk') THEN
    ALTER TABLE public.purchase_orders
      ADD CONSTRAINT purchase_orders_status_chk
      CHECK (status IN ('draft', 'ordered', 'partially_received', 'received', 'returned', 'cancelled'))
      NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_orders_received_amount_chk') THEN
    ALTER TABLE public.purchase_orders
      ADD CONSTRAINT purchase_orders_received_amount_chk
      CHECK (received_amount >= 0 AND total_amount >= 0)
      NOT VALID;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'purchase_order_items_quantities_chk') THEN
    ALTER TABLE public.purchase_order_items
      ADD CONSTRAINT purchase_order_items_quantities_chk
      CHECK (
        quantity > 0
        AND received_quantity >= 0
        AND returned_quantity >= 0
        AND returned_quantity <= received_quantity
        AND unit_cost >= 0
      )
      NOT VALID;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_purchase_orders_company_status
  ON public.purchase_orders(company_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_purchase_order_items_order
  ON public.purchase_order_items(purchase_order_id);
CREATE INDEX IF NOT EXISTS idx_purchase_receipts_order
  ON public.purchase_receipts(purchase_order_id, created_at);
CREATE INDEX IF NOT EXISTS idx_supplier_payables_order_open
  ON public.supplier_payables(purchase_order_id, paid, due_date);
CREATE INDEX IF NOT EXISTS idx_purchase_returns_order
  ON public.purchase_returns(purchase_order_id, created_at);

-- 6. stock_ledger: novo tipo oficial 'purchase_return' -----------------------
DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.stock_ledger'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%movement_type%IN%'
  LOOP
    EXECUTE format('ALTER TABLE public.stock_ledger DROP CONSTRAINT %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.stock_ledger
  ADD CONSTRAINT stock_ledger_movement_type_chk CHECK (
    movement_type IN (
      'purchase',        -- Compra (recebimento)
      'purchase_return', -- Devolução ao fornecedor (38.7)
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
  );

-- 7. Núcleo de estoque: custo médio também na SAÍDA valorada (38.8) ----------
-- Reproduz a definição vigente (37.6, com todo o hardening) e adiciona apenas
-- o ramo de delta negativo com p_update_avg_cost: sair mercadoria comprada a
-- um custo conhecido remove (quantidade x custo) do valor em estoque e o
-- custo médio do saldo restante é recalculado. Política documentada:
-- * saldo anterior negativo tem peso 0 (como já era na entrada);
-- * se o saldo zera/fica negativo, mantém o custo médio vigente;
-- * o valor restante nunca fica negativo (piso 0 no custo médio).
CREATE OR REPLACE FUNCTION public.apply_stock_movement_tx(
  p_company_id uuid,
  p_product_id uuid,
  p_movement_type text,
  p_quantity_delta numeric,
  p_unit_cost numeric DEFAULT NULL::numeric,
  p_reference_type text DEFAULT 'manual'::text,
  p_reference_id text DEFAULT ''::text,
  p_idempotency_key text DEFAULT NULL::text,
  p_reason text DEFAULT NULL::text,
  p_actor_user_id uuid DEFAULT NULL::uuid,
  p_update_avg_cost boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_existing_id uuid;
  v_curr_stock numeric(14,4);
  v_curr_cost numeric(14,4);
  v_new_stock numeric(14,4);
  v_new_cost numeric(14,4);
  v_effective_cost numeric(14,4);
  v_ledger_id uuid;
BEGIN
  -- Validar identidade, empresa e permissão quando invocado fora de service_role / trusted_rpc
  IF COALESCE(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     AND COALESCE(current_setting('nexa.trusted_rpc', true), 'false') <> 'true'
     AND (auth.uid() IS NOT NULL OR session_user NOT IN ('postgres', 'supabase_admin')) THEN
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.6): Autenticação obrigatória para movimentação de estoque.';
    END IF;
    IF p_company_id IS NULL OR p_company_id IS DISTINCT FROM public.current_company_id() THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.6): Empresa não autorizada para movimentação de estoque.';
    END IF;
    IF NOT public.has_company_permission('adjust_stock') THEN
      RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (37.6): Permissão adjust_stock exigida.';
    END IF;
    p_actor_user_id := auth.uid();
  END IF;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_existing_id
    FROM public.stock_ledger
    WHERE company_id = p_company_id AND idempotency_key = p_idempotency_key;

    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object('ok', true, 'idempotent_replay', true, 'ledger_id', v_existing_id);
    END IF;
  END IF;

  SELECT COALESCE(stock, 0), COALESCE(cost, 0)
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

  IF p_update_avg_cost AND p_quantity_delta > 0 AND v_effective_cost >= 0 THEN
    -- Entrada valorada (ex.: recebimento de compra): média ponderada pelo
    -- saldo anterior + nova quantidade/custo (38.8).
    IF (GREATEST(v_curr_stock, 0) + p_quantity_delta) > 0 THEN
      v_new_cost := ROUND(
        ((GREATEST(v_curr_stock, 0) * v_curr_cost) + (p_quantity_delta * v_effective_cost))
        / (GREATEST(v_curr_stock, 0) + p_quantity_delta),
        4
      );
    ELSE
      v_new_cost := v_effective_cost;
    END IF;
  ELSIF p_update_avg_cost AND p_quantity_delta < 0 AND v_effective_cost >= 0 THEN
    -- Saída valorada (ex.: devolução ao fornecedor pelo custo da compra
    -- original): remove o valor da mercadoria que saiu e recalcula a média
    -- do saldo restante. Sem saldo restante, mantém o custo vigente.
    IF v_new_stock > 0 AND v_curr_stock > 0 THEN
      v_new_cost := ROUND(
        GREATEST(
          (GREATEST(v_curr_stock, 0) * v_curr_cost) + (p_quantity_delta * v_effective_cost),
          0
        ) / v_new_stock,
        4
      );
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
      cost = v_new_cost,
      updated_at = now()
  WHERE id = p_product_id AND company_id = p_company_id;

  RETURN jsonb_build_object(
    'ok', true,
    'ledger_id', v_ledger_id,
    'balance_before', v_curr_stock,
    'balance_after', v_new_stock,
    'cost', v_new_cost
  );
END;
$function$;

-- 8. Validação comum das RPCs de compras --------------------------------------
-- Empresa derivada da sessão (nunca do cliente); permissão validada no banco.
CREATE OR REPLACE FUNCTION public.purchasing_actor_company_id(p_permissions text[])
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_company_id uuid;
  v_perm text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (38.7): Autenticação obrigatória para compras.';
  END IF;

  v_company_id := public.current_company_id();
  IF v_company_id IS NULL THEN
    RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (38.7): Empresa não identificada para o usuário.';
  END IF;

  FOREACH v_perm IN ARRAY p_permissions LOOP
    IF public.has_company_permission(v_perm) THEN
      RETURN v_company_id;
    END IF;
  END LOOP;

  RAISE EXCEPTION 'BLOQUEIO DE SEGURANÇA (38.7): Permissão insuficiente para esta operação de compras.';
END;
$function$;

-- 9. Criar pedido = intenção (draft), sem movimentar estoque -----------------
CREATE OR REPLACE FUNCTION public.create_purchase_order_tx(
  p_supplier_name text,
  p_items jsonb,
  p_supplier_id uuid DEFAULT NULL,
  p_invoice_number text DEFAULT NULL,
  p_invoice_key text DEFAULT NULL,
  p_due_date date DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_company_id uuid;
  v_order public.purchase_orders%ROWTYPE;
  v_item jsonb;
  v_product public.products%ROWTYPE;
  v_quantity numeric(14,4);
  v_unit_cost numeric(14,4);
  v_total numeric(14,2) := 0;
BEGIN
  v_company_id := public.purchasing_actor_company_id(
    ARRAY['can_manage_suppliers', 'can_manage_products', 'can_move_stock']
  );
  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  IF NULLIF(trim(coalesce(p_supplier_name, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Informe o fornecedor do pedido de compra.';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Adicione pelo menos 1 produto ao pedido.';
  END IF;
  IF p_supplier_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.suppliers
    WHERE id = p_supplier_id AND company_id = v_company_id
  ) THEN
    RAISE EXCEPTION 'Fornecedor não encontrado ou pertence a outra empresa.';
  END IF;

  -- Valida todos os itens antes de gravar qualquer linha.
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    v_quantity := ROUND(coalesce((v_item ->> 'quantity')::numeric, 0), 4);
    v_unit_cost := ROUND(coalesce((v_item ->> 'unit_cost')::numeric, -1), 4);
    IF v_quantity <= 0 THEN
      RAISE EXCEPTION 'Quantidade do item deve ser maior que zero.';
    END IF;
    IF v_unit_cost < 0 THEN
      RAISE EXCEPTION 'Custo unitário do item não pode ser negativo.';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.products
      WHERE id = (v_item ->> 'product_id')::uuid AND company_id = v_company_id
    ) THEN
      RAISE EXCEPTION 'Produto do item não encontrado ou pertence a outra empresa.';
    END IF;
    v_total := v_total + ROUND(v_quantity * v_unit_cost, 2);
  END LOOP;

  INSERT INTO public.purchase_orders (
    company_id, supplier_id, supplier_name, status,
    invoice_number, invoice_key, total_amount, due_date, notes
  ) VALUES (
    v_company_id, p_supplier_id, trim(p_supplier_name), 'draft',
    NULLIF(trim(coalesce(p_invoice_number, '')), ''),
    NULLIF(trim(coalesce(p_invoice_key, '')), ''),
    v_total, p_due_date,
    NULLIF(trim(coalesce(p_notes, '')), '')
  )
  RETURNING * INTO v_order;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item ->> 'product_id')::uuid AND company_id = v_company_id;

    INSERT INTO public.purchase_order_items (
      company_id, purchase_order_id, product_id, product_name, quantity, unit_cost
    ) VALUES (
      v_company_id, v_order.id, v_product.id, v_product.name,
      ROUND((v_item ->> 'quantity')::numeric, 4),
      ROUND((v_item ->> 'unit_cost')::numeric, 4)
    );
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'status', v_order.status,
    'total_amount', v_order.total_amount
  );
END;
$function$;

-- 10. Aprovar pedido (autorizar aquisição): draft -> ordered -----------------
CREATE OR REPLACE FUNCTION public.approve_purchase_order_tx(p_purchase_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_company_id uuid;
  v_order public.purchase_orders%ROWTYPE;
BEGIN
  v_company_id := public.purchasing_actor_company_id(
    ARRAY['can_manage_suppliers', 'can_manage_products']
  );
  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  SELECT * INTO v_order
  FROM public.purchase_orders
  WHERE id = p_purchase_order_id AND company_id = v_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido de compra não encontrado ou pertence a outra empresa.';
  END IF;

  IF v_order.status IN ('ordered', 'partially_received', 'received') THEN
    RETURN jsonb_build_object(
      'ok', true, 'idempotent_replay', true,
      'order_id', v_order.id, 'status', v_order.status
    );
  END IF;
  IF v_order.status <> 'draft' THEN
    RAISE EXCEPTION 'Pedido em status % não pode ser aprovado.', v_order.status;
  END IF;

  UPDATE public.purchase_orders
  SET status = 'ordered', approved_by = auth.uid(), approved_at = now()
  WHERE id = v_order.id;

  RETURN jsonb_build_object('ok', true, 'order_id', v_order.id, 'status', 'ordered');
END;
$function$;

-- 11. Cancelar pedido (só o reversível) ---------------------------------------
-- Sem recebimento: cancela o pedido inteiro. Parcialmente recebido: cancela
-- apenas o saldo não recebido (estoque/contas do que entrou permanecem e a
-- devolução continua possível). Totalmente recebido: não cancela — devolve.
CREATE OR REPLACE FUNCTION public.cancel_purchase_order_tx(
  p_purchase_order_id uuid,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_company_id uuid;
  v_order public.purchase_orders%ROWTYPE;
BEGIN
  v_company_id := public.purchasing_actor_company_id(
    ARRAY['can_manage_suppliers', 'can_manage_products']
  );
  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  IF NULLIF(trim(coalesce(p_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Informe o motivo do cancelamento do pedido.';
  END IF;

  SELECT * INTO v_order
  FROM public.purchase_orders
  WHERE id = p_purchase_order_id AND company_id = v_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido de compra não encontrado ou pertence a outra empresa.';
  END IF;

  IF v_order.status = 'cancelled' THEN
    RETURN jsonb_build_object(
      'ok', true, 'idempotent_replay', true,
      'order_id', v_order.id, 'status', v_order.status
    );
  END IF;
  IF v_order.status IN ('received', 'returned') THEN
    RAISE EXCEPTION
      'Pedido já recebido não pode ser cancelado; registre a devolução ao fornecedor.';
  END IF;

  UPDATE public.purchase_orders
  SET status = 'cancelled',
      cancelled_by = auth.uid(),
      cancelled_at = now(),
      cancellation_reason = trim(p_reason)
  WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'ok', true,
    'order_id', v_order.id,
    'status', 'cancelled',
    'received_amount', v_order.received_amount
  );
END;
$function$;

-- 12. Receber mercadoria (transacional, parcial e idempotente) ----------------
CREATE OR REPLACE FUNCTION public.receive_purchase_order_tx(
  p_purchase_order_id uuid,
  p_receipt_key text,
  p_items jsonb,
  p_invoice_number text DEFAULT NULL,
  p_invoice_key text DEFAULT NULL,
  p_due_date date DEFAULT NULL,
  p_divergence_justification text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_company_id uuid;
  v_order public.purchase_orders%ROWTYPE;
  v_receipt public.purchase_receipts%ROWTYPE;
  v_line record;
  v_item public.purchase_order_items%ROWTYPE;
  v_total_received numeric(14,2) := 0;
  v_payable_id uuid;
  v_new_status text;
  v_due_date date;
  v_invoice_number text;
BEGIN
  v_company_id := public.purchasing_actor_company_id(
    ARRAY['can_move_stock', 'can_manage_suppliers', 'can_manage_products']
  );

  IF NULLIF(trim(coalesce(p_receipt_key, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Chave de idempotência do recebimento é obrigatória.';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Informe ao menos um item recebido.';
  END IF;

  -- Trava o pedido: serializa recebimentos/devoluções/cancelamento do mesmo
  -- pedido e torna a checagem de idempotência segura sob concorrência.
  SELECT * INTO v_order
  FROM public.purchase_orders
  WHERE id = p_purchase_order_id AND company_id = v_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido de compra não encontrado ou pertence a outra empresa.';
  END IF;

  -- Reenvio com a mesma chave: retorna o resultado anterior, sem duplicar.
  SELECT * INTO v_receipt
  FROM public.purchase_receipts
  WHERE company_id = v_company_id AND receipt_key = trim(p_receipt_key);

  IF FOUND THEN
    IF v_receipt.purchase_order_id IS DISTINCT FROM v_order.id THEN
      RAISE EXCEPTION 'Chave de idempotência já utilizada em outro pedido de compra.';
    END IF;
    SELECT id INTO v_payable_id
    FROM public.supplier_payables
    WHERE purchase_receipt_id = v_receipt.id;
    RETURN jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'receipt_id', v_receipt.id,
      'order_id', v_order.id,
      'status', v_order.status,
      'total_received', v_receipt.total_received,
      'payable_id', v_payable_id
    );
  END IF;

  IF v_order.status = 'draft' THEN
    RAISE EXCEPTION 'Pedido ainda não aprovado: aprove o pedido antes de receber.';
  END IF;
  IF v_order.status = 'received' THEN
    RAISE EXCEPTION 'Este pedido já foi recebido integralmente.';
  END IF;
  IF v_order.status NOT IN ('ordered', 'partially_received') THEN
    RAISE EXCEPTION 'Pedido em status % não pode ser recebido.', v_order.status;
  END IF;

  -- Valida todas as linhas (agregando itens repetidos) antes de movimentar.
  FOR v_line IN
    SELECT (elem ->> 'purchase_order_item_id')::uuid AS item_id,
           SUM(ROUND(coalesce((elem ->> 'quantity')::numeric, 0), 4)) AS quantity
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY 1
    ORDER BY 1
  LOOP
    IF v_line.quantity <= 0 THEN
      RAISE EXCEPTION 'Quantidade recebida deve ser maior que zero.';
    END IF;

    SELECT * INTO v_item
    FROM public.purchase_order_items
    WHERE id = v_line.item_id
      AND purchase_order_id = v_order.id
      AND company_id = v_company_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Item % não pertence a este pedido de compra.', v_line.item_id;
    END IF;

    IF v_item.received_quantity + v_line.quantity > v_item.quantity
       AND NULLIF(trim(coalesce(p_divergence_justification, '')), '') IS NULL THEN
      RAISE EXCEPTION
        'Recebimento acima do autorizado para "%" (pedido %, já recebido %, recebendo %): informe a justificativa da divergência.',
        v_item.product_name, v_item.quantity, v_item.received_quantity, v_line.quantity;
    END IF;

    v_total_received := v_total_received + ROUND(v_line.quantity * v_item.unit_cost, 2);
  END LOOP;

  -- A partir daqui as gravações são do fluxo autorizado: a permissão já foi
  -- validada acima (mesmo padrão de contexto confiável da fase 37.5).
  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  v_invoice_number := COALESCE(
    NULLIF(trim(coalesce(p_invoice_number, '')), ''), v_order.invoice_number
  );
  v_due_date := COALESCE(p_due_date, v_order.due_date);

  INSERT INTO public.purchase_receipts (
    company_id, purchase_order_id, receipt_key, invoice_number, invoice_key,
    due_date, total_received, divergence_notes, received_by
  ) VALUES (
    v_company_id, v_order.id, trim(p_receipt_key), v_invoice_number,
    COALESCE(NULLIF(trim(coalesce(p_invoice_key, '')), ''), v_order.invoice_key),
    v_due_date, v_total_received,
    NULLIF(trim(coalesce(p_divergence_justification, '')), ''),
    auth.uid()
  )
  RETURNING * INTO v_receipt;

  FOR v_line IN
    SELECT (elem ->> 'purchase_order_item_id')::uuid AS item_id,
           SUM(ROUND(coalesce((elem ->> 'quantity')::numeric, 0), 4)) AS quantity
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY 1
    ORDER BY 1
  LOOP
    SELECT * INTO v_item
    FROM public.purchase_order_items
    WHERE id = v_line.item_id AND purchase_order_id = v_order.id;

    PERFORM public.apply_stock_movement_tx(
      p_company_id := v_company_id,
      p_product_id := v_item.product_id,
      p_movement_type := 'purchase',
      p_quantity_delta := v_line.quantity,
      p_unit_cost := v_item.unit_cost,
      p_reference_type := 'purchase_receipt',
      p_reference_id := v_receipt.id::text,
      p_idempotency_key := trim(p_receipt_key) || ':' || v_item.id::text,
      p_reason := format(
        'Compra #%s - %s%s', v_order.order_number, v_order.supplier_name,
        CASE WHEN v_invoice_number IS NOT NULL
             THEN format(' (NF %s)', v_invoice_number) ELSE '' END
      ),
      p_actor_user_id := auth.uid(),
      p_update_avg_cost := true
    );

    UPDATE public.purchase_order_items
    SET received_quantity = received_quantity + v_line.quantity
    WHERE id = v_item.id;
  END LOOP;

  -- Obrigação pelo valor efetivamente recebido (sem opção de omitir).
  IF v_total_received > 0 THEN
    INSERT INTO public.supplier_payables (
      company_id, purchase_order_id, purchase_receipt_id, supplier_name,
      document_number, description, amount, due_date, paid
    ) VALUES (
      v_company_id, v_order.id, v_receipt.id, v_order.supplier_name,
      COALESCE(v_invoice_number, format('PC-%s', v_order.order_number)),
      format('Pedido de Compra #%s (%s)', v_order.order_number, v_order.supplier_name),
      v_total_received, v_due_date, false
    )
    RETURNING id INTO v_payable_id;
  END IF;

  SELECT CASE
           WHEN bool_and(received_quantity >= quantity) THEN 'received'
           ELSE 'partially_received'
         END
  INTO v_new_status
  FROM public.purchase_order_items
  WHERE purchase_order_id = v_order.id;

  UPDATE public.purchase_orders
  SET status = v_new_status,
      invoice_number = v_invoice_number,
      invoice_key = COALESCE(
        NULLIF(trim(coalesce(p_invoice_key, '')), ''), invoice_key
      ),
      due_date = v_due_date,
      received_at = COALESCE(received_at, now()),
      received_amount = received_amount + v_total_received
  WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'receipt_id', v_receipt.id,
    'order_id', v_order.id,
    'status', v_new_status,
    'total_received', v_total_received,
    'payable_id', v_payable_id
  );
END;
$function$;

-- 13. Devolver mercadoria ao fornecedor (transacional e idempotente) ----------
CREATE OR REPLACE FUNCTION public.register_purchase_return_tx(
  p_purchase_order_id uuid,
  p_purchase_order_item_id uuid,
  p_quantity numeric,
  p_reason text,
  p_return_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_company_id uuid;
  v_order public.purchase_orders%ROWTYPE;
  v_item public.purchase_order_items%ROWTYPE;
  v_existing public.purchase_returns%ROWTYPE;
  v_quantity numeric(14,4) := ROUND(coalesce(p_quantity, 0), 4);
  v_max_returnable numeric(14,4);
  v_credit numeric(14,2);
  v_remaining numeric(14,2);
  v_applied numeric(14,2) := 0;
  v_payable record;
  v_apply numeric(14,2);
  v_return_id uuid;
  v_new_status text;
BEGIN
  v_company_id := public.purchasing_actor_company_id(
    ARRAY['can_move_stock', 'can_manage_suppliers', 'can_manage_products']
  );

  IF NULLIF(trim(coalesce(p_return_key, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Chave de idempotência da devolução é obrigatória.';
  END IF;
  IF NULLIF(trim(coalesce(p_reason, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Informe o motivo da devolução ao fornecedor.';
  END IF;
  IF v_quantity <= 0 THEN
    RAISE EXCEPTION 'Quantidade de devolução deve ser maior que zero.';
  END IF;

  SELECT * INTO v_order
  FROM public.purchase_orders
  WHERE id = p_purchase_order_id AND company_id = v_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido de compra não encontrado ou pertence a outra empresa.';
  END IF;

  SELECT * INTO v_existing
  FROM public.purchase_returns
  WHERE company_id = v_company_id AND return_key = trim(p_return_key);

  IF FOUND THEN
    IF v_existing.purchase_order_id IS DISTINCT FROM v_order.id
       OR v_existing.purchase_order_item_id IS DISTINCT FROM p_purchase_order_item_id THEN
      RAISE EXCEPTION 'Chave de idempotência já utilizada em outra devolução.';
    END IF;
    RETURN jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'return_id', v_existing.id,
      'order_id', v_order.id,
      'status', v_order.status,
      'credit_amount', v_existing.credit_amount,
      'applied_credit_amount', v_existing.applied_credit_amount,
      'unapplied_credit_amount', v_existing.unapplied_credit_amount
    );
  END IF;

  SELECT * INTO v_item
  FROM public.purchase_order_items
  WHERE id = p_purchase_order_item_id
    AND purchase_order_id = v_order.id
    AND company_id = v_company_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Item não pertence a este pedido de compra.';
  END IF;

  v_max_returnable := v_item.received_quantity - v_item.returned_quantity;
  IF v_quantity > v_max_returnable THEN
    RAISE EXCEPTION
      'Quantidade inválida para devolução (máximo disponível: %).', v_max_returnable;
  END IF;

  v_credit := ROUND(v_quantity * v_item.unit_cost, 2);
  v_remaining := v_credit;

  PERFORM set_config('nexa.trusted_rpc', 'true', true);

  PERFORM public.apply_stock_movement_tx(
    p_company_id := v_company_id,
    p_product_id := v_item.product_id,
    p_movement_type := 'purchase_return',
    p_quantity_delta := -v_quantity,
    p_unit_cost := v_item.unit_cost,
    p_reference_type := 'purchase_return',
    p_reference_id := v_order.id::text,
    p_idempotency_key := trim(p_return_key),
    p_reason := format(
      'Devolução Compra #%s (%s): %s',
      v_order.order_number, v_order.supplier_name, trim(p_reason)
    ),
    p_actor_user_id := auth.uid(),
    p_update_avg_cost := true
  );

  UPDATE public.purchase_order_items
  SET returned_quantity = returned_quantity + v_quantity
  WHERE id = v_item.id;

  -- Crédito abate as contas a pagar abertas do pedido (vencimento mais
  -- próximo primeiro); conta zerada pelo crédito é considerada quitada.
  FOR v_payable IN
    SELECT id, amount
    FROM public.supplier_payables
    WHERE company_id = v_company_id
      AND purchase_order_id = v_order.id
      AND paid = false
      AND amount > 0
    ORDER BY due_date NULLS LAST, created_at, id
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;
    v_apply := LEAST(v_remaining, v_payable.amount);
    UPDATE public.supplier_payables
    SET amount = amount - v_apply,
        paid = (amount - v_apply) = 0,
        paid_at = CASE WHEN (amount - v_apply) = 0 THEN now() ELSE paid_at END
    WHERE id = v_payable.id;
    v_applied := v_applied + v_apply;
    v_remaining := v_remaining - v_apply;
  END LOOP;

  INSERT INTO public.purchase_returns (
    company_id, purchase_order_id, purchase_order_item_id, return_key,
    quantity, unit_cost, credit_amount, applied_credit_amount,
    unapplied_credit_amount, reason, returned_by
  ) VALUES (
    v_company_id, v_order.id, v_item.id, trim(p_return_key),
    v_quantity, v_item.unit_cost, v_credit, v_applied,
    v_remaining, trim(p_reason), auth.uid()
  )
  RETURNING id INTO v_return_id;

  -- Pedido integralmente recebido e integralmente devolvido vira 'returned'.
  -- Parcialmente recebido mantém o status (o saldo ainda pode ser recebido
  -- ou cancelado); cancelado com recebimento também mantém o status.
  v_new_status := v_order.status;
  IF v_order.status = 'received' AND NOT EXISTS (
    SELECT 1 FROM public.purchase_order_items
    WHERE purchase_order_id = v_order.id
      AND returned_quantity < received_quantity
  ) THEN
    v_new_status := 'returned';
    UPDATE public.purchase_orders SET status = 'returned' WHERE id = v_order.id;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'return_id', v_return_id,
    'order_id', v_order.id,
    'status', v_new_status,
    'credit_amount', v_credit,
    'applied_credit_amount', v_applied,
    'unapplied_credit_amount', v_remaining
  );
END;
$function$;

-- 14. Privilégios (menor privilégio, padrão 37.6) ------------------------------
REVOKE ALL ON FUNCTION public.purchasing_actor_company_id(text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.purchasing_actor_company_id(text[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.purchasing_actor_company_id(text[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.purchasing_actor_company_id(text[]) TO service_role;

REVOKE ALL ON FUNCTION public.create_purchase_order_tx(text, jsonb, uuid, text, text, date, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_purchase_order_tx(text, jsonb, uuid, text, text, date, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.create_purchase_order_tx(text, jsonb, uuid, text, text, date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_purchase_order_tx(text, jsonb, uuid, text, text, date, text) TO service_role;

REVOKE ALL ON FUNCTION public.approve_purchase_order_tx(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.approve_purchase_order_tx(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.approve_purchase_order_tx(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.approve_purchase_order_tx(uuid) TO service_role;

REVOKE ALL ON FUNCTION public.cancel_purchase_order_tx(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.cancel_purchase_order_tx(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.cancel_purchase_order_tx(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_purchase_order_tx(uuid, text) TO service_role;

REVOKE ALL ON FUNCTION public.receive_purchase_order_tx(uuid, text, jsonb, text, text, date, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.receive_purchase_order_tx(uuid, text, jsonb, text, text, date, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.receive_purchase_order_tx(uuid, text, jsonb, text, text, date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.receive_purchase_order_tx(uuid, text, jsonb, text, text, date, text) TO service_role;

REVOKE ALL ON FUNCTION public.register_purchase_return_tx(uuid, uuid, numeric, text, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.register_purchase_return_tx(uuid, uuid, numeric, text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.register_purchase_return_tx(uuid, uuid, numeric, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.register_purchase_return_tx(uuid, uuid, numeric, text, text) TO service_role;

-- 15. Guardas de transição: status/quantidades só mudam pelas RPCs ------------
-- Sem isto, um UPDATE direto via PostgREST (permitido pela RLS de leitura/
-- escrita de compras) poderia marcar pedido como recebido sem movimentar
-- estoque — o mesmo desvio que esta unidade corrige. Mesmo padrão do guard
-- de estoque da fase 37.5: só contexto confiável (RPC autorizada, que valida
-- tenant+permissão antes) ou service_role/postgres.
CREATE OR REPLACE FUNCTION public.guard_purchase_order_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public.is_trusted_mutation() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'BLOQUEIO (38.7): Pedido de compra nasce em rascunho; use create_purchase_order_tx/approve_purchase_order_tx.';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status
     OR NEW.received_amount IS DISTINCT FROM OLD.received_amount
     OR NEW.approved_by IS DISTINCT FROM OLD.approved_by
     OR NEW.approved_at IS DISTINCT FROM OLD.approved_at
     OR NEW.cancelled_by IS DISTINCT FROM OLD.cancelled_by
     OR NEW.cancelled_at IS DISTINCT FROM OLD.cancelled_at THEN
    RAISE EXCEPTION 'BLOQUEIO (38.7): Status do pedido de compra só muda pelas RPCs transacionais de compras.';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_purchase_order_mutation ON public.purchase_orders;
CREATE TRIGGER trg_guard_purchase_order_mutation
  BEFORE INSERT OR UPDATE ON public.purchase_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_purchase_order_mutation();

CREATE OR REPLACE FUNCTION public.guard_purchase_order_item_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public.is_trusted_mutation() THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.received_quantity, 0) <> 0 OR COALESCE(NEW.returned_quantity, 0) <> 0 THEN
      RAISE EXCEPTION 'BLOQUEIO (38.7): Item de compra nasce sem recebimento/devolução; use as RPCs transacionais de compras.';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.received_quantity IS DISTINCT FROM OLD.received_quantity
     OR NEW.returned_quantity IS DISTINCT FROM OLD.returned_quantity THEN
    RAISE EXCEPTION 'BLOQUEIO (38.7): Quantidades recebidas/devolvidas só mudam pelas RPCs transacionais de compras.';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_purchase_order_item_mutation ON public.purchase_order_items;
CREATE TRIGGER trg_guard_purchase_order_item_mutation
  BEFORE INSERT OR UPDATE ON public.purchase_order_items
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_purchase_order_item_mutation();

CREATE OR REPLACE FUNCTION public.guard_purchase_receipt_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public.is_trusted_mutation() THEN
    RETURN COALESCE(NEW, OLD);
  END IF;
  RAISE EXCEPTION 'BLOQUEIO (38.7): Recebimento de compra só é registrado por receive_purchase_order_tx.';
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_purchase_receipt_mutation ON public.purchase_receipts;
CREATE TRIGGER trg_guard_purchase_receipt_mutation
  BEFORE INSERT OR UPDATE OR DELETE ON public.purchase_receipts
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_purchase_receipt_mutation();

CREATE OR REPLACE FUNCTION public.guard_supplier_payable_receipt_link()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF public.is_trusted_mutation() THEN
    RETURN NEW;
  END IF;
  -- Conta a pagar manual (financeiro) continua permitida; o vínculo com um
  -- recebimento só nasce dentro de receive_purchase_order_tx.
  IF TG_OP = 'INSERT' AND NEW.purchase_receipt_id IS NOT NULL THEN
    RAISE EXCEPTION 'BLOQUEIO (38.7): Conta a pagar de recebimento só é gerada por receive_purchase_order_tx.';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.purchase_receipt_id IS DISTINCT FROM OLD.purchase_receipt_id THEN
    RAISE EXCEPTION 'BLOQUEIO (38.7): Vínculo conta a pagar x recebimento é imutável fora das RPCs de compras.';
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_guard_supplier_payable_receipt_link ON public.supplier_payables;
CREATE TRIGGER trg_guard_supplier_payable_receipt_link
  BEFORE INSERT OR UPDATE ON public.supplier_payables
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_supplier_payable_receipt_link();
