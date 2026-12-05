-- ==============================================================================
-- NEXAPDV v1.20.0 - FASE 36.6: INTEGRIDADE RELACIONAL MULTIEMPRESA E HISTÓRICO
-- ==============================================================================

-- 1. Padronização de coluna `active` em `customers` e integridade de Licenças
ALTER TABLE public.customers
  ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'saas_subscriptions'
  ) AND EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'saas_plans'
  ) THEN
    UPDATE public.saas_subscriptions s
       SET plan_code = 'essencial'
     WHERE NOT EXISTS (
       SELECT 1 FROM public.saas_plans p WHERE p.code = s.plan_code
     );

    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = 'fk_saas_subscriptions_plan_code'
    ) THEN
      ALTER TABLE public.saas_subscriptions
        ADD CONSTRAINT fk_saas_subscriptions_plan_code
        FOREIGN KEY (plan_code) REFERENCES public.saas_plans(code)
        ON UPDATE CASCADE ON DELETE RESTRICT;
    END IF;
  END IF;
END $$;

-- 2. Função auxiliar genérica para validar se um ID pertence à mesma empresa
CREATE OR REPLACE FUNCTION public.assert_same_tenant_fk(
  _table regclass,
  _fk_id uuid,
  _expected_company_id uuid,
  _label text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_target_company uuid;
  v_exists boolean;
BEGIN
  IF _fk_id IS NULL THEN
    RETURN;
  END IF;

  IF _expected_company_id IS NULL THEN
    RAISE EXCEPTION 'Violação de integridade multiempresa (%): empresa de origem não identificada.', _label;
  END IF;

  EXECUTE format('SELECT true, company_id FROM %s WHERE id = $1', _table)
     INTO v_exists, v_target_company
    USING _fk_id;

  IF NOT COALESCE(v_exists, false) THEN
    RAISE EXCEPTION 'Integridade referencial (%): registro vinculado (%) não encontrado.', _label, _fk_id;
  END IF;

  IF v_target_company IS DISTINCT FROM _expected_company_id THEN
    RAISE EXCEPTION 'Violação de isolamento multiempresa (%): registro pertence a outra empresa.', _label;
  END IF;
END;
$fn$;

-- 3.1. PRODUTOS: empresa -> categoria, marca e unidade
CREATE OR REPLACE FUNCTION public.validate_product_tenant_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_row jsonb := to_jsonb(NEW);
BEGIN
  IF (v_row ? 'category_id') AND (v_row ->> 'category_id') IS NOT NULL THEN
    PERFORM public.assert_same_tenant_fk('public.product_categories'::regclass, (v_row ->> 'category_id')::uuid, NEW.company_id, 'Produto -> Categoria');
  END IF;

  IF (v_row ? 'brand_id') AND (v_row ->> 'brand_id') IS NOT NULL AND to_regclass('public.product_brands') IS NOT NULL THEN
    PERFORM public.assert_same_tenant_fk('public.product_brands'::regclass, (v_row ->> 'brand_id')::uuid, NEW.company_id, 'Produto -> Marca');
  END IF;

  IF (v_row ? 'unit_id') AND (v_row ->> 'unit_id') IS NOT NULL AND to_regclass('public.product_units') IS NOT NULL THEN
    PERFORM public.assert_same_tenant_fk('public.product_units'::regclass, (v_row ->> 'unit_id')::uuid, NEW.company_id, 'Produto -> Unidade');
  END IF;

  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_validate_product_tenant_links ON public.products;
CREATE TRIGGER trg_validate_product_tenant_links
  BEFORE INSERT OR UPDATE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.validate_product_tenant_links();

-- 3.2. VARIAÇÕES DE PRODUTO: empresa e produto
CREATE OR REPLACE FUNCTION public.validate_product_variant_tenant_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  PERFORM public.assert_same_tenant_fk('public.products'::regclass, NEW.product_id, NEW.company_id, 'Variação -> Produto');
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_validate_product_variant_tenant_links ON public.product_variants;
CREATE TRIGGER trg_validate_product_variant_tenant_links
  BEFORE INSERT OR UPDATE ON public.product_variants
  FOR EACH ROW EXECUTE FUNCTION public.validate_product_variant_tenant_links();

-- 3.3. VENDAS: empresa -> sessão de caixa, caixa, cliente e operador
CREATE OR REPLACE FUNCTION public.validate_sale_tenant_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_row jsonb := to_jsonb(NEW);
BEGIN
  IF (v_row ? 'session_id') AND (v_row ->> 'session_id') IS NOT NULL AND to_regclass('public.cash_sessions') IS NOT NULL THEN
    PERFORM public.assert_same_tenant_fk('public.cash_sessions'::regclass, (v_row ->> 'session_id')::uuid, NEW.company_id, 'Venda -> Sessão de Caixa');
  END IF;

  IF (v_row ? 'cash_register_id') AND (v_row ->> 'cash_register_id') IS NOT NULL AND to_regclass('public.cash_registers') IS NOT NULL THEN
    PERFORM public.assert_same_tenant_fk('public.cash_registers'::regclass, (v_row ->> 'cash_register_id')::uuid, NEW.company_id, 'Venda -> Caixa');
  END IF;

  IF (v_row ? 'customer_id') AND (v_row ->> 'customer_id') IS NOT NULL AND to_regclass('public.customers') IS NOT NULL THEN
    PERFORM public.assert_same_tenant_fk('public.customers'::regclass, (v_row ->> 'customer_id')::uuid, NEW.company_id, 'Venda -> Cliente');
  END IF;

  IF (v_row ? 'operator_id') AND (v_row ->> 'operator_id') IS NOT NULL AND to_regclass('public.user_profiles') IS NOT NULL THEN
    PERFORM public.assert_same_tenant_fk('public.user_profiles'::regclass, (v_row ->> 'operator_id')::uuid, NEW.company_id, 'Venda -> Operador');
  END IF;

  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_validate_sale_tenant_links ON public.sales;
CREATE TRIGGER trg_validate_sale_tenant_links
  BEFORE INSERT OR UPDATE ON public.sales
  FOR EACH ROW EXECUTE FUNCTION public.validate_sale_tenant_links();

-- 3.4. COMPRAS: empresa -> fornecedor
CREATE OR REPLACE FUNCTION public.validate_purchase_order_tenant_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_row jsonb := to_jsonb(NEW);
BEGIN
  IF (v_row ? 'supplier_id') AND (v_row ->> 'supplier_id') IS NOT NULL AND to_regclass('public.suppliers') IS NOT NULL THEN
    PERFORM public.assert_same_tenant_fk('public.suppliers'::regclass, (v_row ->> 'supplier_id')::uuid, NEW.company_id, 'Compra -> Fornecedor');
  END IF;
  RETURN NEW;
END;
$fn$;

DO $$
BEGIN
  IF to_regclass('public.purchase_orders') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS trg_validate_purchase_order_tenant_links ON public.purchase_orders;
    CREATE TRIGGER trg_validate_purchase_order_tenant_links
      BEFORE INSERT OR UPDATE ON public.purchase_orders
      FOR EACH ROW EXECUTE FUNCTION public.validate_purchase_order_tenant_links();
  END IF;
END $$;

-- 3.5. MOVIMENTAÇÕES DE ESTOQUE: empresa, produto e venda de origem
CREATE OR REPLACE FUNCTION public.validate_stock_movement_tenant_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_row jsonb := to_jsonb(NEW);
  v_prod_company uuid;
  v_mov_company uuid;
BEGIN
  SELECT company_id INTO v_prod_company FROM public.products WHERE id = NEW.product_id;
  IF v_prod_company IS NULL THEN
    RAISE EXCEPTION 'Movimentação de estoque: produto (%) não encontrado.', NEW.product_id;
  END IF;

  IF (v_row ? 'company_id') AND (v_row ->> 'company_id') IS NOT NULL THEN
    v_mov_company := (v_row ->> 'company_id')::uuid;
    IF v_mov_company IS DISTINCT FROM v_prod_company THEN
      RAISE EXCEPTION 'Violação de isolamento multiempresa (Movimentação -> Produto): empresas distintas.';
    END IF;
  ELSE
    v_mov_company := v_prod_company;
  END IF;

  IF (v_row ? 'sale_id') AND (v_row ->> 'sale_id') IS NOT NULL THEN
    PERFORM public.assert_same_tenant_fk('public.sales'::regclass, (v_row ->> 'sale_id')::uuid, v_mov_company, 'Movimentação -> Venda');
  END IF;

  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_validate_stock_movement_tenant_links ON public.stock_movements;
CREATE TRIGGER trg_validate_stock_movement_tenant_links
  BEFORE INSERT OR UPDATE ON public.stock_movements
  FOR EACH ROW EXECUTE FUNCTION public.validate_stock_movement_tenant_links();
-- 3.6. PAGAMENTOS: venda e empresa
CREATE OR REPLACE FUNCTION public.validate_sale_payment_tenant_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  PERFORM public.assert_same_tenant_fk('public.sales'::regclass, NEW.sale_id, NEW.company_id, 'Pagamento -> Venda');
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_validate_sale_payment_tenant_links ON public.sale_payments;
CREATE TRIGGER trg_validate_sale_payment_tenant_links
  BEFORE INSERT OR UPDATE ON public.sale_payments
  FOR EACH ROW EXECUTE FUNCTION public.validate_sale_payment_tenant_links();

-- 3.7. RESERVAS: empresa, produto, quantidade > 0 e pedido
CREATE OR REPLACE FUNCTION public.validate_stock_reservation_tenant_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_row jsonb := to_jsonb(NEW);
  v_qty numeric;
BEGIN
  IF (v_row ? 'quantity') THEN
    v_qty := (v_row ->> 'quantity')::numeric;
    IF v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Integridade de reserva: quantidade deve ser maior que zero.';
    END IF;
  END IF;

  PERFORM public.assert_same_tenant_fk('public.products'::regclass, NEW.product_id, NEW.company_id, 'Reserva -> Produto');

  IF (v_row ? 'sale_id') AND (v_row ->> 'sale_id') IS NOT NULL THEN
    PERFORM public.assert_same_tenant_fk('public.sales'::regclass, (v_row ->> 'sale_id')::uuid, NEW.company_id, 'Reserva -> Venda');
  END IF;

  IF (v_row ? 'order_id') AND (v_row ->> 'order_id') IS NOT NULL AND to_regclass('public.online_orders') IS NOT NULL THEN
    PERFORM public.assert_same_tenant_fk('public.online_orders'::regclass, (v_row ->> 'order_id')::uuid, NEW.company_id, 'Reserva -> Pedido Online');
  END IF;

  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_validate_stock_reservation_tenant_links ON public.stock_reservations;
CREATE TRIGGER trg_validate_stock_reservation_tenant_links
  BEFORE INSERT OR UPDATE ON public.stock_reservations
  FOR EACH ROW EXECUTE FUNCTION public.validate_stock_reservation_tenant_links();

-- 3.8. PEDIDOS ONLINE / OMNICHANNEL: empresa -> integração / canal
CREATE OR REPLACE FUNCTION public.validate_online_order_tenant_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_row jsonb := to_jsonb(NEW);
BEGIN
  IF (v_row ? 'integration_id') AND (v_row ->> 'integration_id') IS NOT NULL
     AND to_regclass('public.integrations') IS NOT NULL THEN
    PERFORM public.assert_same_tenant_fk(
      'public.integrations'::regclass,
      (v_row ->> 'integration_id')::uuid,
      NEW.company_id,
      'Pedido Online -> Integração'
    );
  END IF;

  IF (v_row ? 'channel_id') AND (v_row ->> 'channel_id') IS NOT NULL
     AND to_regclass('public.omnichannel_channels') IS NOT NULL THEN
    PERFORM public.assert_same_tenant_fk(
      'public.omnichannel_channels'::regclass,
      (v_row ->> 'channel_id')::uuid,
      NEW.company_id,
      'Pedido Online -> Canal Omnichannel'
    );
  END IF;

  RETURN NEW;
END;
$fn$;

-- 3.9. FUNCIONÁRIOS: usuário, empresa e cargo
CREATE OR REPLACE FUNCTION public.validate_user_profile_tenant_links()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  IF NEW.role_id IS NOT NULL THEN
    IF NEW.company_id IS NULL THEN
      RAISE EXCEPTION 'Integridade de funcionário: não é possível atribuir cargo sem empresa vinculada.';
    END IF;
    PERFORM public.assert_same_tenant_fk('public.company_roles'::regclass, NEW.role_id, NEW.company_id, 'Funcionário -> Cargo');
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_validate_user_profile_tenant_links ON public.user_profiles;
CREATE TRIGGER trg_validate_user_profile_tenant_links
  BEFORE INSERT OR UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.validate_user_profile_tenant_links();

-- 4. Preservação do Histórico na Desativação & Bloqueio de Exclusão Física (DELETE)
DO $$
DECLARE
  v_tbl text;
BEGIN
  FOREACH v_tbl IN ARRAY ARRAY['online_orders', 'omnichannel_orders']
  LOOP
    IF to_regclass('public.' || v_tbl) IS NOT NULL THEN
      EXECUTE format('DROP TRIGGER IF EXISTS trg_validate_online_order_tenant_links ON public.%I', v_tbl);
      EXECUTE format(
        'CREATE ' || 'TRIGGER trg_validate_online_order_tenant_links BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.validate_online_order_tenant_links()',
        v_tbl
      );
    END IF;
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.prevent_delete_with_commercial_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_has_history boolean := false;
BEGIN
  IF TG_TABLE_NAME = 'products' THEN
    SELECT EXISTS (
      SELECT 1 FROM public.sale_items WHERE product_id = OLD.id
      UNION ALL
      SELECT 1 FROM public.stock_movements WHERE product_id = OLD.id
    ) INTO v_has_history;

    IF NOT v_has_history AND to_regclass('public.purchase_order_items') IS NOT NULL THEN
      EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.purchase_order_items WHERE product_id = $1)'
         INTO v_has_history USING OLD.id;
    END IF;

    IF v_has_history THEN
      RAISE EXCEPTION 'Operação bloqueada: este produto possui histórico comercial/estoque. Desative-o (active = false) em vez de excluir.';
    END IF;

  ELSIF TG_TABLE_NAME = 'suppliers' THEN
    IF to_regclass('public.purchase_orders') IS NOT NULL THEN
      EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.purchase_orders WHERE supplier_id = $1)'
         INTO v_has_history USING OLD.id;
    END IF;

    IF v_has_history THEN
      RAISE EXCEPTION 'Operação bloqueada: este fornecedor possui compras registradas. Desative-o (active = false) em vez de excluir.';
    END IF;

  ELSIF TG_TABLE_NAME = 'customers' THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'sales' AND column_name = 'customer_id'
    ) THEN
      EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.sales WHERE customer_id = $1)'
         INTO v_has_history USING OLD.id;
    END IF;

    IF v_has_history THEN
      RAISE EXCEPTION 'Operação bloqueada: este cliente possui vendas registradas. Desative-o (active = false) em vez de excluir.';
    END IF;

  ELSIF TG_TABLE_NAME = 'user_profiles' THEN
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'sales' AND column_name = 'operator_id'
    ) THEN
      EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.sales WHERE operator_id = $1)'
         INTO v_has_history USING OLD.id;
    END IF;

    IF NOT v_has_history AND to_regclass('public.cash_sessions') IS NOT NULL THEN
      EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.cash_sessions WHERE opened_by = $1 OR closed_by = $1)'
         INTO v_has_history USING OLD.id;
    END IF;

    IF v_has_history THEN
      RAISE EXCEPTION 'Operação bloqueada: este funcionário possui vendas ou sessões de caixa vinculadas. Desative-o (status = ''inativo'') em vez de excluir.';
    END IF;
  END IF;

  RETURN OLD;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_prevent_delete_product_history ON public.products;
CREATE TRIGGER trg_prevent_delete_product_history
  BEFORE DELETE ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.prevent_delete_with_commercial_history();

DROP TRIGGER IF EXISTS trg_prevent_delete_supplier_history ON public.suppliers;
CREATE TRIGGER trg_prevent_delete_supplier_history
  BEFORE DELETE ON public.suppliers
  FOR EACH ROW EXECUTE FUNCTION public.prevent_delete_with_commercial_history();

DROP TRIGGER IF EXISTS trg_prevent_delete_customer_history ON public.customers;
CREATE TRIGGER trg_prevent_delete_customer_history
  BEFORE DELETE ON public.customers
  FOR EACH ROW EXECUTE FUNCTION public.prevent_delete_with_commercial_history();

DROP TRIGGER IF EXISTS trg_prevent_delete_user_profile_history ON public.user_profiles;
CREATE TRIGGER trg_prevent_delete_user_profile_history
  BEFORE DELETE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_delete_with_commercial_history();
