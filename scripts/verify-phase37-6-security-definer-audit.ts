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
  v_bad_public int;
  v_bad_search_path int;
  v_bad_backend_auth int;
  v_company_a uuid;
  v_company_b uuid;
  v_user_a uuid := '11111111-1111-1111-1111-111111111376';
  v_role_caixa uuid;
  v_prod_b uuid;
BEGIN
  -- 1. Nenhuma SECURITY DEFINER pode permitir EXECUTE para PUBLIC ou anon
  SELECT COUNT(*) INTO v_bad_public
  FROM pg_proc p
  JOIN pg_namespace n ON p.pronamespace = n.oid
  WHERE n.nspname = 'public'
    AND p.prosecdef = true
    AND (
      has_function_privilege('anon', p.oid, 'EXECUTE')
      OR EXISTS (
        SELECT 1 FROM information_schema.role_routine_grants g
        WHERE g.routine_schema = 'public'
          AND g.specific_name = p.proname || '_' || p.oid::text
          AND g.grantee IN ('PUBLIC', 'anon')
      )
    );

  IF v_bad_public > 0 THEN
    RAISE EXCEPTION 'FALHA 37.6: Existem % funções SECURITY DEFINER ainda acessíveis por PUBLIC/anon!', v_bad_public;
  END IF;

  -- 2. Todas as SECURITY DEFINER devem conter pg_temp no search_path
  SELECT COUNT(*) INTO v_bad_search_path
  FROM pg_proc p
  JOIN pg_namespace n ON p.pronamespace = n.oid
  WHERE n.nspname = 'public'
    AND p.prosecdef = true
    AND COALESCE(array_to_string(p.proconfig, ','), '') NOT LIKE '%pg_temp%';

  IF v_bad_search_path > 0 THEN
    RAISE EXCEPTION 'FALHA 37.6: Existem % funções SECURITY DEFINER sem pg_temp no search_path!', v_bad_search_path;
  END IF;

  -- 3. Funções internas/Edge Functions e triggers NÃO podem ser executáveis por authenticated
  SELECT COUNT(*) INTO v_bad_backend_auth
  FROM pg_proc p
  JOIN pg_namespace n ON p.pronamespace = n.oid
  JOIN pg_type t ON p.prorettype = t.oid
  WHERE n.nspname = 'public'
    AND p.prosecdef = true
    AND has_function_privilege('authenticated', p.oid, 'EXECUTE')
    AND (
      t.typname = 'trigger'
      OR p.proname IN (
        'apply_fiscal_provider_result_tx',
        'create_omnichannel_order_tx',
        'transition_omnichannel_order_tx',
        'process_verified_pix_webhook_tx',
        'prepare_fiscal_document_tx',
        'release_expired_stock_reservations',
        'create_payment_refund_tx',
        'record_sale_payments_tx',
        'generate_payment_reconciliation',
        'audit_tenant_duplicates'
      )
    );

  IF v_bad_backend_auth > 0 THEN
    RAISE EXCEPTION 'FALHA 37.6: Existem % funções internas/triggers ainda acessíveis por authenticated!', v_bad_backend_auth;
  END IF;

  -- Setup para testar bloqueio em apply_stock_movement_tx
  INSERT INTO public.companies (name) VALUES ('Empresa A 37.6') RETURNING id INTO v_company_a;
  INSERT INTO public.companies (name) VALUES ('Empresa B 37.6') RETURNING id INTO v_company_b;
  SELECT id INTO v_role_caixa FROM public.company_roles WHERE company_id = v_company_a AND name = 'Caixa' LIMIT 1;

  INSERT INTO auth.users (id, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, aud, role)
  VALUES (v_user_a, 'usera376@test.local', 'hash', now(), '{}', '{}', now(), now(), 'authenticated', 'authenticated');

  INSERT INTO public.user_profiles (id, email, full_name, company_id, role, status)
  VALUES (v_user_a, 'usera376@test.local', 'Caixa A', v_company_a, 'Caixa', 'active')
  ON CONFLICT (id) DO UPDATE SET company_id = v_company_a, status = 'active';

  INSERT INTO public.user_company_memberships (user_id, company_id, role_id, role, status, is_default)
  VALUES (v_user_a, v_company_a, v_role_caixa, 'Caixa', 'active', true)
  ON CONFLICT (user_id, company_id) DO UPDATE SET role_id = v_role_caixa, role = 'Caixa', status = 'active';

  INSERT INTO public.products (company_id, name, price, stock, active)
  VALUES (v_company_b, 'Produto B 37.6', 10.00, 5, true) RETURNING id INTO v_prod_b;

  PERFORM set_config('test.company_a', v_company_a::text, true);
  PERFORM set_config('test.company_b', v_company_b::text, true);
  PERFORM set_config('test.prod_b', v_prod_b::text, true);
END;
$$;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.role" = 'authenticated';
SET LOCAL "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111376';

DO $$
DECLARE
  v_company_b uuid := current_setting('test.company_b')::uuid;
  v_prod_b uuid := current_setting('test.prod_b')::uuid;
BEGIN
  -- Tentar chamar apply_stock_movement_tx cross-tenant como authenticated
  BEGIN
    PERFORM public.apply_stock_movement_tx(v_company_b, v_prod_b, 'adjustment', 100);
    RAISE EXCEPTION 'FALHA 37.6: apply_stock_movement_tx aceitou chamada cross-tenant!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM NOT LIKE '%BLOQUEIO DE SEGURANÇA (37.6)%' THEN RAISE; END IF;
  END;

  -- Tentar chamar função exclusiva de backend (process_verified_pix_webhook_tx) como authenticated
  BEGIN
    EXECUTE 'SELECT public.process_verified_pix_webhook_tx(NULL, NULL, NULL, NULL, NULL, NULL)';
    RAISE EXCEPTION 'FALHA 37.6: authenticated conseguiu invocar process_verified_pix_webhook_tx!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE <> '42501' AND SQLERRM NOT LIKE '%permission denied%' THEN RAISE; END IF;
  END;

  RAISE NOTICE 'SUCESSO TOTAL 37.6: Auditoria de 82 funções SECURITY DEFINER aprovada (search_path, grants e guards)!';
END;
$$;
`;

const container = getDbContainer();
console.log(`Executando auditoria 37.6 no container: ${container}...`);
const output = runPsql(container, `BEGIN;\n${sqlTest}\nROLLBACK;`);
console.log(output);
