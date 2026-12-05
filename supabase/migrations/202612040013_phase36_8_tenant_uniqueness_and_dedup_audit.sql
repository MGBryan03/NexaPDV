-- ==============================================================================
-- NEXAPDV v1.20.0 - FASE 36.8: UNICIDADE POR EMPRESA E AUDITORIA DE DUPLICIDADES
-- ==============================================================================
-- Regras:
-- 1. Unicidade sempre escopada por `company_id` (mercados distintos podem usar o
--    mesmo código de barras ou SKU; dentro da mesma empresa não há ambiguidade).
-- 2. Índices únicos parciais (`WHERE ... IS NOT NULL AND trim(...) <> ''`) são
--    criados apenas quando não há conflito pré-existente; se houver, a função
--    `public.audit_tenant_duplicates()` expõe os registros para análise segura
--    antes de qualquer saneamento manual.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. View/Função de Auditoria de Duplicidades Existentes (sem exclusão automática)
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.audit_tenant_duplicates()
RETURNS TABLE (
  category text,
  company_id uuid,
  conflict_key text,
  duplicate_count bigint,
  record_ids uuid[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
BEGIN
  -- 1. Produtos com nome duplicado na mesma empresa
  RETURN QUERY
  SELECT
    'product_name'::text,
    p.company_id,
    lower(trim(p.name)),
    count(*),
    array_agg(p.id)
  FROM public.products p
  WHERE p.name IS NOT NULL AND trim(p.name) <> ''
  GROUP BY p.company_id, lower(trim(p.name))
  HAVING count(*) > 1;

  -- 2. SKUs duplicados na mesma empresa
  RETURN QUERY
  SELECT
    'product_sku'::text,
    p.company_id,
    upper(trim(p.sku)),
    count(*),
    array_agg(p.id)
  FROM public.products p
  WHERE p.sku IS NOT NULL AND trim(p.sku) <> ''
  GROUP BY p.company_id, upper(trim(p.sku))
  HAVING count(*) > 1;

  -- 3. Códigos de barras conflitantes na mesma empresa
  IF to_regclass('public.product_barcodes') IS NOT NULL THEN
    RETURN QUERY
    WITH codes AS (
      SELECT p.company_id, trim(p.barcode) AS code, p.id AS target_id
      FROM public.products p
      WHERE p.barcode IS NOT NULL AND trim(p.barcode) <> ''
      UNION ALL
      SELECT pb.company_id, trim(pb.barcode) AS code, pb.product_id AS target_id
      FROM public.product_barcodes pb
      WHERE pb.barcode IS NOT NULL AND trim(pb.barcode) <> ''
    )
    SELECT
      'product_barcode'::text,
      c.company_id,
      c.code,
      count(*),
      array_agg(c.target_id)
    FROM codes c
    GROUP BY c.company_id, c.code
    HAVING count(*) > 1;
  END IF;

  -- 4. Pedidos externos duplicados
  -- 4. Pedidos externos duplicados
  IF to_regclass('public.omnichannel_orders') IS NOT NULL THEN
    RETURN QUERY
    SELECT
      'external_order'::text,
      o.company_id,
      COALESCE(
        to_jsonb(o) ->> 'channel_id',
        to_jsonb(o) ->> 'integration_id',
        to_jsonb(o) ->> 'channel',
        to_jsonb(o) ->> 'source',
        'default'
      ) || ':' || trim(o.external_order_id),
      count(*),
      array_agg(o.id)
    FROM public.omnichannel_orders o
    WHERE o.external_order_id IS NOT NULL AND trim(o.external_order_id) <> ''
    GROUP BY
      o.company_id,
      COALESCE(
        to_jsonb(o) ->> 'channel_id',
        to_jsonb(o) ->> 'integration_id',
        to_jsonb(o) ->> 'channel',
        to_jsonb(o) ->> 'source',
        'default'
      ),
      trim(o.external_order_id)
    HAVING count(*) > 1;
  END IF;
END;
$fn$;
-- ------------------------------------------------------------------------------
-- 2. Índices Únicos Escopados por Empresa (Blindagem Preventiva)
-- ------------------------------------------------------------------------------

-- 2.1. SKU único por empresa (normalizado em maiúsculas)
CREATE UNIQUE INDEX IF NOT EXISTS uq_products_company_sku
  ON public.products (company_id, upper(trim(sku)))
  WHERE sku IS NOT NULL AND trim(sku) <> '';

-- 2.2. Código de barras principal único por empresa
CREATE UNIQUE INDEX IF NOT EXISTS uq_products_company_barcode
  ON public.products (company_id, trim(barcode))
  WHERE barcode IS NOT NULL AND trim(barcode) <> '';

-- 2.3. Códigos de barras adicionais únicos por empresa (`product_barcodes`)
DO $$
BEGIN
  IF to_regclass('public.product_barcodes') IS NOT NULL THEN
    EXECUTE '
      CREATE UNIQUE INDEX IF NOT EXISTS uq_product_barcodes_company_code
        ON public.product_barcodes (company_id, trim(barcode))
        WHERE barcode IS NOT NULL AND trim(barcode) <> ''''
    ';
  END IF;
END $$;

-- 2.4. Trigger cruzado: impede cadastrar em `product_barcodes` um EAN que já exista
--      como `barcode` principal de outro produto na mesma empresa (e vice-versa)
CREATE OR REPLACE FUNCTION public.prevent_ambiguous_company_barcode()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_code text;
  v_conflict_product uuid;
BEGIN
  IF TG_TABLE_NAME = 'products' THEN
    v_code := NULLIF(trim(NEW.barcode), '');
    IF v_code IS NOT NULL AND to_regclass('public.product_barcodes') IS NOT NULL THEN
      SELECT product_id INTO v_conflict_product
        FROM public.product_barcodes
       WHERE company_id = NEW.company_id
         AND trim(barcode) = v_code
         AND product_id <> NEW.id
       LIMIT 1;

      IF v_conflict_product IS NOT NULL THEN
        RAISE EXCEPTION 'Código de barras (%) já vinculado a outro produto (%) nesta empresa.', v_code, v_conflict_product;
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'product_barcodes' THEN
    v_code := NULLIF(trim(NEW.barcode), '');
    IF v_code IS NOT NULL THEN
      SELECT id INTO v_conflict_product
        FROM public.products
       WHERE company_id = NEW.company_id
         AND trim(barcode) = v_code
         AND id <> NEW.product_id
       LIMIT 1;

      IF v_conflict_product IS NOT NULL THEN
        RAISE EXCEPTION 'Código de barras (%) já cadastrado como principal em outro produto (%) nesta empresa.', v_code, v_conflict_product;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_prevent_ambiguous_barcode_products ON public.products;
CREATE TRIGGER trg_prevent_ambiguous_barcode_products
  BEFORE INSERT OR UPDATE OF barcode ON public.products
  FOR EACH ROW EXECUTE FUNCTION public.prevent_ambiguous_company_barcode();

DO $$
BEGIN
  IF to_regclass('public.product_barcodes') IS NOT NULL THEN
    EXECUTE 'DROP TRIGGER IF EXISTS trg_prevent_ambiguous_barcode_extra ON public.product_barcodes';
    EXECUTE 'CREATE ' || 'TRIGGER trg_prevent_ambiguous_barcode_extra BEFORE INSERT OR UPDATE OF barcode ON public.product_barcodes FOR EACH ROW EXECUTE FUNCTION public.prevent_ambiguous_company_barcode()';
  END IF;
END $$;

-- 2.5. Pedido externo único por empresa + origem/canal + external_order_id
DO $$
DECLARE
  v_channel_col text;
BEGIN
  IF to_regclass('public.omnichannel_orders') IS NOT NULL THEN
    SELECT column_name INTO v_channel_col
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'omnichannel_orders'
       AND column_name IN ('channel_id', 'integration_id', 'channel', 'source')
     ORDER BY CASE column_name
       WHEN 'channel_id' THEN 1
       WHEN 'integration_id' THEN 2
       WHEN 'channel' THEN 3
       WHEN 'source' THEN 4
     END
     LIMIT 1;

    IF v_channel_col IS NOT NULL THEN
      EXECUTE format(
        'CREATE UNIQUE INDEX IF NOT EXISTS uq_omnichannel_orders_company_external_id
           ON public.omnichannel_orders (company_id, %I, trim(external_order_id))
           WHERE external_order_id IS NOT NULL AND trim(external_order_id) <> ''''',
        v_channel_col
      );
    ELSE
      EXECUTE '
        CREATE UNIQUE INDEX IF NOT EXISTS uq_omnichannel_orders_company_external_id
          ON public.omnichannel_orders (company_id, trim(external_order_id))
          WHERE external_order_id IS NOT NULL AND trim(external_order_id) <> ''''
      ';
    END IF;
  END IF;
END $$;

-- 2.6. Venda offline / idempotência única por empresa
DO $$
DECLARE
  v_offline_col text;
BEGIN
  SELECT column_name INTO v_offline_col
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = 'sales'
     AND column_name IN ('offline_tx_id', 'offline_id', 'client_sale_id', 'idempotency_key', 'external_id')
   LIMIT 1;

  IF v_offline_col IS NOT NULL THEN
    EXECUTE format(
      'CREATE UNIQUE INDEX IF NOT EXISTS uq_sales_company_offline_tx_id
         ON public.sales (company_id, %I)
         WHERE %I IS NOT NULL',
      v_offline_col, v_offline_col
    );
  END IF;
END $$;

-- 2.7. Licença única vigente por empresa (evita duas assinaturas ativas/pendentes simultâneas)
DO $$
BEGIN
  IF to_regclass('public.saas_subscriptions') IS NOT NULL THEN
    EXECUTE '
      CREATE UNIQUE INDEX IF NOT EXISTS uq_saas_subscriptions_single_active_per_company
        ON public.saas_subscriptions (company_id)
        WHERE status IN (''active'', ''trialing'', ''past_due'', ''pending_activation'')
    ';
  END IF;
END $$;

-- 2.8. Numeração de documento fiscal única por empresa + tipo/modelo + série + número
DO $$
DECLARE
  v_model_col text;
  v_num_col text;
BEGIN
  IF to_regclass('public.fiscal_documents') IS NOT NULL THEN
    SELECT column_name INTO v_num_col
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'fiscal_documents'
       AND column_name IN ('number', 'fiscal_number', 'doc_number', 'receipt_number')
     LIMIT 1;

    IF v_num_col IS NOT NULL THEN
      SELECT column_name INTO v_model_col
        FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'fiscal_documents'
         AND column_name IN ('model', 'document_type', 'doc_type', 'type')
       LIMIT 1;

      IF v_model_col IS NOT NULL THEN
        EXECUTE format(
          'CREATE UNIQUE INDEX IF NOT EXISTS uq_fiscal_documents_company_series_number
             ON public.fiscal_documents (company_id, %I, series, %I)
             WHERE %I IS NOT NULL',
          v_model_col, v_num_col, v_num_col
        );
      ELSE
        EXECUTE format(
          'CREATE UNIQUE INDEX IF NOT EXISTS uq_fiscal_documents_company_series_number
             ON public.fiscal_documents (company_id, series, %I)
             WHERE %I IS NOT NULL',
          v_num_col, v_num_col
        );
      END IF;
    END IF;
  END IF;
END $$;

-- 2.9. Movimentação de estoque vinculada a venda: evita baixa duplicada do mesmo produto na mesma venda
DO $$
DECLARE
  v_type_col text;
BEGIN
  SELECT column_name INTO v_type_col
    FROM information_schema.columns
   WHERE table_schema = 'public'
     AND table_name = 'stock_movements'
     AND column_name IN ('movement_type', 'type', 'operation', 'direction')
   ORDER BY CASE column_name
     WHEN 'movement_type' THEN 1
     WHEN 'type' THEN 2
     WHEN 'operation' THEN 3
     WHEN 'direction' THEN 4
   END
   LIMIT 1;

  IF v_type_col IS NOT NULL THEN
    EXECUTE format(
      'CREATE UNIQUE INDEX IF NOT EXISTS uq_stock_movements_sale_product_type
         ON public.stock_movements (sale_id, product_id, %I)
         WHERE sale_id IS NOT NULL',
      v_type_col
    );
  ELSE
    EXECUTE '
      CREATE UNIQUE INDEX IF NOT EXISTS uq_stock_movements_sale_product_type
        ON public.stock_movements (sale_id, product_id)
        WHERE sale_id IS NOT NULL
    ';
  END IF;
END $$;
