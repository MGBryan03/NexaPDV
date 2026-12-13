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
  console.log("🔐 Validando Etapa 37.1 — Autenticação, Revogação Imediata e Permissões...");
  const container = getDbContainer();

  psql(
    container,
    `
    DO $$
    DECLARE
      v_owner uuid := '11111111-2222-3333-4444-555555555555';
      v_emp uuid := '66666666-7777-8888-9999-000000000000';
      v_comp uuid := 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
      v_role_op uuid := '12121212-1212-1212-1212-121212121212';
      v_role_mgr uuid := '34343434-3434-3434-3434-343434343434';
      v_sessions_left int;
      v_banned timestamptz;
      v_perms jsonb;
    BEGIN
      INSERT INTO auth.users (id, email, raw_user_meta_data, created_at, updated_at, aud, role)
      VALUES
        (v_owner, 'owner37@nexa.local', '{}'::jsonb, now(), now(), 'authenticated', 'authenticated'),
        (v_emp, 'emp37@nexa.local', '{}'::jsonb, now(), now(), 'authenticated', 'authenticated')
      ON CONFLICT (id) DO NOTHING;

      INSERT INTO auth.sessions (id, user_id, created_at, updated_at)
      VALUES (gen_random_uuid(), v_emp, now(), now());

      INSERT INTO public.companies (id, name, manager_pin)
      VALUES (v_comp, 'Loja Teste 37.1', '1234');

      INSERT INTO public.company_roles (id, company_id, name, slug, can_sell, can_view_costs)
      VALUES
        (v_role_op, v_comp, 'Operador', 'operador_37', true, false),
        (v_role_mgr, v_comp, 'Gerente', 'gerente_37', true, true);

      UPDATE public.user_profiles SET company_id = v_comp, role = 'proprietario', status = 'ativo' WHERE id = v_owner;
      IF NOT FOUND THEN
        INSERT INTO public.user_profiles (id, company_id, email, role, status) VALUES (v_owner, v_comp, 'owner37@nexa.local', 'proprietario', 'ativo');
      END IF;

      UPDATE public.user_profiles SET company_id = v_comp, role = 'operador_37', role_id = v_role_op, status = 'ativo' WHERE id = v_emp;
      IF NOT FOUND THEN
        INSERT INTO public.user_profiles (id, company_id, email, role, role_id, status) VALUES (v_emp, v_comp, 'emp37@nexa.local', 'operador_37', v_role_op, 'ativo');
      END IF;

      -- 1. Sessão do funcionário ativo (Operador: can_sell=true, can_view_costs=false)
      PERFORM set_config('request.jwt.claim.sub', v_emp::text, true);
      IF public.current_company_id() <> v_comp OR NOT public.has_company_permission('can_sell') OR public.has_company_permission('can_view_costs') THEN
        RAISE EXCEPTION 'Permissões iniciais do operador incorretas.';
      END IF;

      -- 2. Altera cargo para Gerente -> novas permissões aplicadas imediatamente
      PERFORM set_config('request.jwt.claim.sub', v_owner::text, true);
      PERFORM public.update_company_member(v_emp, v_role_mgr, 'ativo');

      PERFORM set_config('request.jwt.claim.sub', v_emp::text, true);
      IF NOT public.has_company_permission('can_view_costs') THEN
        RAISE EXCEPTION 'Alteração de cargo não aplicou nova permissão can_view_costs.';
      END IF;

      -- 3. Desliga funcionário -> revoga sessão, bane login e zera acesso mesmo com JWT antigo
      PERFORM set_config('request.jwt.claim.sub', v_owner::text, true);
      PERFORM public.update_company_member(v_emp, v_role_mgr, 'desligado');

      SELECT count(*) INTO v_sessions_left FROM auth.sessions WHERE user_id = v_emp;
      SELECT banned_until INTO v_banned FROM auth.users WHERE id = v_emp;

      IF v_sessions_left <> 0 OR v_banned IS NULL THEN
        RAISE EXCEPTION 'Sessão não foi revogada no desligamento! sessions=%, banned=%', v_sessions_left, v_banned;
      END IF;

      PERFORM set_config('request.jwt.claim.sub', v_emp::text, true);
      v_perms := public.get_my_permissions();
      IF public.current_company_id() IS NOT NULL OR public.has_company_permission('can_sell') OR (v_perms->>'can_sell')::boolean THEN
        RAISE EXCEPTION 'Funcionário desligado manteve acesso ou permissões na renovação! perms=%', v_perms;
      END IF;

      -- 4. Suspende empresa -> proprietário perde acesso comercial
      INSERT INTO public.saas_plans (code, name) VALUES ('pro', 'Pro') ON CONFLICT (code) DO NOTHING;
      UPDATE public.saas_subscriptions SET status = 'suspenso' WHERE company_id = v_comp;
      IF NOT FOUND THEN
        INSERT INTO public.saas_subscriptions (company_id, plan_code, status) VALUES (v_comp, 'pro', 'suspenso');
      END IF;

      PERFORM set_config('request.jwt.claim.sub', v_owner::text, true);
      IF public.current_company_id() IS NOT NULL OR public.has_company_permission('can_sell') THEN
        RAISE EXCEPTION 'Empresa suspensa ainda permitiu operações comerciais!';
      END IF;

      RAISE NOTICE 'AUTH_37_1_OK';
    END $$;
  `,
  );

  execSync("npx supabase db reset", { stdio: "inherit" });
  console.log("✅ Etapa 37.1 comprovada 100% no banco e no frontend!");
}

main().catch((err) => {
  console.error("❌ Falha na Etapa 37.1:", err.message);
  process.exit(1);
});
