import { execSync } from "node:child_process";

function getDbContainer(): string {
  const names = execSync("docker ps --format {{.Names}}", { encoding: "utf8" }).split(/\r?\n/);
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
  console.log("🛡️ Validando Etapa 37.3 — Segregação Granular de Políticas RLS...");
  const container = getDbContainer();

  const legacyCount = Number(
    psql(
      container,
      `
    SELECT count(*) FROM pg_policies
    WHERE schemaname = 'public'
      AND (policyname IN ('strict_company_isolation', 'auth full access') OR (cmd = 'ALL' AND tablename NOT IN ('rate_limits', 'user_company_memberships')));
  `,
    ),
  );

  if (legacyCount !== 0) {
    throw new Error(`Ainda existem ${legacyCount} políticas genéricas FOR ALL!`);
  }
  psql(
    container,
    `
    DO $$
    DECLARE
      v_owner uuid := '11111111-3730-3730-3730-111111111111';
      v_cashier uuid := '22222222-3730-3730-3730-222222222222';
      v_comp uuid := 'aaaaaaaa-3730-3730-3730-aaaaaaaaaaaa';
      v_role_op uuid := '33333333-3730-3730-3730-333333333333';
      v_prod uuid := '44444444-3730-3730-3730-444444444444';
      v_rows int;
      v_blocked boolean;
    BEGIN
      INSERT INTO auth.users (id, email, raw_user_meta_data, created_at, updated_at, aud, role)
      VALUES
        (v_owner, 'owner373@nexa.local', '{}'::jsonb, now(), now(), 'authenticated', 'authenticated'),
        (v_cashier, 'cashier373@nexa.local', '{}'::jsonb, now(), now(), 'authenticated', 'authenticated')
      ON CONFLICT (id) DO NOTHING;

      INSERT INTO public.companies (id, name, manager_pin) VALUES (v_comp, 'Loja Segregada 37.3', '1234');

      INSERT INTO public.company_roles (
        id, company_id, name, slug,
        can_sell, can_manage_products, can_move_stock, can_view_costs,
        cancel_sale_mode, discount_mode, max_discount_percent,
        close_cash_mode, can_view_profits, manage_users_mode, can_configure_company
      ) VALUES (
        v_role_op, v_comp, 'Operador Caixa', 'op_caixa_373',
        true, false, false, false,
        'none', 'none', 0,
        'none', false, 'none', false
      );

      UPDATE public.user_profiles SET company_id = v_comp, role = 'proprietario', status = 'ativo' WHERE id = v_owner;
      IF NOT FOUND THEN
        INSERT INTO public.user_profiles (id, company_id, email, role, status) VALUES (v_owner, v_comp, 'owner373@nexa.local', 'proprietario', 'ativo');
      END IF;

      UPDATE public.user_profiles SET company_id = v_comp, role = 'op_caixa_373', role_id = v_role_op, status = 'ativo' WHERE id = v_cashier;
      IF NOT FOUND THEN
        INSERT INTO public.user_profiles (id, company_id, email, role, role_id, status) VALUES (v_cashier, v_comp, 'cashier373@nexa.local', 'op_caixa_373', v_role_op, 'ativo');
      END IF;

      INSERT INTO public.products (id, company_id, name, price, cost, stock, active) VALUES (v_prod, v_comp, 'Café Premium', 25.00, 12.00, 100, true);
      INSERT INTO public.bank_accounts (company_id, name, current_balance) VALUES (v_comp, 'Conta Principal', 50000.00);

      PERFORM set_config('request.jwt.claim.sub', v_cashier::text, true);
      PERFORM set_config('role', 'authenticated', true);

      SELECT count(*) INTO v_rows FROM public.products WHERE id = v_prod;
      IF v_rows <> 1 THEN RAISE EXCEPTION 'FALHA: Operador não visualizou produto!'; END IF;

      UPDATE public.products SET price = 1.00, cost = 0.01 WHERE id = v_prod;
      GET DIAGNOSTICS v_rows = ROW_COUNT;
      IF v_rows <> 0 THEN RAISE EXCEPTION 'FALHA: Operador alterou preço/custo!'; END IF;

      SELECT count(*) INTO v_rows FROM public.bank_accounts WHERE company_id = v_comp;
      IF v_rows <> 0 THEN RAISE EXCEPTION 'FALHA: Operador visualizou saldo bancário!'; END IF;

      v_blocked := false;
      BEGIN
        INSERT INTO public.company_roles (company_id, name, slug, can_configure_company) VALUES (v_comp, 'Hacker Admin', 'hacker_admin', true);
      EXCEPTION WHEN OTHERS THEN v_blocked := true; END;
      IF NOT v_blocked THEN RAISE EXCEPTION 'FALHA: Operador criou cargo administrativo!'; END IF;

      v_blocked := false;
      BEGIN
        INSERT INTO public.fiscal_settings (company_id, environment) VALUES (v_comp, 'production');
      EXCEPTION WHEN OTHERS THEN v_blocked := true; END;
      IF NOT v_blocked THEN RAISE EXCEPTION 'FALHA: Operador alterou fiscal_settings!'; END IF;

      RESET role;
      PERFORM set_config('request.jwt.claim.sub', v_owner::text, true);
      PERFORM set_config('role', 'authenticated', true);

      UPDATE public.products SET price = 27.50 WHERE id = v_prod;
      GET DIAGNOSTICS v_rows = ROW_COUNT;
      IF v_rows <> 1 THEN RAISE EXCEPTION 'FALHA: Proprietário bloqueado em products!'; END IF;

      SELECT count(*) INTO v_rows FROM public.bank_accounts WHERE company_id = v_comp;
      IF v_rows <> 1 THEN RAISE EXCEPTION 'FALHA: Proprietário bloqueado em bank_accounts!'; END IF;

      RAISE NOTICE 'RLS_GRANULAR_37_3_OK';
    END $$;
  `,
  );

  execSync("npx supabase db reset", { stdio: "inherit" });
  console.log("✅ Etapa 37.3 comprovada 100% no banco de dados!");
}

main().catch((err) => {
  console.error("❌ Falha na Etapa 37.3:", err.message);
  process.exit(1);
});
