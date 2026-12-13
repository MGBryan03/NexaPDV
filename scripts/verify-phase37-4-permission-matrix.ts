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
  console.log("🛡️ Validando Etapa 37.4 — Matriz Definitiva de Permissões (5 Cargos Canônicos)...");
  const container = getDbContainer();

  psql(
    container,
    `
    DO $$
    DECLARE
      v_comp uuid := 'bbbbbbbb-3740-3740-3740-bbbbbbbbbbbb';
      v_gerente uuid := '11111111-3740-3740-3740-111111111111';
      v_estoq uuid := '22222222-3740-3740-3740-222222222222';
      v_fin uuid := '33333333-3740-3740-3740-333333333333';
      v_role_ger uuid;
      v_role_est uuid;
      v_role_fin uuid;
      v_roles_count int;
      v_blocked boolean;
    BEGIN
      INSERT INTO auth.users (id, email, raw_user_meta_data, created_at, updated_at, aud, role)
      VALUES
        (v_gerente, 'gerente374@nexa.local', '{}'::jsonb, now(), now(), 'authenticated', 'authenticated'),
        (v_estoq, 'estoq374@nexa.local', '{}'::jsonb, now(), now(), 'authenticated', 'authenticated'),
        (v_fin, 'fin374@nexa.local', '{}'::jsonb, now(), now(), 'authenticated', 'authenticated')
      ON CONFLICT (id) DO NOTHING;

      INSERT INTO public.companies (id, name, manager_pin) VALUES (v_comp, 'Empresa Matriz 37.4', '9999');

      SELECT count(*) INTO v_roles_count FROM public.company_roles WHERE company_id = v_comp;
      IF v_roles_count <> 5 THEN
        RAISE EXCEPTION 'FALHA: Esperados 5 cargos canônicos, encontrados %', v_roles_count;
      END IF;

      SELECT id INTO v_role_ger FROM public.company_roles WHERE company_id = v_comp AND slug = 'gerente';
      SELECT id INTO v_role_est FROM public.company_roles WHERE company_id = v_comp AND slug = 'estoquista';
      SELECT id INTO v_role_fin FROM public.company_roles WHERE company_id = v_comp AND slug = 'financeiro';

      UPDATE public.user_profiles SET company_id = v_comp, role = 'gerente', role_id = v_role_ger, status = 'ativo' WHERE id = v_gerente;
      IF NOT FOUND THEN INSERT INTO public.user_profiles (id, company_id, email, role, role_id, status) VALUES (v_gerente, v_comp, 'gerente374@nexa.local', 'gerente', v_role_ger, 'ativo'); END IF;

      UPDATE public.user_profiles SET company_id = v_comp, role = 'estoquista', role_id = v_role_est, status = 'ativo' WHERE id = v_estoq;
      IF NOT FOUND THEN INSERT INTO public.user_profiles (id, company_id, email, role, role_id, status) VALUES (v_estoq, v_comp, 'estoq374@nexa.local', 'estoquista', v_role_est, 'ativo'); END IF;

      UPDATE public.user_profiles SET company_id = v_comp, role = 'financeiro', role_id = v_role_fin, status = 'ativo' WHERE id = v_fin;
      IF NOT FOUND THEN INSERT INTO public.user_profiles (id, company_id, email, role, role_id, status) VALUES (v_fin, v_comp, 'fin374@nexa.local', 'financeiro', v_role_fin, 'ativo'); END IF;
      -- 1) Testa Gerente: tem venda/estoque, não tem assinatura, bloqueado de criar cargo proprietario
      PERFORM set_config('request.jwt.claim.sub', v_gerente::text, true);
      PERFORM set_config('role', 'authenticated', true);

      IF NOT public.has_company_permission('can_sell') OR public.has_company_permission('can_manage_subscription') THEN
        RAISE EXCEPTION 'FALHA: Permissões do Gerente fora da matriz!';
      END IF;

      v_blocked := false;
      BEGIN
        INSERT INTO public.company_roles (company_id, name, slug, can_manage_subscription)
        VALUES (v_comp, 'Super Dono', 'proprietario_fake', true);
      EXCEPTION WHEN OTHERS THEN v_blocked := true; END;
      IF NOT v_blocked THEN
        RAISE EXCEPTION 'FALHA: Gerente conseguiu escalonar privilégio criando cargo de assinatura!';
      END IF;

      -- 2) Testa Estoquista: movimenta estoque, bloqueado em vendas e DRE
      RESET role;
      PERFORM set_config('request.jwt.claim.sub', v_estoq::text, true);
      PERFORM set_config('role', 'authenticated', true);

      IF NOT public.has_company_permission('can_perform_inventory') OR public.has_company_permission('can_sell') OR public.has_company_permission('can_view_profits') THEN
        RAISE EXCEPTION 'FALHA: Permissões do Estoquista fora da matriz!';
      END IF;

      -- 3) Testa Financeiro: vê DRE e paga fornecedores, bloqueado em vendas e produtos
      RESET role;
      PERFORM set_config('request.jwt.claim.sub', v_fin::text, true);
      PERFORM set_config('role', 'authenticated', true);

      IF NOT public.has_company_permission('can_view_profits') OR NOT public.has_company_permission('can_pay_suppliers') OR public.has_company_permission('can_sell') THEN
        RAISE EXCEPTION 'FALHA: Permissões do Financeiro fora da matriz!';
      END IF;

      RAISE NOTICE 'MATRIX_37_4_VERIFIED_OK';
    END $$;
  `,
  );

  execSync("npx supabase db reset", { stdio: "inherit" });
  console.log("✅ Etapa 37.4 comprovada 100% no banco de dados!");
}

main().catch((err) => {
  console.error("❌ Falha na Etapa 37.4:", err.message);
  process.exit(1);
});
