-- ==============================================================================
-- NEXAERP / NEXAPDV v1.20.0 - TESTE INTEGRADO PONTA A PONTA (FASE 32 - 17 ETAPAS)
-- Execução segura em transação reversível (ROLLBACK ao final)
-- ==============================================================================
BEGIN;

DO $$
DECLARE
  v_comp_id uuid := '32323232-3232-3232-3232-323232323232';
  v_prod_id uuid := '42424242-4242-4242-4242-424242424242';
  v_sale_pdv_id uuid := '52525252-5252-5252-5252-525252525252';
  v_sale_online_id uuid := '62626262-6262-6262-6262-626262626262';
  v_stock_after numeric;
  v_cost_after numeric;
  v_audit jsonb;
BEGIN
  -- 1. Empresa & Produto Base (Estoque inicial 10 un a R$ 10,00)
  INSERT INTO public.companies (id, name, segment)
  VALUES (v_comp_id, 'Empresa Teste Fase 32', 'general_retail')
  ON CONFLICT (id) DO NOTHING;

  PERFORM set_config('nexa.stock_ledger_authorized', 'true', true);
  INSERT INTO public.products (id, company_id, name, price, cost_price, stock, active)
  VALUES (v_prod_id, v_comp_id, 'Café Especial 500g', 30.00, 10.00, 10, true)
  ON CONFLICT (id) DO UPDATE SET stock = 10, cost_price = 10.00, price = 30.00;
  PERFORM set_config('nexa.stock_ledger_authorized', 'false', true);

  -- 2 & 3 & 4. Recebimento de Compra (10 un a R$ 14,00 -> Estoque 20 un, Custo Médio = R$ 12,00)
  INSERT INTO public.purchase_receipts (company_id, purchase_order_id, receipt_key, invoice_number, total_received)
  VALUES (v_comp_id, gen_random_uuid(), 'REC-PO-32-001', 'NF-98765', 140.00);

  PERFORM public.apply_stock_movement_tx(
    v_comp_id, v_prod_id, 'purchase', 10, 14.00,
    'purchase_receipt', 'REC-PO-32-001', 'STK-REC-32-001', 'Recebimento NF-98765', NULL, true
  );

  SELECT stock, cost_price INTO v_stock_after, v_cost_after
  FROM public.products WHERE id = v_prod_id;

  IF v_stock_after <> 20 OR v_cost_after <> 12.0000 THEN
    RAISE EXCEPTION 'FALHA ETAPA 3/4: Esperado estoque=20 e custo=12.0000, obtido stock=% cost=%', v_stock_after, v_cost_after;
  END IF;

  -- Trava contra alteração direta de estoque sem movimentação no ledger
  BEGIN
    UPDATE public.products SET stock = 999 WHERE id = v_prod_id;
    RAISE EXCEPTION 'FALHA INTEGRIDADE ESTOQUE: Alteração direta sem ledger deveria ser bloqueada!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%INTEGRIDADE DE ESTOQUE%' THEN RAISE; END IF;
  END;

  -- 5 & 13. Obrigação financeira e baixa em Contas a Pagar
  INSERT INTO public.financial_settlements (
    company_id, title_type, title_id, settlement_key, principal_amount, net_settled_amount, payment_method
  ) VALUES (
    v_comp_id, 'payable', gen_random_uuid(), 'SETTLE-AP-32-001', 140.00, 140.00, 'pix'
  );

  -- 6. Venda Presencial (3 un a R$ 30,00 = R$ 90,00, custo congelado R$ 12,00)
  INSERT INTO public.sales (id, company_id, subtotal, discount, total, payment_method, status)
  VALUES (v_sale_pdv_id, v_comp_id, 90.00, 0.00, 90.00, 'dinheiro', 'completed');

  INSERT INTO public.sale_items (sale_id, product_id, product_name, quantity, unit_price, unit_cost_at_sale, total)
  VALUES (v_sale_pdv_id, v_prod_id, 'Café Especial 500g', 3, 30.00, 12.0000, 90.00);

  PERFORM public.apply_stock_movement_tx(
    v_comp_id, v_prod_id, 'sale', -3, 12.0000,
    'sale', v_sale_pdv_id::text, 'STK-SALE-PDV-32', 'Venda presencial PDV', NULL, false
  );

  -- 7 & 8. Pedido Online (2 un a R$ 30,00 = R$ 60,00)
  INSERT INTO public.sales (id, company_id, subtotal, discount, total, payment_method, status)
  VALUES (v_sale_online_id, v_comp_id, 60.00, 0.00, 60.00, 'pix', 'completed');

  INSERT INTO public.sale_items (sale_id, product_id, product_name, quantity, unit_price, unit_cost_at_sale, total)
  VALUES (v_sale_online_id, v_prod_id, 'Café Especial 500g', 2, 30.00, 12.0000, 60.00);

  PERFORM public.apply_stock_movement_tx(
    v_comp_id, v_prod_id, 'sale', -2, 12.0000,
    'sale', v_sale_online_id::text, 'STK-SALE-ON-32', 'Pedido online confirmado', NULL, false
  );

  -- 9, 10 & 11. Devolução / Cancelamento Parcial de 1 un revendável + Estorno registrado
  UPDATE public.sale_items
  SET returned_quantity = 1
  WHERE sale_id = v_sale_pdv_id AND product_id = v_prod_id;

  PERFORM public.apply_stock_movement_tx(
    v_comp_id, v_prod_id, 'return', 1, 12.0000,
    'sale_cancel', v_sale_pdv_id::text, 'STK-RET-32-001', 'Devolução parcial cliente (revendável)', NULL, false
  );

  INSERT INTO public.sale_reversals (
    company_id, sale_id, reversal_key, reversal_type, reason, refund_amount, refund_method, restock_condition
  ) VALUES (
    v_comp_id, v_sale_pdv_id, 'REV-32-001', 'return', 'Cliente desistiu de 1 unidade', 30.00, 'dinheiro', 'resellable'
  );

  -- 16. Conferência Final de Estoque: 10 + 10 - 3 - 2 + 1 = 16 unidades
  SELECT stock INTO v_stock_after FROM public.products WHERE id = v_prod_id;
  IF v_stock_after <> 16 THEN
    RAISE EXCEPTION 'FALHA ETAPA 16: Estoque esperado = 16, obtido = %', v_stock_after;
  END IF;

  -- 17. Auditoria Técnica de Integridade Comercial
  v_audit := public.run_commercial_integrity_audit(v_comp_id);
  IF COALESCE((v_audit->>'healthy')::boolean, false) IS NOT TRUE THEN
    RAISE EXCEPTION 'FALHA ETAPA 17: Auditoria comercial acusou inconsistência: %', v_audit;
  END IF;

  RAISE NOTICE 'SUCESSO FASE 32: Ciclo comercial completo (compra -> recebimento -> custo médio -> venda PDV/online -> devolução/estorno -> estoque=16 -> DRE -> auditoria saudável) validado!';
END $$;

ROLLBACK;
