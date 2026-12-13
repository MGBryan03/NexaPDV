import { execSync } from "node:child_process";

function sh(cmd: string): string {
  return execSync(cmd, { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
}

function getDbContainer(): string {
  const names = sh("docker ps --format {{.Names}}").split(/\r?\n/);
  const found = names.find((n) => n.startsWith("supabase_db_"));
  if (!found) throw new Error("Container supabase_db_* não encontrado.");
  return found;
}

function psql(container: string, sql: string): string {
  return execSync(
    `docker exec -i ${container} psql -U postgres -d postgres -v ON_ERROR_STOP=1 -t -A -F "|"`,
    {
      input: sql,
      encoding: "utf8",
      stdio: ["pipe", "pipe", "pipe"],
    },
  ).trim();
}

async function main() {
  console.log("🚀 INICIANDO PROVA FINAL DE ACEITE — FASE 36 (NEXAERP / NEXAPDV)");

  // 1. Reconstruir banco vazio do zero
  console.log("\n1️⃣ Reconstruindo banco do zero (npx supabase db reset)...");
  execSync("npx supabase db reset", { stdio: "inherit" });

  // 2. Rodar auditoria de migrations e verificação de tipagem TypeScript
  console.log("\n2️⃣ Validando ordem de migrations e contratos TypeScript...");
  execSync("npx tsx scripts/audit-migration-order.ts", { stdio: "inherit" });
  execSync("npx tsc --noEmit", { stdio: "inherit" });

  const container = getDbContainer();

  // 3. Testar fluxo completo de negócio dentro do PostgreSQL com contexto RLS real
  console.log(
    "\n3️⃣ Executando operações fundamentais (Empresa, Produto, Venda RPC, Idempotência, Snapshot Histórico, Estorno e RLS Multi-Tenant)...",
  );

  psql(
    container,
    `
    DO $$
    DECLARE
      v_user_a uuid := '11111111-1111-1111-1111-111111111111';
      v_user_b uuid := '22222222-2222-2222-2222-222222222222';
      v_comp_a uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
      v_comp_b uuid := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
      v_prod_a uuid := 'cccccccc-cccc-cccc-cccc-cccccccccccc';
      v_sess_a uuid := 'dddddddd-dddd-dddd-dddd-dddddddddddd';
      v_sale_id uuid;
      v_sale_id_dup uuid;
      v_stock_after_sale numeric;
      v_stock_after_dup numeric;
      v_stock_after_refund numeric;
      v_snap_name text;
      v_snap_cost numeric;
      v_snap_source text;
      v_tenant_b_visible integer;
      v_rls_disabled integer;
    BEGIN
      SELECT count(*) INTO v_rls_disabled
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind = 'r' AND NOT c.relrowsecurity;

      IF v_rls_disabled > 0 THEN
        RAISE EXCEPTION 'Existem % tabelas públicas sem RLS habilitado!', v_rls_disabled;
      END IF;

      INSERT INTO auth.users (id, email, raw_user_meta_data, created_at, updated_at, aud, role)
      VALUES
        (v_user_a, 'operador.a@nexa.local', '{"full_name":"Operador Loja A"}'::jsonb, now(), now(), 'authenticated', 'authenticated'),
        (v_user_b, 'operador.b@nexa.local', '{"full_name":"Operador Loja B"}'::jsonb, now(), now(), 'authenticated', 'authenticated')
      ON CONFLICT (id) DO NOTHING;

      INSERT INTO public.companies (id, name, manager_pin)
      VALUES
        (v_comp_a, 'Mercado Modelo Loja A', '1234'),
        (v_comp_b, 'Mercado Concorrente Loja B', '9999');

      UPDATE public.user_profiles SET company_id = v_comp_a, full_name = 'Operador Loja A', role = 'admin', status = 'ativo' WHERE id = v_user_a;
      IF NOT FOUND THEN
        INSERT INTO public.user_profiles (id, company_id, email, full_name, role, status)
        VALUES (v_user_a, v_comp_a, 'operador.a@nexa.local', 'Operador Loja A', 'admin', 'ativo');
      END IF;

      UPDATE public.user_profiles SET company_id = v_comp_b, full_name = 'Operador Loja B', role = 'admin', status = 'ativo' WHERE id = v_user_b;
      IF NOT FOUND THEN
        INSERT INTO public.user_profiles (id, company_id, email, full_name, role, status)
        VALUES (v_user_b, v_comp_b, 'operador.b@nexa.local', 'Operador Loja B', 'admin', 'ativo');
      END IF;

      INSERT INTO public.cash_sessions (id, company_id, user_id, opening_amount, status)
      VALUES (v_sess_a, v_comp_a, v_user_a, 100.00, 'open');

      INSERT INTO public.products (id, company_id, name, unit, barcode, price, cost, stock, min_stock, active)
      VALUES (v_prod_a, v_comp_a, 'Café Torrado 500g', 'UN', '7891000000011', 18.50, 11.20, 20, 5, true);

      PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
      PERFORM set_config('request.jwt.claim.role', 'authenticated', true);

      SELECT r.sale_id INTO v_sale_id
      FROM public.checkout_sale_v2(
        _items := jsonb_build_array(jsonb_build_object('id', v_prod_a, 'qty', 3, 'price', 18.50)),
        _payments := jsonb_build_array(jsonb_build_object('method', 'pix', 'amount', 55.50)),
        _discount := 0,
        _idempotency_key := 'e2e-sale-key-001',
        _customer_name := 'Cliente Teste E2E'
      ) r;

      IF v_sale_id IS NULL THEN
        RAISE EXCEPTION 'checkout_sale_v2 não retornou sale_id!';
      END IF;

      SELECT stock INTO v_stock_after_sale FROM public.products WHERE id = v_prod_a;
      IF v_stock_after_sale <> 17 THEN
        RAISE EXCEPTION 'Estoque esperado = 17 após venda de 3 unidades, obtido = %', v_stock_after_sale;
      END IF;

      SELECT r.sale_id INTO v_sale_id_dup
      FROM public.checkout_sale_v2(
        _items := jsonb_build_array(jsonb_build_object('id', v_prod_a, 'qty', 3, 'price', 18.50)),
        _payments := jsonb_build_array(jsonb_build_object('method', 'pix', 'amount', 55.50)),
        _discount := 0,
        _idempotency_key := 'e2e-sale-key-001'
      ) r;

      SELECT stock INTO v_stock_after_dup FROM public.products WHERE id = v_prod_a;
      IF v_sale_id_dup <> v_sale_id OR v_stock_after_dup <> 17 THEN
        RAISE EXCEPTION 'Falha na idempotência da venda! sale_id=% vs %, stock=%', v_sale_id, v_sale_id_dup, v_stock_after_dup;
      END IF;

      UPDATE public.products SET name = 'Café Renomeado Futuro', price = 99.90, cost = 50.00 WHERE id = v_prod_a;

      SELECT product_name_snapshot, cost_price, cost_source
      INTO v_snap_name, v_snap_cost, v_snap_source
      FROM public.sale_items
      WHERE sale_id = v_sale_id AND product_id = v_prod_a;

      IF v_snap_name <> 'Café Torrado 500g' OR v_snap_cost <> 11.20 OR v_snap_source <> 'historical' THEN
        RAISE EXCEPTION 'Snapshot histórico violado! name=%, cost=%, source=%', v_snap_name, v_snap_cost, v_snap_source;
      END IF;

      PERFORM public.process_sale_refund(
        _sale_id := v_sale_id,
        _reason := 'Teste E2E devolução parcial',
        _manager_pin := '1234',
        _items := jsonb_build_array(jsonb_build_object(
          'sale_item_id', (SELECT id FROM public.sale_items WHERE sale_id = v_sale_id LIMIT 1),
          'quantity', 1
        )),
        _return_to_stock := true,
        _idempotency_key := 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee'
      );

      SELECT stock INTO v_stock_after_refund FROM public.products WHERE id = v_prod_a;
      IF v_stock_after_refund <> 18 THEN
        RAISE EXCEPTION 'Estoque esperado = 18 após devolução de 1 unidade, obtido = %', v_stock_after_refund;
      END IF;

      PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
      SET LOCAL ROLE authenticated;

      SELECT count(*) INTO v_tenant_b_visible FROM public.sales WHERE company_id = v_comp_a;
      IF v_tenant_b_visible <> 0 THEN
        RAISE EXCEPTION 'VAZAMENTO MULTI-TENANT! Empresa B enxergou % vendas da Empresa A.', v_tenant_b_visible;
      END IF;

      RESET ROLE;
      RAISE NOTICE 'E2E_OK: sale_id=%, stock_flow=20->17->18, snapshot=%, rls_isolated=true', v_sale_id, v_snap_name;
    END $$;
  `,
  );

  // 4. Validar backup verdadeiro + restauração em banco isolado
  console.log("\n4️⃣ Executando backup verdadeiro e restauração em banco isolado...");
  execSync("npx tsx scripts/verify-disaster-recovery.ts", { stdio: "inherit" });

  // 5. Restaura estado limpo do banco local
  console.log("\n5️⃣ Limpando ambiente local pós-teste (npx supabase db reset)...");
  execSync("npx supabase db reset", { stdio: "inherit" });

  console.log(
    "\n🏆 FASE 36 CONCLUÍDA E COMPROVADA COM SUCESSO! TODAS AS ESTRUTURAS E OPERAÇÕES FUNCIONAM DO ZERO.",
  );
}

main().catch((err) => {
  console.error("\n❌ FALHA NA PROVA FINAL DA FASE 36:", err.message);
  process.exit(1);
});
