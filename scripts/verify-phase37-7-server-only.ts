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
  v_fn text;
  v_server_fns text[] := ARRAY[
    'assert_server_only_context',
    'process_verified_pix_webhook_tx',
    'create_payment_refund_tx',
    'record_sale_payments_tx',
    'generate_payment_reconciliation',
    'apply_fiscal_provider_result_tx',
    'prepare_fiscal_document_tx',
    'create_omnichannel_order_tx',
    'transition_omnichannel_order_tx',
    'release_expired_stock_reservations'
  ];
  v_oid oid;
  v_def text;
BEGIN
  FOREACH v_fn IN ARRAY v_server_fns LOOP
    SELECT p.oid, pg_get_functiondef(p.oid) INTO v_oid, v_def
    FROM pg_proc p
    JOIN pg_namespace n ON p.pronamespace = n.oid
    WHERE n.nspname = 'public' AND p.proname = v_fn
    LIMIT 1;

    IF v_oid IS NULL THEN
      RAISE EXCEPTION 'FALHA 37.7: Função % não encontrada!', v_fn;
    END IF;

    IF has_function_privilege('anon', v_oid, 'EXECUTE')
       OR has_function_privilege('authenticated', v_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'FALHA 37.7: Função % ainda possui EXECUTE para anon/authenticated!', v_fn;
    END IF;

    IF NOT has_function_privilege('service_role', v_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'FALHA 37.7: Função % sem EXECUTE para service_role!', v_fn;
    END IF;

    IF v_fn <> 'assert_server_only_context' AND position('assert_server_only_context' in v_def) = 0 THEN
      RAISE EXCEPTION 'FALHA 37.7: Guarda interna assert_server_only_context ausente em %!', v_fn;
    END IF;
  END LOOP;
END;
$$;

SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.role" = 'authenticated';
SET LOCAL "request.jwt.claim.sub" = '11111111-1111-1111-1111-111111111377';

DO $$
DECLARE
  v_blocked int := 0;
BEGIN
  -- 1. Confirmação de pagamentos (PIX webhook)
  BEGIN
    EXECUTE 'SELECT public.process_verified_pix_webhook_tx(''mp'', ''ev1'', ''tx1'', 10, ''BRL'', ''paid'', ''x'', ''123'', ''{}''::jsonb)';
    RAISE EXCEPTION 'FALHA 37.7: authenticated executou process_verified_pix_webhook_tx!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE <> '42501' AND SQLERRM NOT LIKE '%BLOQUEIO DE SEGURANÇA (37.7)%' THEN RAISE; END IF;
    v_blocked := v_blocked + 1;
  END;

  -- 2. Autorização fiscal
  BEGIN
    EXECUTE 'SELECT public.apply_fiscal_provider_result_tx(gen_random_uuid(), gen_random_uuid(), ''authorized'', ''k'', ''p'', ''xml'', ''100'', ''ok'', ''d1'', ''{}''::jsonb)';
    RAISE EXCEPTION 'FALHA 37.7: authenticated executou apply_fiscal_provider_result_tx!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE <> '42501' AND SQLERRM NOT LIKE '%BLOQUEIO DE SEGURANÇA (37.7)%' THEN RAISE; END IF;
    v_blocked := v_blocked + 1;
  END;

  -- 3. Fila / Webhook Omnichannel
  BEGIN
    EXECUTE 'SELECT public.create_omnichannel_order_tx(gen_random_uuid(), ''ifood'', ''delivery'', ''ext1'', ''{}''::jsonb, ''[]''::jsonb, 0, 0, ''pix'', ''paid'', 15, null, ''{}''::jsonb)';
    RAISE EXCEPTION 'FALHA 37.7: authenticated executou create_omnichannel_order_tx!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE <> '42501' AND SQLERRM NOT LIKE '%BLOQUEIO DE SEGURANÇA (37.7)%' THEN RAISE; END IF;
    v_blocked := v_blocked + 1;
  END;

  -- 4. Worker de reservas expiradas
  BEGIN
    EXECUTE 'SELECT public.release_expired_stock_reservations()';
    RAISE EXCEPTION 'FALHA 37.7: authenticated executou release_expired_stock_reservations!';
  EXCEPTION WHEN OTHERS THEN
    IF SQLSTATE <> '42501' AND SQLERRM NOT LIKE '%BLOQUEIO DE SEGURANÇA (37.7)%' THEN RAISE; END IF;
    v_blocked := v_blocked + 1;
  END;

  IF v_blocked <> 4 THEN
    RAISE EXCEPTION 'Esperado 4 bloqueios, obtido %', v_blocked;
  END IF;

  RAISE NOTICE 'SUCESSO TOTAL 37.7: Todas as 10 funções exclusivas do servidor estão protegidas por ACL + assert_server_only_context!';
END;
$$;
`;

const container = getDbContainer();
console.log(`Executando verificação 37.7 no container: ${container}...`);
const output = runPsql(container, `BEGIN;\n${sqlTest}\nROLLBACK;`);
console.log(output);
