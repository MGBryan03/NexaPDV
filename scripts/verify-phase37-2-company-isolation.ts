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
  console.log(
    "🏢 Validando Etapa 37.2 — Identificação da Empresa Atual e Bloqueio Cross-Tenant...",
  );
  const container = getDbContainer();

  psql(
    container,
    `
    DO $$
    DECLARE
      v_user_a uuid := '11111111-1111-1111-1111-111111111111';
      v_comp_a uuid := 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
      v_comp_b uuid := 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
      v_comp_c uuid := 'cccccccc-cccc-cccc-cccc-cccccccccccc';
      v_prod_a uuid := 'dddddddd-dddd-dddd-dddd-dddddddddddd';
      v_blocked boolean;
    BEGIN
      INSERT INTO auth.users (id, email, raw_user_meta_data, created_at, updated_at, aud, role)
      VALUES (v_user_a, 'owner372@nexa.local', '{}'::jsonb, now(), now(), 'authenticated', 'authenticated')
      ON CONFLICT (id) DO NOTHING;

      INSERT INTO public.companies (id, name, manager_pin, enabled_modules)
      VALUES
        (v_comp_a, 'Matriz A', '1234', '["pdv"]'::jsonb),
        (v_comp_b, 'Filial B (Autorizada)', '1234', '["pdv","fiscal"]'::jsonb),
        (v_comp_c, 'Concorrente C (Proibida)', '9999', '["pdv","fiscal"]'::jsonb);

      UPDATE public.user_profiles SET company_id = v_comp_a, role = 'proprietario', status = 'ativo' WHERE id = v_user_a;
      IF NOT FOUND THEN
        INSERT INTO public.user_profiles (id, company_id, email, role, status) VALUES (v_user_a, v_comp_a, 'owner372@nexa.local', 'proprietario', 'ativo');
      END IF;

      INSERT INTO public.user_company_memberships (user_id, company_id, role, status)
      VALUES (v_user_a, v_comp_b, 'proprietario', 'ativo');

      INSERT INTO public.products (id, company_id, name, price, stock, active)
      VALUES (v_prod_a, v_comp_a, 'Produto Matriz A', 10.00, 50, true);

      PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
      PERFORM set_config('role', 'authenticated', true);

      -- 1. Impede alteração indevida de company_id em user_profiles
      v_blocked := false;
      BEGIN
        UPDATE public.user_profiles SET company_id = v_comp_c WHERE id = v_user_a;
      EXCEPTION WHEN OTHERS THEN
        v_blocked := true;
      END;
      IF NOT v_blocked AND (SELECT company_id FROM public.user_profiles WHERE id = v_user_a) <> v_comp_a THEN
        RAISE EXCEPTION 'FALHA: Alteração direta de company_id em user_profiles foi permitida!';
      END IF;

      -- 2. Impede transferência indevida de registro entre empresas
      v_blocked := false;
      BEGIN
        UPDATE public.products SET company_id = v_comp_c WHERE id = v_prod_a;
      EXCEPTION WHEN OTHERS THEN
        v_blocked := true;
      END;
      IF NOT v_blocked THEN
        RAISE EXCEPTION 'FALHA: Transferência de registro entre empresas foi permitida!';
      END IF;

      -- 3. Impede inserção forjando company_id de outro estabelecimento
      v_blocked := false;
      BEGIN
        INSERT INTO public.products (company_id, name, price, stock, active)
        VALUES (v_comp_c, 'Invasão C', 10.00, 5, true);
      EXCEPTION WHEN OTHERS THEN
        v_blocked := true;
      END;
      IF NOT v_blocked THEN
        RAISE EXCEPTION 'FALHA: Inserção com company_id forjado foi permitida!';
      END IF;

      -- 4. Impede RPC SECURITY DEFINER com p_company_id forjado
      v_blocked := false;
      BEGIN
        PERFORM public.record_sale_payments_tx(v_comp_c, gen_random_uuid(), 100, '[]'::jsonb, 'pdv');
      EXCEPTION WHEN OTHERS THEN
        v_blocked := true;
      END;
      IF NOT v_blocked THEN
        RAISE EXCEPTION 'FALHA: RPC record_sale_payments_tx aceitou p_company_id de outra empresa!';
      END IF;

      -- 5. Impede acesso a módulos de outro estabelecimento
      IF public.has_company_module('fiscal') THEN
        RAISE EXCEPTION 'FALHA: Matriz A não possui módulo fiscal, mas retornou true!';
      END IF;

      -- 6. Impede criação direta de vínculo não autorizado
      v_blocked := false;
      BEGIN
        INSERT INTO public.user_company_memberships (user_id, company_id, role, status)
        VALUES (v_user_a, v_comp_c, 'proprietario', 'ativo');
      EXCEPTION WHEN OTHERS THEN
        v_blocked := true;
      END;
      IF NOT v_blocked THEN
        RAISE EXCEPTION 'FALHA: Criação direta de vínculo não autorizado foi permitida!';
      END IF;

      -- 7. Valida troca segura de contexto (bloqueia C, autoriza B)
      v_blocked := false;
      BEGIN
        PERFORM public.switch_active_company(v_comp_c);
      EXCEPTION WHEN OTHERS THEN
        v_blocked := true;
      END;
      IF NOT v_blocked THEN
        RAISE EXCEPTION 'FALHA: switch_active_company permitiu trocar para empresa sem vínculo!';
      END IF;

      PERFORM public.switch_active_company(v_comp_b);
      IF public.current_company_id() <> v_comp_b OR NOT public.has_company_module('fiscal') THEN
        RAISE EXCEPTION 'FALHA: switch_active_company não alternou corretamente para Filial B autorizada!';
      END IF;

      -- 8. Desativar associação revoga acesso imediatamente
      RESET role;
      UPDATE public.user_company_memberships SET status = 'inativo' WHERE user_id = v_user_a AND company_id = v_comp_b;
      PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
      IF public.current_company_id() IS NOT NULL THEN
        RAISE EXCEPTION 'FALHA: Associação desativada ainda retornou current_company_id!';
      END IF;

      RAISE NOTICE 'COMPANY_37_2_OK';
    END $$;
  `,
  );

  execSync("npx supabase db reset", { stdio: "inherit" });
  console.log("✅ Etapa 37.2 comprovada 100% no banco de dados!");
}

main().catch((err) => {
  console.error("❌ Falha na Etapa 37.2:", err.message);
  process.exit(1);
});
