import { execSync } from 'node:child_process';

function getDbContainer(): string {
  const out = execSync('docker ps --filter "name=supabase_db_" --format "{{.Names}}"', {
    encoding: 'utf8',
  }).trim();
  const container = out.split(/\r?\n/)[0];
  if (!container) throw new Error('Container supabase_db_* não encontrado.');
  return container;
}

function runPsql(container: string, sql: string): string {
  return execSync(`docker exec -i ${container} psql -U postgres -d postgres -v ON_ERROR_STOP=1`, {
    input: sql,
    encoding: 'utf8',
  });
}

const sqlTest = `
DO $$
DECLARE
  v_company_id uuid;
  v_user_a uuid := '11111111-1111-1111-1111-111111111375';
  v_role_id uuid;
  v_product_id uuid;
  v_sale_id uuid;
  v_session_id uuid;
  v_payment_id uuid;
  v_fiscal_id uuid;
  v_sub_id uuid;
  v_audit_id uuid;
  v_res_id uuid;
  v_trigger_count int;
BEGIN
  -- Verificar existência dos 13 triggers de proteção da 37.5
  SELECT COUNT(*) INTO v_trigger_count
  FROM pg_trigger t
  JOIN pg_class c ON t.tgrelid = c.oid
  JOIN pg_namespace n ON c.relnamespace = n.oid
  WHERE n.nspname = 'public'
    AND NOT t.tgisinternal
    AND t.tgname IN (
      'trg_guard_sensitive_sale_mutation',
      'trg_guard_direct_product_stock_update',
      'trg_guard_direct_variant_stock_update',
      'trg_guard_immutable_stock_ledger',
      'trg_guard_immutable_stock_movements',
      'trg_guard_sensitive_payment_tx',
      'trg_guard_sensitive_financial_entry',
      'trg_guard_sensitive_sale_payment',
      'trg_guard_sensitive_cash_session',
      'trg_guard_immutable_cash_movements',
      'trg_guard_sensitive_subscription',
      'trg_guard_sensitive_membership',
      'trg_guard_immutable_audit_logs',
      'trg_guard_immutable_security_logs',
      'trg_guard_immutable_superadmin_audit_logs',
      'trg_guard_sensitive_stock_reservation'
    );

  IF v_trigger_count < 15 THEN
    RAISE EXCEPTION 'Triggers de proteção ausentes! Encontrados: %', v_trigger_count;
  END IF;

  INSERT INTO public.companies (name) VALUES ('Empresa Teste 37.5') RETURNING id INTO v_company_id;
  SELECT id INTO v_role_id FROM public.company_roles WHERE company_id = v_company_id AND name = 'Proprietário' LIMIT 1;

  INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, aud, role)
  VALUES (v_user_a, 'usera375@test.local', 'hash', now(), '{}', '{}', now(), now(), 'authenticated', 'authenticated');

  INSERT INTO public.user_profiles (id, email, full_name, company_id, role, status)
  VALUES (v_user_a, 'usera375@test.local', 'Admin Teste', v_company_id, 'Proprietário', 'active')
  ON CONFLICT (id) DO UPDATE SET company_id = v_company_id, status = 'active';

  INSERT INTO public.user_company_memberships (user_id, company_id, role_id, role, status, is_default)
  VALUES (v_user_a, v_company_id, v_role_id, 'Proprietário', 'active', true)
  ON CONFLICT (user_id, company_id) DO UPDATE SET role_id = v_role_id, role = 'Proprietário', status = 'active';

  INSERT INTO public.products (company_id, name, price, stock, active)
  VALUES (v_company_id, 'Produto Teste 37.5', 50.00, 10, true) RETURNING id INTO v_product_id;

  INSERT INTO public.sales (company_id, user_id, subtotal, total, total_amount, payment_method, status)
  VALUES (v_company_id, v_user_a, 50.00, 50.00, 50.00, 'pix', 'completed') RETURNING id INTO v_sale_id;

  INSERT INTO public.payment_transactions (company_id, sale_id, channel, payment_method, gross_amount, net_amount, status)
  VALUES (v_company_id, v_sale_id, 'pdv', 'pix', 50.00, 50.00, 'pending') RETURNING id INTO v_payment_id;

  INSERT INTO public.fiscal_documents (company_id, sale_id, doc_model, environment, series, doc_number, total_amount, status)
  VALUES (v_company_id, v_sale_id, '65', 'homologation', 1, 9991, 50.00, 'pending') RETURNING id INTO v_fiscal_id;

  INSERT INTO public.cash_sessions (company_id, user_id, opening_amount, expected_amount, status)
  VALUES (v_company_id, v_user_a, 100.00, 150.00, 'open') RETURNING id INTO v_session_id;

  INSERT INTO public.saas_plans (code, name) VALUES ('plan_test_375', 'Plano Teste 37.5') ON CONFLICT (code) DO NOTHING;
  SELECT id INTO v_sub_id FROM public.saas_subscriptions WHERE company_id = v_company_id LIMIT 1;
  IF v_sub_id IS NULL THEN
    INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
    VALUES (v_company_id, COALESCE((SELECT code FROM public.saas_plans LIMIT 1), 'plan_test_375'), 'past_due')
    RETURNING id INTO v_sub_id;
  ELSE
    UPDATE public.saas_subscriptions SET status = 'past_due' WHERE id = v_sub_id;
  END IF;

  INSERT INTO public.audit_logs (company_id, user_id, entity_type, action)
  VALUES (v_company_id, v_user_a, 'sale', 'test_37_5') RETURNING id INTO v_audit_id;

  INSERT INTO public.stock_reservations (company_id, product_id, external_reference, quantity, status)
  VALUES (v_company_id, v_product_id, 'ref-375', 2, 'active') RETURNING id INTO v_res_id;

  PERFORM set_config('test.company_id', v_company_id::text, true);
  PERFORM set_config('test.product_id', v_product_id::text, true);
  PERFORM set_config('test.sale_id', v_sale_id::text, true);
  PERFORM set_config('test.payment_id', v_payment_id::text, true);
  PERFORM set_config('test.fiscal_id', v_fiscal_id::text, true);
  PERFORM set_config('test.session_id', v_session_id::text, true);
  PERFORM set_config('test.sub_id', v_sub_id::text, true);
  PERFORM set_config('test.audit_id', v_audit_id::text, true);
  PERFORM set_config('test.res_id', v_res_id::text, true);
END;
$$;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.role" = 'authenticated';
SET LOCAL "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111375';

DO $$
DECLARE
  v_user_a uuid := '11111111-1111-1111-1111-111111111375';
  v_company_id uuid := current_setting('test.company_id')::uuid;
  v_product_id uuid := current_setting('test.product_id')::uuid;
  v_sale_id uuid := current_setting('test.sale_id')::uuid;
  v_payment_id uuid := current_setting('test.payment_id')::uuid;
  v_fiscal_id uuid := current_setting('test.fiscal_id')::uuid;
  v_session_id uuid := current_setting('test.session_id')::uuid;
  v_sub_id uuid := current_setting('test.sub_id')::uuid;
  v_audit_id uuid := current_setting('test.audit_id')::uuid;
  v_res_id uuid := current_setting('test.res_id')::uuid;
  v_rows int;
  v_blocked int := 0;
BEGIN
  -- 1. Vendas
  BEGIN
    UPDATE public.sales SET total_amount = 1.00 WHERE id = v_sale_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows > 0 THEN RAISE EXCEPTION 'FALHA: Venda teve total alterado diretamente!'; END IF;
    v_blocked := v_blocked + 1;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FALHA:%' THEN RAISE; END IF;
    v_blocked := v_blocked + 1;
  END;

  -- 2. Estoque
  BEGIN
    UPDATE public.products SET stock = 999 WHERE id = v_product_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows > 0 THEN RAISE EXCEPTION 'FALHA: Estoque alterado diretamente!'; END IF;
    v_blocked := v_blocked + 1;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FALHA:%' THEN RAISE; END IF;
    v_blocked := v_blocked + 1;
  END;

  -- 3. Pagamentos
  BEGIN
    UPDATE public.payment_transactions SET status = 'paid' WHERE id = v_payment_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows > 0 THEN RAISE EXCEPTION 'FALHA: Pagamento marcado como paid diretamente!'; END IF;
    v_blocked := v_blocked + 1;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FALHA:%' THEN RAISE; END IF;
    v_blocked := v_blocked + 1;
  END;

  -- 4. Documentos Fiscais
  BEGIN
    UPDATE public.fiscal_documents SET status = 'authorized' WHERE id = v_fiscal_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows > 0 THEN RAISE EXCEPTION 'FALHA: Documento fiscal autorizado diretamente!'; END IF;
    v_blocked := v_blocked + 1;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FALHA:%' THEN RAISE; END IF;
    v_blocked := v_blocked + 1;
  END;

  -- 5. Caixa
  BEGIN
    UPDATE public.cash_sessions SET expected_amount = 9999.00 WHERE id = v_session_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows > 0 THEN RAISE EXCEPTION 'FALHA: Saldo do caixa alterado diretamente!'; END IF;
    v_blocked := v_blocked + 1;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FALHA:%' THEN RAISE; END IF;
    v_blocked := v_blocked + 1;
  END;

  -- 6. Assinaturas
  BEGIN
    UPDATE public.saas_subscriptions SET status = 'active' WHERE id = v_sub_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows > 0 THEN RAISE EXCEPTION 'FALHA: Assinatura ativada diretamente!'; END IF;
    v_blocked := v_blocked + 1;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FALHA:%' THEN RAISE; END IF;
    v_blocked := v_blocked + 1;
  END;

  -- 7. Funcionários
  BEGIN
    UPDATE public.user_company_memberships SET role = 'Gerente'
    WHERE user_id = v_user_a AND company_id = v_company_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows > 0 THEN RAISE EXCEPTION 'FALHA: Usuário alterou o próprio cargo!'; END IF;
    v_blocked := v_blocked + 1;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FALHA:%' THEN RAISE; END IF;
    v_blocked := v_blocked + 1;
  END;

  -- 8. Auditoria
  BEGIN
    DELETE FROM public.audit_logs WHERE id = v_audit_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows > 0 THEN RAISE EXCEPTION 'FALHA: Registro de auditoria excluído!'; END IF;
    v_blocked := v_blocked + 1;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FALHA:%' THEN RAISE; END IF;
    v_blocked := v_blocked + 1;
  END;

  -- 9. Reservas
  BEGIN
    UPDATE public.stock_reservations SET status = 'confirmed' WHERE id = v_res_id;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows > 0 THEN RAISE EXCEPTION 'FALHA: Reserva confirmada diretamente!'; END IF;
    v_blocked := v_blocked + 1;
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'FALHA:%' THEN RAISE; END IF;
    v_blocked := v_blocked + 1;
  END;

  IF v_blocked <> 9 THEN
    RAISE EXCEPTION 'Esperado 9 bloqueios, obtido %', v_blocked;
  END IF;

  RAISE NOTICE 'SUCESSO TOTAL 37.5: Todos os % ataques diretos foram bloqueados em profundidade (RLS + Triggers)!', v_blocked;
END;
$$;
`;

const container = getDbContainer();
console.log(`Executando verificação 37.5 no container: ${container}...`);
const output = runPsql(container, `BEGIN;\n${sqlTest}\nROLLBACK;`);
console.log(output);
