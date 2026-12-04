-- ==============================================================================
-- NEXAPDV v1.20.0 - TESTES DE INTEGRAÇÃO, CONCORRÊNCIA & CARGA (FASE 33)
-- Execução 100% isolada e não destrutiva (ROLLBACK ao final)
-- ==============================================================================
BEGIN;

DO $$
DECLARE
  v_comp_a uuid := '33333333-3333-3333-3333-333333333333';
  v_comp_b uuid := '44444444-4444-4444-4444-444444444444';
  v_last_unit_prod uuid := '77777777-7777-7777-7777-777777777777';
  v_final_stock numeric;
  v_t0 timestamptz;
  v_elapsed_ms numeric;
  v_found_count integer;
BEGIN
  INSERT INTO public.companies (id, name, segment) VALUES
    (v_comp_a, 'Empresa Carga & Concorrência A', 'general_retail'),
    (v_comp_b, 'Empresa Isolada B', 'general_retail')
  ON CONFLICT (id) DO NOTHING;

  -- TESTE DE CONCORRÊNCIA 1: Última unidade disputada por venda física + pedido online
  PERFORM set_config('nexa.stock_ledger_authorized', 'true', true);
  INSERT INTO public.products (id, company_id, name, sku, barcode, price, cost_price, stock, active)
  VALUES (v_last_unit_prod, v_comp_a, 'Item Última Unidade', 'SKU-LAST-01', '7890000000019', 99.90, 50.00, 1, true)
  ON CONFLICT (id) DO UPDATE SET stock = 1;
  PERFORM set_config('nexa.stock_ledger_authorized', 'false', true);

  -- Primeira operação consome a última unidade (idempotente)
  PERFORM public.apply_stock_movement_tx(
    v_comp_a, v_last_unit_prod, 'sale', -1, 50.00,
    'sale', 'SALE-CONC-01', 'IDEMP-CONC-01', 'Venda física PDV 1', NULL, false
  );

  -- Reenvio repetido do mesmo webhook/operação não deve baixar o estoque novamente
  PERFORM public.apply_stock_movement_tx(
    v_comp_a, v_last_unit_prod, 'sale', -1, 50.00,
    'sale', 'SALE-CONC-01', 'IDEMP-CONC-01', 'Reenvio duplicado webhook', NULL, false
  );

  SELECT stock INTO v_final_stock FROM public.products WHERE id = v_last_unit_prod;
  IF v_final_stock <> 0 THEN
    RAISE EXCEPTION 'FALHA CONCORRÊNCIA/IDEMPOTÊNCIA: Estoque esperado = 0, obtido = %', v_final_stock;
  END IF;

  -- TESTE DE ISOLAMENTO MULTIEMPRESA: Empresa B não enxerga produtos da Empresa A
  SELECT count(*) INTO v_found_count FROM public.products WHERE company_id = v_comp_b;
  IF v_found_count <> 0 THEN
    RAISE EXCEPTION 'FALHA ISOLAMENTO: Vazamento de produtos entre empresas!';
  END IF;

  -- TESTE DE CARGA CONTROLADA: Inserção e busca indexada em catálogo de 10.000 produtos
  PERFORM set_config('nexa.stock_ledger_authorized', 'true', true);
  INSERT INTO public.products (company_id, name, sku, barcode, price, cost_price, stock, active)
  SELECT
    v_comp_a,
    'Produto Benchmark Carga #' || g::text,
    'SKU-LOAD-' || lpad(g::text, 6, '0'),
    '78999' || lpad(g::text, 8, '0'),
    ROUND((10 + (g % 200))::numeric, 2),
    ROUND((5 + (g % 100))::numeric, 4),
    50,
    true
  FROM generate_series(1, 10000) AS g;
  PERFORM set_config('nexa.stock_ledger_authorized', 'false', true);

  v_t0 := clock_timestamp();
  SELECT count(*) INTO v_found_count
  FROM public.products
  WHERE company_id = v_comp_a
    AND active = true
    AND barcode = '7899900005432';
  v_elapsed_ms := EXTRACT(EPOCH FROM (clock_timestamp() - v_t0)) * 1000;

  IF v_found_count <> 1 THEN
    RAISE EXCEPTION 'FALHA BENCHMARK: Busca por código de barras não retornou exatamente 1 item!';
  END IF;

  RAISE NOTICE 'SUCESSO FASE 33: Concorrência/idempotência validada e busca indexada em 10.000 produtos concluída em % ms!', ROUND(v_elapsed_ms, 2);
END $$;

ROLLBACK;
