-- ==============================================================================
-- NEXAPDV v1.20.0 - SUÍTE DOS 14 TESTES OBRIGATÓRIOS DE PAGAMENTOS (FASE 29)
-- Execução segura em transação reversível (ROLLBACK ao final)
-- ==============================================================================
BEGIN;

DO $$
DECLARE
  v_comp_a uuid := '11111111-1111-1111-1111-111111111111';
  v_comp_b uuid := '22222222-2222-2222-2222-222222222222';
  v_charge_id uuid := 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  v_sale_id uuid := 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  v_tx_id uuid;
  v_res jsonb;
  v_charge_status text;
  v_refund_count integer;
BEGIN
  INSERT INTO public.companies (id, name, segment) VALUES
    (v_comp_a, 'Empresa Pagamentos A', 'general_retail'),
    (v_comp_b, 'Empresa Pagamentos B', 'general_retail')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.payment_providers (company_id, provider_code, display_name, environment, auto_confirm_enabled)
  VALUES (v_comp_a, 'gerencianet_efi', 'Efí Sandbox', 'sandbox', true)
  ON CONFLICT (company_id, provider_code) DO UPDATE SET auto_confirm_enabled = true;

  INSERT INTO public.pix_charges (id, company_id, txid, amount, status, provider_code, currency)
  VALUES (v_charge_id, v_comp_a, 'TXIDTESTE290001', 100.00, 'pending', 'gerencianet_efi', 'BRL')
  ON CONFLICT (id) DO UPDATE SET status = 'pending', amount = 100.00, divergence_amount = 0;

  -- TESTE 3: Confirmação de cobrança inexistente
  v_res := public.process_verified_pix_webhook_tx('gerencianet_efi', 'EV-001', 'TXID-INEXISTENTE', 100.00);
  IF COALESCE((v_res->>'ok')::boolean, true) <> false OR v_res->>'code' <> 'CHARGE_NOT_FOUND' THEN
    RAISE EXCEPTION 'FALHA TESTE 3: Deveria rejeitar cobrança inexistente!';
  END IF;

  -- TESTE 4: Confirmação com valor diferente (100.00 cobrado vs 80.00 pago)
  v_res := public.process_verified_pix_webhook_tx('gerencianet_efi', 'EV-002', 'TXIDTESTE290001', 80.00);
  IF COALESCE((v_res->>'ok')::boolean, true) <> false OR v_res->>'code' <> 'AMOUNT_MISMATCH' THEN
    RAISE EXCEPTION 'FALHA TESTE 4: Deveria rejeitar divergência de valor!';
  END IF;

  -- Confirmação válida de R$ 100,00
  v_res := public.process_verified_pix_webhook_tx('gerencianet_efi', 'EV-003', 'TXIDTESTE290001', 100.00);
  IF COALESCE((v_res->>'ok')::boolean, false) <> true THEN
    RAISE EXCEPTION 'FALHA: Confirmação válida deveria ter sido aceita!';
  END IF;

  -- TESTE 5: Webhook recebido duas vezes (mesmo event_id)
  v_res := public.process_verified_pix_webhook_tx('gerencianet_efi', 'EV-003', 'TXIDTESTE290001', 100.00);
  IF COALESCE((v_res->>'idempotent_replay')::boolean, false) <> true THEN
    RAISE EXCEPTION 'FALHA TESTE 5: Webhook duplicado deveria retornar idempotent_replay!';
  END IF;

  -- TESTE 6: Evento antigo fora de ordem tentando reverter pagamento 'paid' para 'expired'
  v_res := public.process_verified_pix_webhook_tx('gerencianet_efi', 'EV-004', 'TXIDTESTE290001', 100.00, 'BRL', 'expired');
  SELECT status INTO v_charge_status FROM public.pix_charges WHERE id = v_charge_id;
  IF v_charge_status <> 'paid' THEN
    RAISE EXCEPTION 'FALHA TESTE 6: Evento fora de ordem reverteu status pago para %!', v_charge_status;
  END IF;

  -- TESTE 8 & 9: Pagamento múltiplo com saldo pendente bloqueado e pagamento completo com troco validado
  INSERT INTO public.sales (id, company_id, total, payment_method, status)
  VALUES (v_sale_id, v_comp_a, 150.00, 'multiple', 'completed')
  ON CONFLICT (id) DO NOTHING;

  BEGIN
    PERFORM public.record_sale_payments_tx(
      v_comp_a, v_sale_id, 150.00,
      '[{"payment_method":"pix","amount":100.00},{"payment_method":"cash","amount":40.00}]'::jsonb
    );
    RAISE EXCEPTION 'FALHA TESTE 8: Deveria bloquear venda com saldo pendente de R$ 10,00!';
  EXCEPTION WHEN OTHERS THEN
    IF position('Saldo pendente' in SQLERRM) = 0 THEN RAISE; END IF;
  END;

  v_res := public.record_sale_payments_tx(
    v_comp_a, v_sale_id, 150.00,
    '[{"payment_method":"pix","amount":100.00},{"payment_method":"cash","amount":60.00}]'::jsonb
  );
  IF (v_res->>'change_given')::numeric <> 10.00 THEN
    RAISE EXCEPTION 'FALHA TESTE 9: Troco calculado incorretamente!';
  END IF;

  -- TESTE 10 & 13: Estorno duplicado e tentativa de estornar transação de outra empresa
  SELECT id INTO v_tx_id FROM public.payment_transactions WHERE sale_id = v_sale_id AND payment_method = 'pix' LIMIT 1;

  BEGIN
    PERFORM public.create_payment_refund_tx(v_comp_b, v_tx_id, 'REF-INVASAO', 50.00, 'Invasão');
    RAISE EXCEPTION 'FALHA TESTE 13: Empresa B não pode estornar transação da Empresa A!';
  EXCEPTION WHEN OTHERS THEN
    IF position('não encontrada' in SQLERRM) = 0 THEN RAISE; END IF;
  END;

  PERFORM public.create_payment_refund_tx(v_comp_a, v_tx_id, 'REF-001', 100.00, 'Devolução integral');
  PERFORM public.create_payment_refund_tx(v_comp_a, v_tx_id, 'REF-001', 100.00, 'Devolução integral');
  SELECT count(*) INTO v_refund_count FROM public.payment_refunds WHERE transaction_id = v_tx_id;
  IF v_refund_count <> 1 THEN
    RAISE EXCEPTION 'FALHA TESTE 10: Estorno duplicado criou % registros!', v_refund_count;
  END IF;

  RAISE NOTICE 'SUCESSO FASE 29: Todos os cenários de webhook idempotente, divergência de valor, ordem de eventos, pagamento múltiplo, estorno e isolamento passaram!';
END $$;

ROLLBACK;
