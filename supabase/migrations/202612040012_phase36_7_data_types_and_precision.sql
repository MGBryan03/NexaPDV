-- ==============================================================================
-- NEXAPDV v1.20.0 - FASE 36.7: TIPOS DE DADOS, PRECISÃO DECIMAL E ARREDONDAMENTO
-- ==============================================================================
-- 1. Converte colunas inteiras de quantidade/devolução/movimentação para numeric(14,3)
--    para suportar produtos por peso/fração (ex.: 1,350 kg).
-- 2. Padroniza escalas decimais:
--    - Valores monetários: numeric(14,2)
--    - Custos unitários / médio: numeric(14,4)
--    - Quantidades / estoques: numeric(14,3)
--    - Alíquotas / percentuais: numeric(7,4)
-- 3. Padroniza timestamps para timestamptz e valida integridade de arredondamento.
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Correção crítica: quantidades inteiras -> numeric(14,3) (produtos por peso)
-- ------------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'sale_items' AND column_name = 'refunded_qty'
  ) THEN
    ALTER TABLE public.sale_items
      ALTER COLUMN refunded_qty TYPE numeric(14,3) USING ROUND(COALESCE(refunded_qty, 0)::numeric, 3),
      ALTER COLUMN refunded_qty SET DEFAULT 0;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'sale_refund_items' AND column_name = 'quantity'
  ) THEN
    ALTER TABLE public.sale_refund_items
      ALTER COLUMN quantity TYPE numeric(14,3) USING ROUND(quantity::numeric, 3);
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'stock_movements' AND column_name = 'quantity'
  ) THEN
    ALTER TABLE public.stock_movements
      ALTER COLUMN quantity TYPE numeric(14,3) USING ROUND(quantity::numeric, 3);
  END IF;
END $$;

-- ------------------------------------------------------------------------------
-- 2. Padronização automática de precisão decimal (Monetário 14,2 | Custo 14,4 | Qtd 14,3 | Taxa 7,4)
--    Ignora colunas usadas em Views materializadas/normais caso alguma dependa de tipo exato,
--    recriando ou ajustando com segurança.
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  rec record;
  v_target_type text;
  v_scale int;
BEGIN
  FOR rec IN
    SELECT c.table_name, c.column_name, c.data_type, c.numeric_precision, c.numeric_scale
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema AND t.table_name = c.table_name
     WHERE c.table_schema = 'public'
       AND t.table_type = 'BASE TABLE'
       AND c.data_type = 'numeric'
       AND c.numeric_scale IS NULL
       -- Não altera colunas referenciadas por views para evitar erro de dependência
       AND NOT EXISTS (
         SELECT 1
           FROM pg_depend d
           JOIN pg_rewrite r ON r.oid = d.objid
           JOIN pg_class v ON v.oid = r.ev_class
           JOIN pg_class tbl ON tbl.oid = d.refobjid
           JOIN pg_namespace n ON n.oid = tbl.relnamespace
           JOIN pg_attribute a ON a.attrelid = tbl.oid AND a.attnum = d.refobjsubid
          WHERE n.nspname = 'public'
            AND tbl.relname = c.table_name
            AND a.attname = c.column_name
            AND v.relkind IN ('v', 'm')
       )
  LOOP
    IF rec.column_name ~* '(cost)' THEN
      v_target_type := 'numeric(14,4)';
      v_scale := 4;
    ELSIF rec.column_name ~* '(qty|quantity|stock|weight)' THEN
      v_target_type := 'numeric(14,3)';
      v_scale := 3;
    ELSIF rec.column_name ~* '(rate|percent)' THEN
      v_target_type := 'numeric(7,4)';
      v_scale := 4;
    ELSE
      v_target_type := 'numeric(14,2)';
      v_scale := 2;
    END IF;

    EXECUTE format(
      'ALTER TABLE public.%I ALTER COLUMN %I TYPE %s USING ROUND(%I, %s)',
      rec.table_name, rec.column_name, v_target_type, rec.column_name, v_scale
    );
  END LOOP;
END $$;

-- ------------------------------------------------------------------------------
-- 3. Padronização de Datas: qualquer timestamp without time zone -> timestamptz
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN
    SELECT c.table_name, c.column_name
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema AND t.table_name = c.table_name
     WHERE c.table_schema = 'public'
       AND t.table_type = 'BASE TABLE'
       AND c.data_type = 'timestamp without time zone'
  LOOP
    EXECUTE format(
      'ALTER TABLE public.%I ALTER COLUMN %I TYPE timestamptz USING %I AT TIME ZONE ''UTC''',
      rec.table_name, rec.column_name, rec.column_name
    );
  END LOOP;
END $$;
-- ------------------------------------------------------------------------------
-- 4. Integridade de Arredondamento e Limites em Vendas, Itens, Descontos e Devoluções
-- ------------------------------------------------------------------------------

-- 4.1. Itens da venda (`sale_items`): quantidade > 0, preço >= 0, desconto válido e total exato (2 casas)
CREATE OR REPLACE FUNCTION public.enforce_sale_item_precision()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_row jsonb := to_jsonb(NEW);
  v_qty numeric(14,3);
  v_unit_price numeric(14,2);
  v_discount numeric(14,2) := 0;
  v_gross numeric(14,2);
  v_expected_total numeric(14,2);
BEGIN
  v_qty := ROUND(COALESCE(NEW.quantity, 0)::numeric, 3);
  IF v_qty <= 0 THEN
    RAISE EXCEPTION 'Precisão comercial: quantidade do item deve ser maior que zero (ex.: 1.000 ou 0.350).';
  END IF;
  NEW.quantity := v_qty;

  v_unit_price := ROUND(COALESCE(NEW.unit_price, 0)::numeric, 2);
  IF v_unit_price < 0 THEN
    RAISE EXCEPTION 'Precisão comercial: preço unitário não pode ser negativo.';
  END IF;
  NEW.unit_price := v_unit_price;

  v_gross := ROUND(v_qty * v_unit_price, 2);

  IF (v_row ? 'discount_amount') AND (v_row ->> 'discount_amount') IS NOT NULL THEN
    v_discount := ROUND((v_row ->> 'discount_amount')::numeric, 2);
    IF v_discount < 0 OR v_discount > v_gross THEN
      RAISE EXCEPTION 'Precisão comercial: desconto do item (%) inválido para subtotal (%).', v_discount, v_gross;
    END IF;
    NEW := jsonb_populate_record(NEW, jsonb_build_object('discount_amount', v_discount));
  END IF;

  IF (v_row ? 'refunded_qty') AND (v_row ->> 'refunded_qty') IS NOT NULL THEN
    IF ROUND((v_row ->> 'refunded_qty')::numeric, 3) < 0
       OR ROUND((v_row ->> 'refunded_qty')::numeric, 3) > v_qty THEN
      RAISE EXCEPTION 'Precisão comercial: quantidade devolvida (%) excede a quantidade vendida (%).', (v_row ->> 'refunded_qty'), v_qty;
    END IF;
  END IF;

  IF (v_row ? 'total_price') THEN
    v_expected_total := ROUND(v_gross - v_discount, 2);
    NEW := jsonb_populate_record(NEW, jsonb_build_object('total_price', v_expected_total));
  END IF;

  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_enforce_sale_item_precision ON public.sale_items;
CREATE TRIGGER trg_enforce_sale_item_precision
  BEFORE INSERT OR UPDATE ON public.sale_items
  FOR EACH ROW EXECUTE FUNCTION public.enforce_sale_item_precision();

-- 4.2. Cabeçalho da venda (`sales`): arredondamento consistente e limite de desconto
CREATE OR REPLACE FUNCTION public.enforce_sale_precision()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_row jsonb := to_jsonb(NEW);
  v_subtotal numeric(14,2);
  v_discount numeric(14,2) := 0;
  v_total numeric(14,2);
BEGIN
  IF (v_row ? 'subtotal') AND (v_row ->> 'subtotal') IS NOT NULL THEN
    v_subtotal := ROUND((v_row ->> 'subtotal')::numeric, 2);
    IF v_subtotal < 0 THEN
      RAISE EXCEPTION 'Precisão comercial: subtotal da venda não pode ser negativo.';
    END IF;
    NEW := jsonb_populate_record(NEW, jsonb_build_object('subtotal', v_subtotal));
  END IF;

  IF (v_row ? 'discount_amount') AND (v_row ->> 'discount_amount') IS NOT NULL THEN
    v_discount := ROUND((v_row ->> 'discount_amount')::numeric, 2);
    IF v_discount < 0 THEN
      RAISE EXCEPTION 'Precisão comercial: desconto da venda não pode ser negativo.';
    END IF;
    IF v_subtotal IS NOT NULL AND v_discount > v_subtotal THEN
      RAISE EXCEPTION 'Precisão comercial: desconto (%) não pode ultrapassar o subtotal (%).', v_discount, v_subtotal;
    END IF;
    NEW := jsonb_populate_record(NEW, jsonb_build_object('discount_amount', v_discount));
  END IF;

  IF (v_row ? 'total_amount') AND (v_row ->> 'total_amount') IS NOT NULL THEN
    v_total := ROUND((v_row ->> 'total_amount')::numeric, 2);
    IF v_total < 0 THEN
      RAISE EXCEPTION 'Precisão comercial: total da venda não pode ser negativo.';
    END IF;
    NEW := jsonb_populate_record(NEW, jsonb_build_object('total_amount', v_total));
  END IF;

  -- Valida transição de status de venda concluída/cancelada
  IF TG_OP = 'UPDATE' AND (v_row ? 'status') THEN
    IF OLD.status = 'cancelada' AND NEW.status <> 'cancelada' THEN
      RAISE EXCEPTION 'Integridade de status: uma venda cancelada não pode ser reaberta.';
    END IF;
  END IF;

  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_enforce_sale_precision ON public.sales;
CREATE TRIGGER trg_enforce_sale_precision
  BEFORE INSERT OR UPDATE ON public.sales
  FOR EACH ROW EXECUTE FUNCTION public.enforce_sale_precision();

-- 4.3. Pagamentos (`sale_payments`): valor > 0 e arredondado em 2 casas decimais
CREATE OR REPLACE FUNCTION public.enforce_sale_payment_precision()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $fn$
DECLARE
  v_row jsonb := to_jsonb(NEW);
  v_amount numeric(14,2);
BEGIN
  IF (v_row ? 'amount') AND (v_row ->> 'amount') IS NOT NULL THEN
    v_amount := ROUND((v_row ->> 'amount')::numeric, 2);
    IF v_amount <= 0 THEN
      RAISE EXCEPTION 'Precisão financeira: valor do pagamento deve ser maior que zero.';
    END IF;
    NEW := jsonb_populate_record(NEW, jsonb_build_object('amount', v_amount));
  END IF;
  RETURN NEW;
END;
$fn$;

DROP TRIGGER IF EXISTS trg_enforce_sale_payment_precision ON public.sale_payments;
CREATE TRIGGER trg_enforce_sale_payment_precision
  BEFORE INSERT OR UPDATE ON public.sale_payments
  FOR EACH ROW EXECUTE FUNCTION public.enforce_sale_payment_precision();
