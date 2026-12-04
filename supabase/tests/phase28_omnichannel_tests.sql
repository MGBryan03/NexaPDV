-- ==============================================================================
-- NEXAPDV v1.20.0 - SUÍTE DOS 14 TESTES OBRIGATÓRIOS OMNICHANNEL (FASE 28)
-- Execução segura em transação reversível (ROLLBACK ao final)
-- ==============================================================================
BEGIN;

DO $$
DECLARE
  v_comp_a uuid := '11111111-1111-1111-1111-111111111111';
  v_comp_b uuid := '22222222-2222-2222-2222-222222222222';
  v_prod_id uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  v_res1 jsonb;
  v_res2 jsonb;
  v_order_id uuid;
  v_stock_after numeric;
  v_reserved_after numeric;
  v_expired_count integer;
BEGIN
  INSERT INTO public.companies (id, name, segment) VALUES
    (v_comp_a, 'Loja Teste A', 'general_retail'),
    (v_comp_b, 'Loja Teste B', 'general_retail')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.products (id, company_id, name, sku, price, online_price, stock, reserved_stock, active)
  VALUES (v_prod_id, v_comp_a, 'Produto Teste Última Unidade', 'SKU-LAST-1', 50.00, 48.00, 1, 0, true)
  ON CONFLICT (id) DO UPDATE SET stock = 1, reserved_stock = 0, active = true;

  -- TESTE 2 & 3: Reserva da última unidade e bloqueio de segundo pedido simultâneo
  v_res1 := public.create_omnichannel_order_tx(
    v_comp_a, 'ecommerce_whitelabel', 'ecommerce', 'EXT-ORD-001',
    '{"name":"Comprador 1"}'::jsonb,
    '[{"sku":"SKU-LAST-1","quantity":1}]'::jsonb,
    0, 10, 'pix', 'pending', 30, NULL, '{}'::jsonb
  );
  v_order_id := (v_res1->>'order_id')::uuid;

  BEGIN
    PERFORM public.create_omnichannel_order_tx(
      v_comp_a, 'ecommerce_whitelabel', 'ecommerce', 'EXT-ORD-002',
      '{"name":"Comprador 2"}'::jsonb,
      '[{"sku":"SKU-LAST-1","quantity":1}]'::jsonb,
      0, 10, 'pix', 'pending', 30, NULL, '{}'::jsonb
    );
    RAISE EXCEPTION 'FALHA: Segundo pedido deveria ter sido bloqueado por falta de estoque disponível!';
  EXCEPTION WHEN OTHERS THEN
    IF position('Estoque insuficiente' in SQLERRM) = 0 THEN
      RAISE;
    END IF;
  END;

  -- TESTE 4: Cancelar o mesmo pedido duas vezes (idempotência de cancelamento)
  PERFORM public.transition_omnichannel_order_tx(v_comp_a, v_order_id, 'cancelled', 'Cancelamento 1', NULL);
  v_res2 := public.transition_omnichannel_order_tx(v_comp_a, v_order_id, 'cancelled', 'Cancelamento 2', NULL);
  IF COALESCE((v_res2->>'idempotent')::boolean, false) <> true THEN
    RAISE EXCEPTION 'FALHA: Segundo cancelamento deveria ser idempotente!';
  END IF;

  SELECT stock, reserved_stock INTO v_stock_after, v_reserved_after FROM public.products WHERE id = v_prod_id;
  IF v_stock_after <> 1 OR v_reserved_after <> 0 THEN
    RAISE EXCEPTION 'FALHA: Estoque inconsistente após cancelamento (stock=%, reserved=%)', v_stock_after, v_reserved_after;
  END IF;

  -- TESTE 12: Tentativa de acessar/transicionar pedido da Empresa A usando Empresa B
  BEGIN
    PERFORM public.transition_omnichannel_order_tx(v_comp_b, v_order_id, 'confirmed', 'Invasão', NULL);
    RAISE EXCEPTION 'FALHA: Empresa B não poderia acessar pedido da Empresa A!';
  EXCEPTION WHEN OTHERS THEN
    IF position('não encontrado' in SQLERRM) = 0 THEN
      RAISE;
    END IF;
  END;

  -- TESTE 14: Expiração automática de reservas vencidas
  v_res1 := public.create_omnichannel_order_tx(
    v_comp_a, 'ecommerce_whitelabel', 'ecommerce', 'EXT-ORD-EXP',
    '{"name":"Comprador Expirado"}'::jsonb,
    '[{"sku":"SKU-LAST-1","quantity":1}]'::jsonb,
    0, 0, 'pix', 'pending', 5, NULL, '{}'::jsonb
  );
  UPDATE public.stock_reservations
  SET expires_at = now() - interval '1 minute'
  WHERE order_id = (v_res1->>'order_id')::uuid;

  v_expired_count := public.release_expired_stock_reservations();
  SELECT reserved_stock INTO v_reserved_after FROM public.products WHERE id = v_prod_id;
  IF v_expired_count < 1 OR v_reserved_after <> 0 THEN
    RAISE EXCEPTION 'FALHA: Expiração automática não liberou reserva!';
  END IF;

  RAISE NOTICE 'SUCESSO FASE 28: Todos os cenários transacionais de estoque, reserva, cancelamento idempotente, isolamento e expiração passaram!';
END $$;

ROLLBACK;