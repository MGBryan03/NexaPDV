-- ==============================================================================
-- NEXAPDV v1.20.0 - FASE 36.9: PRESERVAÇÃO DE INFORMAÇÕES HISTÓRICAS EM VENDAS
-- ==============================================================================
-- Garante que vendas antigas preservem fielmente os dados vigentes no momento
-- da operação, mesmo após alterações futuras em produtos, preços, impostos,
-- unidades ou operadores, e distingue explicitamente custo histórico real de
-- custo estimado ou indisponível.
-- ==============================================================================

-- 1. Colunas de snapshot histórico em `sale_items`
ALTER TABLE public.sale_items
  ADD COLUMN IF NOT EXISTS product_name_snapshot text,
  ADD COLUMN IF NOT EXISTS unit_snapshot text,
  ADD COLUMN IF NOT EXISTS cost_price numeric(14,4),
  ADD COLUMN IF NOT EXISTS cost_source text NOT NULL DEFAULT 'historical',
  ADD COLUMN IF NOT EXISTS cost_is_estimated boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS tax_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_sale_items_cost_source'
  ) THEN
    ALTER TABLE public.sale_items
      ADD CONSTRAINT chk_sale_items_cost_source
      CHECK (cost_source IN ('historical', 'estimated_current', 'unavailable'));
  END IF;
END $$;

-- 2. Colunas de snapshot histórico em `sales`
ALTER TABLE public.sales
  ADD COLUMN IF NOT EXISTS operator_name_snapshot text,
  ADD COLUMN IF NOT EXISTS payment_methods_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb;

-- 3. Saneamento honesto de registros legados (sem mascarar custo atual como histórico)
--    Se o item já tinha custo gravado anteriormente (ex.: backfill da Fase 32),
--    marca como 'estimated_current' quando não houver evidência de snapshot original;
--    se não houver custo, marca como 'unavailable' (nunca inventa margem artificial).
DO $$
DECLARE
  v_has_legacy_cost boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sale_items' AND column_name = 'unit_cost'
  ) INTO v_has_legacy_cost;

  IF v_has_legacy_cost THEN
    EXECUTE '
      UPDATE public.sale_items
         SET cost_price = COALESCE(cost_price, unit_cost)
       WHERE cost_price IS NULL AND unit_cost IS NOT NULL
    ';
  END IF;

  UPDATE public.sale_items
     SET cost_source = CASE
           WHEN cost_price IS NULL THEN 'unavailable'
           ELSE 'estimated_current'
         END,
         cost_is_estimated = (cost_price IS NOT NULL)
   WHERE product_name_snapshot IS NULL;

  -- Preenche snapshots descritivos faltantes apenas onde ainda estavam nulos
  UPDATE public.sale_items si
     SET product_name_snapshot = COALESCE(si.product_name_snapshot, p.name, 'Produto não identificado'),
         unit_snapshot = COALESCE(
           si.unit_snapshot,
           to_jsonb(p) ->> 'unit',
           to_jsonb(p) ->> 'unit_measure',
           'UN'
         )
    FROM public.products p
   WHERE p.id = si.product_id
     AND (si.product_name_snapshot IS NULL OR si.unit_snapshot IS NULL);

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'sales' AND column_name = 'operator_id'
  ) THEN
    UPDATE public.sales s
       SET operator_name_snapshot = COALESCE(
             s.operator_name_snapshot,
             to_jsonb(u) ->> 'full_name',
             to_jsonb(u) ->> 'name',
             to_jsonb(u) ->> 'email'
           )
      FROM public.user_profiles u
     WHERE u.id = s.operator_id
       AND s.operator_name_snapshot IS NULL;
  END IF;
END $$;
-- 4. Trigger de captura automática e imutabilidade dos snapshots em `sale_items`
CREATE OR REPLACE FUNCTION public.capture_and_protect_sale_item_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_prod jsonb;
  v_cost numeric(14,4);
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT to_jsonb(p) INTO v_prod
      FROM public.products p
     WHERE p.id = NEW.product_id;

    IF v_prod IS NOT NULL THEN
      IF NEW.product_name_snapshot IS NULL OR trim(NEW.product_name_snapshot) = '' THEN
        NEW.product_name_snapshot := COALESCE(v_prod ->> 'name', 'Produto');
      END IF;

      IF NEW.unit_snapshot IS NULL OR trim(NEW.unit_snapshot) = '' THEN
        NEW.unit_snapshot := COALESCE(v_prod ->> 'unit', v_prod ->> 'unit_measure', 'UN');
      END IF;

      -- Captura o custo vigente no momento exato da venda (custo histórico real)
      IF NEW.cost_price IS NULL THEN
        v_cost := COALESCE(
          NULLIF(v_prod ->> 'cost_price', '')::numeric,
          NULLIF(v_prod ->> 'average_cost', '')::numeric,
          NULLIF(v_prod ->> 'cost', '')::numeric
        );

        IF v_cost IS NOT NULL THEN
          NEW.cost_price := ROUND(v_cost, 4);
          NEW.cost_source := 'historical';
          NEW.cost_is_estimated := false;
        ELSE
          NEW.cost_price := NULL;
          NEW.cost_source := 'unavailable';
          NEW.cost_is_estimated := false;
        END IF;
      ELSE
        NEW.cost_price := ROUND(NEW.cost_price, 4);
        IF NEW.cost_source NOT IN ('historical', 'estimated_current', 'unavailable') THEN
          NEW.cost_source := 'historical';
        END IF;
        NEW.cost_is_estimated := (NEW.cost_source = 'estimated_current');
      END IF;

      -- Snapshot tributário vigente no momento da venda
      IF NEW.tax_snapshot IS NULL OR NEW.tax_snapshot = '{}'::jsonb THEN
        NEW.tax_snapshot := jsonb_strip_nulls(jsonb_build_object(
          'ncm', v_prod -> 'ncm',
          'cest', v_prod -> 'cest',
          'cfop', v_prod -> 'cfop',
          'csosn', v_prod -> 'csosn',
          'cst', v_prod -> 'cst',
          'icms_rate', v_prod -> 'icms_rate',
          'pis_rate', v_prod -> 'pis_rate',
          'cofins_rate', v_prod -> 'cofins_rate',
          'ipi_rate', v_prod -> 'ipi_rate',
          'ibs_rate', v_prod -> 'ibs_rate',
          'cbs_rate', v_prod -> 'cbs_rate'
        ));
      END IF;
    ELSE
      NEW.product_name_snapshot := COALESCE(NULLIF(trim(NEW.product_name_snapshot), ''), 'Produto removido');
      NEW.unit_snapshot := COALESCE(NULLIF(trim(NEW.unit_snapshot), ''), 'UN');
      IF NEW.cost_price IS NULL THEN
        NEW.cost_source := 'unavailable';
        NEW.cost_is_estimated := false;
      END IF;
    END IF;

    RETURN NEW;
  END IF;

  -- Proteção contra alteração retroativa de histórico em UPDATE
  IF TG_OP = 'UPDATE' THEN
    NEW.product_name_snapshot := OLD.product_name_snapshot;
    NEW.unit_snapshot := OLD.unit_snapshot;
    NEW.unit_price := OLD.unit_price;
    NEW.cost_price := OLD.cost_price;
    NEW.cost_source := OLD.cost_source;
    NEW.cost_is_estimated := OLD.cost_is_estimated;
    NEW.tax_snapshot := OLD.tax_snapshot;
  END IF;

  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_capture_and_protect_sale_item_snapshot ON public.sale_items;
CREATE TRIGGER trg_capture_and_protect_sale_item_snapshot
  BEFORE INSERT OR UPDATE ON public.sale_items
  FOR EACH ROW EXECUTE FUNCTION public.capture_and_protect_sale_item_snapshot();

-- 5. Trigger de captura e proteção do operador em `sales` + sincronização das formas de pagamento
CREATE OR REPLACE FUNCTION public.capture_and_protect_sale_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_row jsonb := to_jsonb(NEW);
  v_op_id uuid;
  v_op jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF (v_row ? 'operator_id') AND (v_row ->> 'operator_id') IS NOT NULL
       AND (NEW.operator_name_snapshot IS NULL OR trim(NEW.operator_name_snapshot) = '') THEN
      v_op_id := (v_row ->> 'operator_id')::uuid;
      SELECT to_jsonb(u) INTO v_op
        FROM public.user_profiles u
       WHERE u.id = v_op_id;

      IF v_op IS NOT NULL THEN
        NEW.operator_name_snapshot := COALESCE(
          v_op ->> 'full_name',
          v_op ->> 'name',
          v_op ->> 'email',
          v_op_id::text
        );
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.operator_name_snapshot IS NOT NULL THEN
    NEW.operator_name_snapshot := OLD.operator_name_snapshot;
  END IF;

  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_capture_and_protect_sale_snapshot ON public.sales;
CREATE TRIGGER trg_capture_and_protect_sale_snapshot
  BEFORE INSERT OR UPDATE ON public.sales
  FOR EACH ROW EXECUTE FUNCTION public.capture_and_protect_sale_snapshot();

-- Mantém `sales.payment_methods_snapshot` atualizado conforme os pagamentos são registrados
CREATE OR REPLACE FUNCTION public.sync_sale_payment_methods_snapshot()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_sale_id uuid := COALESCE(NEW.sale_id, OLD.sale_id);
BEGIN
  UPDATE public.sales s
     SET payment_methods_snapshot = COALESCE((
       SELECT jsonb_agg(
         jsonb_strip_nulls(jsonb_build_object(
           'payment_id', sp.id,
           'method', to_jsonb(sp) ->> 'payment_method',
           'amount', sp.amount,
           'installments', to_jsonb(sp) -> 'installments'
         ))
         ORDER BY sp.created_at, sp.id
       )
       FROM public.sale_payments sp
       WHERE sp.sale_id = v_sale_id
     ), '[]'::jsonb)
   WHERE s.id = v_sale_id;

  RETURN COALESCE(NEW, OLD);
END;
$fn$;

DROP TRIGGER IF EXISTS trg_sync_sale_payment_methods_snapshot ON public.sale_payments;
CREATE TRIGGER trg_sync_sale_payment_methods_snapshot
  AFTER INSERT OR UPDATE OR DELETE ON public.sale_payments
  FOR EACH ROW EXECUTE FUNCTION public.sync_sale_payment_methods_snapshot();
