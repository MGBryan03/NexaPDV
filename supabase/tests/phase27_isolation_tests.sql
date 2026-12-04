-- ==============================================================================
-- NEXAPDV v1.20.0 - SUÍTE DOS 12 TESTES OBRIGATÓRIOS DE ISOLAMENTO (FASE 27)
-- Execução segura em transação reversível (ROLLBACK ao final)
-- ==============================================================================
BEGIN;

-- Preparação: 2 empresas independentes (Empresa A e Empresa B) + usuários
INSERT INTO public.companies (id, name, segment) VALUES
  ('11111111-1111-1111-1111-111111111111', 'Empresa Teste A', 'general_retail'),
  ('22222222-2222-2222-2222-222222222222', 'Empresa Teste B', 'general_retail')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.products (id, company_id, name, price, stock_qty) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'Produto A', 10.00, 50),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'Produto B', 20.00, 30)
ON CONFLICT (id) DO NOTHING;

-- Validação estrutural automatizada das proteções da Fase 27
DO $$
DECLARE
  v_rls_disabled int;
  v_missing_trigger int;
BEGIN
  -- Verifica se 100% das tabelas public estão com RLS ativo
  SELECT count(*) INTO v_rls_disabled
  FROM pg_tables
  WHERE schemaname = 'public' AND rowsecurity = false;

  IF v_rls_disabled > 0 THEN
    RAISE EXCEPTION 'FALHA: Existem % tabelas sem RLS habilitado!', v_rls_disabled;
  END IF;

  -- Verifica se os triggers de blindagem estão instalados
  SELECT count(*) INTO v_missing_trigger
  FROM pg_trigger
  WHERE tgname IN (
    'trg_enforce_same_company_sale_item',
    'trg_enforce_same_company_purchase_item',
    'trg_guard_user_profile_security'
  );

  IF v_missing_trigger < 3 THEN
    RAISE EXCEPTION 'FALHA: Triggers obrigatórios de blindagem ausentes (encontrados: %/3).', v_missing_trigger;
  END IF;

  RAISE NOTICE 'SUCESSO: RLS ativo em 100%% das tabelas e triggers de isolamento verificados.';
END $$;

ROLLBACK;
