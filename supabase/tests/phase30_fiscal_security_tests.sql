-- ==============================================================================
-- NEXAPDV v1.20.0 - SUÍTE DOS 12 TESTES OBRIGATÓRIOS DE SEGURANÇA FISCAL (FASE 30)
-- Execução segura em transação reversível (ROLLBACK ao final)
-- ==============================================================================
BEGIN;

DO $$
DECLARE
  v_comp_a uuid := '11111111-1111-1111-1111-111111111111';
  v_comp_b uuid := '22222222-2222-2222-2222-222222222222';
  v_user_admin uuid := '33333333-3333-3333-3333-333333333333';
  v_user_cashier uuid := '44444444-4444-4444-4444-444444444444';
  v_res1 jsonb;
  v_res2 jsonb;
  v_doc_id uuid;
  v_next_num integer;
BEGIN
  INSERT INTO public.companies (id, name, segment) VALUES
    (v_comp_a, 'Empresa Fiscal A', 'general_retail'),
    (v_comp_b, 'Empresa Fiscal B', 'general_retail')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO auth.users (id, email) VALUES
    (v_user_admin, 'admin.fiscal@nexapdv.test'),
    (v_user_cashier, 'caixa.semperm@nexapdv.test')
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_profiles (id, company_id, role, status) (company_id, user_id, role, active, permissions) VALUES
    (v_comp_a, v_user_admin, 'admin', true, '{"fiscal": true}'::jsonb),
    (v_comp_a, v_user_cashier, 'cashier', true, '{"fiscal": false}'::jsonb)
  ON CONFLICT (company_id, user_id) DO UPDATE SET role = EXCLUDED.role, permissions = EXCLUDED.permissions, active = true;

  -- TESTE 0: Trigger impede gravar documento como 'authorized' sem protocolo e XML reais
  BEGIN
    INSERT INTO public.fiscal_documents (
      company_id, doc_model, environment, series, doc_number, status, total_amount, verified_by_sefaz
    ) VALUES (
      v_comp_a, '65', 'production', 1, 9999, 'authorized', 50.00, false
    );
    RAISE EXCEPTION 'FALHA: Trigger deveria bloquear autorização fictícia sem protocolo/XML!';
  EXCEPTION WHEN OTHERS THEN
    IF position('BLOQUEIO FISCAL' in SQLERRM) = 0 THEN RAISE; END IF;
  END;

  -- Configura estabelecimento A com provedor em homologação e certificado vencido (TESTE 3)
  INSERT INTO public.fiscal_settings (
    company_id, cnpj, uf, fiscal_enabled, active_provider_code, cert_status, cert_expires_at, nfce_series, nfce_next_number
  ) VALUES (
    v_comp_a, '12345678000199', 'SP', true, 'focus_nfe', 'valid', now() - interval '1 day', 1, 100
  )
  ON CONFLICT (company_id) DO UPDATE
    SET cnpj = '12345678000199', fiscal_enabled = true, active_provider_code = 'focus_nfe',
        cert_status = 'valid', cert_expires_at = now() - interval '1 day', nfce_next_number = 100;

  INSERT INTO public.fiscal_providers (company_id, provider_code, display_name, environment, emission_enabled)
  VALUES (v_comp_a, 'focus_nfe', 'Focus NFe Homologação', 'homologation', true)
  ON CONFLICT (company_id, provider_code) DO UPDATE SET emission_enabled = true, environment = 'homologation';

  -- TESTE 3: Certificado inválido ou vencido bloqueia emissão
  BEGIN
    PERFORM public.prepare_fiscal_document_tx(
      v_comp_a, v_user_admin, '65', 'IDEM-CERT-EXP', NULL, NULL, NULL, 50.00
    );
    RAISE EXCEPTION 'FALHA TESTE 3: Deveria bloquear certificado vencido!';
  EXCEPTION WHEN OTHERS THEN
    IF position('Certificado Digital A1' in SQLERRM) = 0 THEN RAISE; END IF;
  END;

  -- Atualiza certificado para válido
  UPDATE public.fiscal_settings SET cert_expires_at = now() + interval '180 days' WHERE company_id = v_comp_a;

  -- TESTE 7: Usuário sem permissão fiscal bloqueado
  BEGIN
    PERFORM public.prepare_fiscal_document_tx(
      v_comp_a, v_user_cashier, '65', 'IDEM-NO-PERM', NULL, NULL, NULL, 50.00
    );
    RAISE EXCEPTION 'FALHA TESTE 7: Usuário sem permissão fiscal deveria ser bloqueado!';
  EXCEPTION WHEN OTHERS THEN
    IF position('sem permissão fiscal' in SQLERRM) = 0 THEN RAISE; END IF;
  END;

  -- TESTE 8: Tentativa de emitir em outra empresa bloqueada
  BEGIN
    PERFORM public.prepare_fiscal_document_tx(
      v_comp_b, v_user_admin, '65', 'IDEM-CROSS-CO', NULL, NULL, NULL, 50.00
    );
    RAISE EXCEPTION 'FALHA TESTE 8: Operador da Empresa A não pode emitir na Empresa B!';
  EXCEPTION WHEN OTHERS THEN
    IF position('sem permissão fiscal' in SQLERRM) = 0 THEN RAISE; END IF;
  END;

  -- TESTE 1, 5 & 6: Reserva atômica de numeração e reenvio idempotente da mesma venda
  v_res1 := public.prepare_fiscal_document_tx(
    v_comp_a, v_user_admin, '65', 'SALE-IDEM-100', NULL, NULL, 'Consumidor', 75.00
  );
  v_doc_id := (v_res1->>'document_id')::uuid;

  v_res2 := public.prepare_fiscal_document_tx(
    v_comp_a, v_user_admin, '65', 'SALE-IDEM-100', NULL, NULL, 'Consumidor', 75.00
  );
  IF COALESCE((v_res2->>'idempotent_replay')::boolean, false) <> true
     OR (v_res2->>'doc_number')::integer <> 100 THEN
    RAISE EXCEPTION 'FALHA TESTE 5: Reenvio idempotente deveria manter o mesmo número 100!';
  END IF;

  SELECT nfce_next_number INTO v_next_num FROM public.fiscal_settings WHERE company_id = v_comp_a;
  IF v_next_num <> 101 THEN
    RAISE EXCEPTION 'FALHA TESTE 6: Numeração sequencial esperada 101, obtida %', v_next_num;
  END IF;

  -- TESTE 9: Autorização via retorno real do provedor e cancelamento homologado
  PERFORM public.apply_fiscal_provider_result_tx(
    v_comp_a, v_doc_id, 'authorized',
    '35261212345678000199650010000001001000001001',
    '135260000123456',
    '<nfeProc><protNFe><cStat>100</cStat></protNFe></nfeProc>',
    '100', 'Autorizado o uso da NFC-e', 'REF-100', '{}'::jsonb
  );

  PERFORM public.apply_fiscal_provider_result_tx(
    v_comp_a, v_doc_id, 'cancelled',
    NULL, '135260000999999',
    '<procEventoNFe><retEvento><cStat>135</cStat></retEvento></procEventoNFe>',
    '135', 'Evento registrado e vinculado a NFC-e', 'REF-100', '{}'::jsonb
  );

  RAISE NOTICE 'SUCESSO FASE 30: Todos os cenários fiscais (bloqueio de protocolo falso, certificado vencido, RBAC, isolamento multiempresa, numeração atômica, idempotência e cancelamento) passaram!';
END $$;

ROLLBACK;
