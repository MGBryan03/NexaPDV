// @vitest-environment node
/**
 * Auditoria Revisão 3 §10-A (15/12/2026) — os 8 ajustes de código.
 * 1. Sem promoção de Super Admin por e-mail (platform_staff é a única
 *    autoridade; flag do perfil é espelho derivado).
 * 2. Revogação em platform_staff remove privilégios de verdade.
 * 3. provision_default_company_roles restrita (cross-tenant bloqueia).
 * 4. Reconciliação offline pelo checkout real (suspensa reconcilia,
 *    replay não duplica, sem jti bloqueia).
 * 5. Renovação supersede sem invalidar pendente legítima; venda nova
 *    com autorização antiga bloqueia; emissão transacional; teto de
 *    vendas por autorização.
 * 6. Subfunções de plano no backend nos 4 planos (estoque_avancado,
 *    pagamentos_divididos, permissoes_avancadas,
 *    personalizacao_comprovantes).
 * 7. Release exige --probe; ambiente omitido → oficial bloqueia.
 * 8. CI com PostgreSQL externo (service container) em docs/ci.
 * Banco: PGlite com TODAS as migrations (isolado, descartável).
 */
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const MIGRATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../supabase/migrations",
);

type Row = Record<string, unknown>;
let db: PGlite;
const query = async (sql: string): Promise<Row[]> => (await db.query(sql)).rows as Row[];
const one = async (sql: string): Promise<Row> => (await query(sql))[0];

async function asUser(uid: string): Promise<void> {
  await db.exec(`
    SELECT set_config('test.uid', '${uid}', false);
    SELECT set_config('test.role', 'authenticated', false);
    SELECT set_config('request.jwt.claim.role', 'authenticated', false);`);
}
async function asService(): Promise<void> {
  await db.exec(`
    SELECT set_config('test.uid', '', false);
    SELECT set_config('test.role', 'service_role', false);
    SELECT set_config('request.jwt.claim.role', 'service_role', false);`);
}

const PLANS = ["essencial", "pro", "business", "enterprise"] as const;
const companyOf = (i: number) => `11111111-1111-4111-8111-11111111111${i}`;
const ownerOf = (i: number) => `22222222-2222-4222-8222-22222222222${i}`;
const productOf = (i: number) => `33333333-3333-4333-8333-33333333333${i}`;
const STAFF = "99999999-9999-4999-8999-999999999991";
let opSeq = 0;
const nextOp = () => `aaaaaaaa-aaaa-4aaa-8aaa-${String(++opSeq).padStart(12, "0")}`;

function checkoutSql(opts: {
  company: number;
  payments: string;
  op?: string;
  offlineTerminal?: string;
  offlineCreated?: string;
  jti?: string | null;
  splitPeople?: number;
}): string {
  const op = opts.op ?? nextOp();
  return `SELECT * FROM public.checkout_sale_v2(
    _items => '[{"id":"${productOf(opts.company)}","qty":1,"price":10}]'::jsonb,
    _payments => '${opts.payments}'::jsonb,
    _split_people => ${opts.splitPeople ?? 1},
    _idempotency_key => '${op}', _client_operation_id => '${op}'
    ${opts.offlineTerminal ? `, _offline_terminal_id => '${opts.offlineTerminal}'` : ""}
    ${opts.offlineCreated ? `, _offline_created_at => ${opts.offlineCreated}` : ""}
    ${opts.jti ? `, _offline_auth_jti => '${opts.jti}'::uuid` : ""})`;
}
const CASH = `[{"method":"dinheiro","amount":10,"status":"manual_registered"}]`;
const SPLIT = `[{"method":"dinheiro","amount":5,"status":"manual_registered"},{"method":"pix","amount":5,"status":"manual_registered"}]`;

beforeAll(async () => {
  db = new PGlite({ extensions: { pgcrypto, pg_trgm } });
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE ROLE supabase_admin; CREATE ROLE authenticator;
    CREATE SCHEMA auth; CREATE SCHEMA extensions; CREATE SCHEMA realtime;
    CREATE TABLE auth.users (
      id uuid PRIMARY KEY, email text,
      raw_user_meta_data jsonb DEFAULT '{}', created_at timestamptz DEFAULT now());
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('test.uid', true), '')::uuid $$;
    CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$
      SELECT COALESCE(NULLIF(current_setting('test.role', true), ''), 'authenticated') $$;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
    CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
  `);
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
  expect(files).toContain("202612150011_audit_rev3_security.sql");
  for (const file of files) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  // 4 empresas, uma por plano, com proprietário e produto.
  for (let i = 0; i < 4; i++) {
    await asService();
    await db.exec(`
      INSERT INTO auth.users (id, email) VALUES ('${ownerOf(i)}', 'dono${i}@nexa.local');
      INSERT INTO public.companies (id, name, timezone)
      VALUES ('${companyOf(i)}', 'Empresa ${PLANS[i]}', 'America/Sao_Paulo');
      INSERT INTO public.user_profiles (id, company_id, role, status, full_name, email)
      VALUES ('${ownerOf(i)}', '${companyOf(i)}', 'proprietario', 'ativo',
              'Dono ${PLANS[i]}', 'dono${i}@nexa.local');
      INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
      VALUES ('${companyOf(i)}', '${PLANS[i]}', 'active');
      INSERT INTO public.products (id, company_id, name, barcode, price, cost, stock, active, sync_online)
      VALUES ('${productOf(i)}', '${companyOf(i)}', 'Produto ${PLANS[i]}',
              '789200${i}', 10, 5, 500, true, true);
    `);
    await asUser(ownerOf(i));
    await query(
      `SELECT public.open_cash_session_tx(0, NULL::uuid, 'PDV-${i}', 'Turno rev3', false) AS r`,
    );
  }
  await asService();
}, 180_000);

afterAll(async () => {
  await db.close();
});

describe("Revisão 3 §6.1/§6.2 — Super Admin só via platform_staff", () => {
  it("1. alterar e-mail do perfil para o do responsável NÃO promove; flag direta bloqueia", async () => {
    await asUser(ownerOf(0));
    await query(
      `UPDATE public.user_profiles SET email = 'miguel2002.oliveira@outlook.com' WHERE id = '${ownerOf(0)}'`,
    );
    expect((await one(`SELECT public.is_nexa_admin() AS v`)).v).toBe(false);
    expect((await one(`SELECT public.get_platform_role() AS v`)).v).toBeNull();
    const profile = await one(
      `SELECT is_superadmin FROM public.user_profiles WHERE id = '${ownerOf(0)}'`,
    );
    expect(profile.is_superadmin).toBe(false);
    await expect(
      db.query(`UPDATE public.user_profiles SET is_superadmin = true WHERE id = '${ownerOf(0)}'`),
    ).rejects.toThrow(/§6\.1|privilégio|Violação de segurança/);
    // Trigger de promoção por e-mail não existe mais.
    const trg = await query(
      `SELECT tgname FROM pg_trigger WHERE tgname = 'trg_promote_official_superadmin'`,
    );
    expect(trg).toHaveLength(0);
    await asService();
    await query(
      `UPDATE public.user_profiles SET email = 'dono0@nexa.local' WHERE id = '${ownerOf(0)}'`,
    );
  });

  it("2. concessão legítima funciona e revogação remove de verdade (flag é espelho)", async () => {
    await asService();
    await db.exec(`
      INSERT INTO auth.users (id, email) VALUES ('${STAFF}', 'staff@nexa.local');
      INSERT INTO public.user_profiles (id, company_id, role, status, full_name, is_superadmin)
      VALUES ('${STAFF}', '${companyOf(0)}', 'operador', 'ativo', 'Staff', true);
    `);
    // Flag escrita sem platform_staff é normalizada para false.
    expect(
      (await one(`SELECT is_superadmin FROM public.user_profiles WHERE id = '${STAFF}'`))
        .is_superadmin,
    ).toBe(false);
    await asUser(STAFF);
    expect((await one(`SELECT public.is_nexa_superadmin_actor() AS v`)).v).toBe(false);

    // Concessão pela operação administrativa controlada.
    await asService();
    await query(
      `INSERT INTO public.platform_staff (user_id, platform_role, active) VALUES ('${STAFF}', 'nexa_admin', true)`,
    );
    await asUser(STAFF);
    expect((await one(`SELECT public.is_nexa_superadmin_actor() AS v`)).v).toBe(true);
    expect((await one(`SELECT public.get_platform_role() AS v`)).v).toBe("nexa_admin");
    expect(
      (await one(`SELECT is_superadmin FROM public.user_profiles WHERE id = '${STAFF}'`))
        .is_superadmin,
    ).toBe(true);

    // Revogação: privilégio some em todas as leituras, inclusive espelho.
    await asService();
    await query(`UPDATE public.platform_staff SET active = false WHERE user_id = '${STAFF}'`);
    await asUser(STAFF);
    expect((await one(`SELECT public.is_nexa_superadmin_actor() AS v`)).v).toBe(false);
    expect((await one(`SELECT public.get_platform_role() AS v`)).v).toBeNull();
    expect((await one(`SELECT public.is_nexa_admin() AS v`)).v).toBe(false);
    expect(
      (await one(`SELECT is_superadmin FROM public.user_profiles WHERE id = '${STAFF}'`))
        .is_superadmin,
    ).toBe(false);
    expect(
      (await one(`SELECT public.company_feature_enabled('${companyOf(0)}', 'nexa_fiscal') AS v`)).v,
    ).toBe(false);
  });
});

describe("Revisão 3 §6.2 — provisionamento de cargos restrito", () => {
  it("3. cross-tenant bloqueia; própria empresa e criação interna funcionam", async () => {
    await asUser(ownerOf(0));
    await expect(
      db.query(`SELECT public.provision_default_company_roles('${companyOf(1)}'::uuid)`),
    ).rejects.toThrow(/§6\.2/);
    await expect(
      db.query(`SELECT public.seed_default_company_roles('${companyOf(1)}'::uuid)`),
    ).rejects.toThrow(/§6\.2/);
    // Admin autorizado da própria empresa: idempotente.
    await query(`SELECT public.provision_default_company_roles('${companyOf(0)}'::uuid)`);
    const roles = await one(`SELECT public.list_company_roles() AS r`);
    expect((roles.r as Row[]).length).toBeGreaterThanOrEqual(5);
    // Empresa nova nasce com os 5 cargos canônicos (processo interno).
    await asService();
    const newCompany = "44444444-4444-4444-8444-444444444444";
    await query(
      `INSERT INTO public.companies (id, name, timezone) VALUES ('${newCompany}', 'Nova Rev3', 'America/Sao_Paulo')`,
    );
    const count = await one(
      `SELECT count(*)::int AS c FROM public.company_roles WHERE company_id = '${newCompany}' AND is_system`,
    );
    expect(count.c).toBe(5);
  });
});

describe("Revisão 3 §6.3 — offline pelo checkout real + renovação + teto", () => {
  const ENT = 3;
  let jti1 = "";
  let jti2 = "";

  it("4+5. suspensa reconcilia pelo checkout; replay não duplica; sem jti bloqueia", async () => {
    await asService();
    await query(
      `UPDATE public.companies SET release_channel = 'pilot', offline_authorized = true,
         enabled_modules = enabled_modules || '["offline"]'::jsonb
       WHERE id = '${companyOf(ENT)}'`,
    );
    const issued = await one(
      `SELECT public.issue_offline_authorization(
         gen_random_uuid(), '${companyOf(ENT)}', '${ownerOf(ENT)}', 'TERM-ENT',
         'nexa-offline-p256-v1',
         '{"can_sell":true,"can_apply_discount":true,"max_discount_percent":100}'::jsonb,
         '{"max_offline_sales":2}'::jsonb,
         now() - interval '2 hours', now() + interval '10 hours', 'sig-1') AS jti`,
    );
    jti1 = issued.jti as string;
    expect(jti1).toBeTruthy();
    // Cliente autenticado não emite autorização.
    await asUser(ownerOf(ENT));
    await expect(
      db.query(
        `SELECT public.issue_offline_authorization(gen_random_uuid(), '${companyOf(ENT)}',
           '${ownerOf(ENT)}', 'TERM-ENT', 'k', '{}'::jsonb, '{}'::jsonb,
           now(), now() + interval '1 hour', 'sig-x')`,
      ),
    ).rejects.toThrow(/§6\.3/);
    // Emissão inválida não persiste nada (transacional).
    await asService();
    await expect(
      db.query(
        `SELECT public.issue_offline_authorization(gen_random_uuid(), '${companyOf(ENT)}',
           '${ownerOf(ENT)}', 'TERM-ENT', 'k', '{}'::jsonb, '{}'::jsonb,
           now(), now() - interval '1 hour', 'sig-x')`,
      ),
    ).rejects.toThrow(/inválida/);

    // Licença suspensa DEPOIS da venda offline legítima.
    await query(
      `UPDATE public.saas_subscriptions SET status = 'suspended' WHERE company_id = '${companyOf(ENT)}'`,
    );
    await asUser(ownerOf(ENT));
    const op = nextOp();
    const sale = await one(
      checkoutSql({
        company: ENT,
        payments: CASH,
        op,
        offlineTerminal: "TERM-ENT",
        offlineCreated: "now() - interval '1 hour'",
        jti: jti1,
      }),
    );
    expect(Number(sale.total)).toBe(10);
    expect(sale.idempotent_replay).toBe(false);
    // Reenvio não duplica.
    const replay = await one(
      checkoutSql({
        company: ENT,
        payments: CASH,
        op,
        offlineTerminal: "TERM-ENT",
        offlineCreated: "now() - interval '1 hour'",
        jti: jti1,
      }),
    );
    expect(replay.idempotent_replay).toBe(true);
    expect(replay.sale_id).toBe(sale.sale_id);
    // Sem jti: checkout real bloqueia (não só o INSERT).
    await expect(
      db.query(
        checkoutSql({
          company: ENT,
          payments: CASH,
          offlineTerminal: "TERM-ENT",
          offlineCreated: "now() - interval '30 minutes'",
        }),
      ),
    ).rejects.toThrow(/§5\.2/);
  });

  it("5. renovação supersede: pendente anterior reconcilia, venda nova com a antiga bloqueia, teto bloqueia", async () => {
    await asService();
    const issued = await one(
      `SELECT public.issue_offline_authorization(
         gen_random_uuid(), '${companyOf(ENT)}', '${ownerOf(ENT)}', 'TERM-ENT',
         'nexa-offline-p256-v1',
         '{"can_sell":true,"can_apply_discount":true,"max_discount_percent":100}'::jsonb,
         '{"max_offline_sales":50}'::jsonb,
         now(), now() + interval '10 hours', 'sig-2') AS jti`,
    );
    jti2 = issued.jti as string;
    const old = await one(
      `SELECT revoked_at, superseded_at FROM public.offline_authorizations WHERE jti = '${jti1}'`,
    );
    expect(old.revoked_at).toBeNull();
    expect(old.superseded_at).toBeTruthy();

    await asUser(ownerOf(ENT));
    // Venda NOVA (criada após a renovação) com a autorização antiga.
    await expect(
      db.query(
        checkoutSql({
          company: ENT,
          payments: CASH,
          offlineTerminal: "TERM-ENT",
          offlineCreated: "now() + interval '5 minutes'",
          jti: jti1,
        }),
      ),
    ).rejects.toThrow(/§6\.3|substituída/);
    // Pendente legítima criada antes da renovação: reconcilia (2ª do teto).
    const pending = await one(
      checkoutSql({
        company: ENT,
        payments: CASH,
        offlineTerminal: "TERM-ENT",
        offlineCreated: "now() - interval '30 minutes'",
        jti: jti1,
      }),
    );
    expect(Number(pending.total)).toBe(10);
    // Teto da autorização antiga (2 vendas) atingido: bloqueia.
    await expect(
      db.query(
        checkoutSql({
          company: ENT,
          payments: CASH,
          offlineTerminal: "TERM-ENT",
          offlineCreated: "now() - interval '20 minutes'",
          jti: jti1,
        }),
      ),
    ).rejects.toThrow(/limite máximo de vendas/);
    // Autorização vigente segue operando.
    const fresh = await one(
      checkoutSql({
        company: ENT,
        payments: CASH,
        offlineTerminal: "TERM-ENT",
        offlineCreated: "now() + interval '1 minute'",
        jti: jti2,
      }),
    );
    expect(Number(fresh.total)).toBe(10);
    await asService();
    await query(
      `UPDATE public.saas_subscriptions SET status = 'active' WHERE company_id = '${companyOf(ENT)}'`,
    );
  });
});

describe("Revisão 3 §6.4 — subfunções de plano no backend (4 planos)", () => {
  it("6. pagamentos_divididos: Essencial rejeitado no checkout, Pro+ aceito", async () => {
    for (let i = 0; i < 4; i++) {
      await asUser(ownerOf(i));
      if (i === 0) {
        await expect(db.query(checkoutSql({ company: i, payments: SPLIT }))).rejects.toThrow(
          /pagamentos_divididos/,
        );
        await expect(
          db.query(checkoutSql({ company: i, payments: CASH, splitPeople: 2 })),
        ).rejects.toThrow(/pagamentos_divididos/);
        // Forma única continua vendendo no Essencial.
        const ok = await one(checkoutSql({ company: i, payments: CASH }));
        expect(Number(ok.total)).toBe(10);
      } else {
        const ok = await one(checkoutSql({ company: i, payments: SPLIT }));
        expect(Number(ok.total)).toBe(10);
      }
    }
  });

  it("6. estoque_avancado: inventário físico e lotes só Pro+", async () => {
    for (let i = 0; i < 4; i++) {
      await asUser(ownerOf(i));
      const stock = await one(`SELECT stock FROM public.products WHERE id = '${productOf(i)}'`);
      if (i === 0) {
        await expect(
          db.query(
            `SELECT public.adjust_stock('${productOf(i)}'::uuid, 'adjust', ${stock.stock}, 'Inventário rev3')`,
          ),
        ).rejects.toThrow(/estoque_avancado/);
        await expect(
          db.query(
            `INSERT INTO public.product_batches (company_id, product_id, batch_number)
             VALUES ('${companyOf(i)}', '${productOf(i)}', 'LOTE-REV3')`,
          ),
        ).rejects.toThrow(/estoque_avancado/);
        // Estoque básico do Essencial continua: entrada manual.
        await query(
          `SELECT public.adjust_stock('${productOf(i)}'::uuid, 'in', 1, 'Entrada básica rev3')`,
        );
      } else {
        await query(
          `SELECT public.adjust_stock('${productOf(i)}'::uuid, 'adjust', ${stock.stock}, 'Inventário rev3')`,
        );
        await query(
          `INSERT INTO public.product_batches (company_id, product_id, batch_number)
           VALUES ('${companyOf(i)}', '${productOf(i)}', 'LOTE-REV3-${i}')`,
        );
      }
    }
  });

  it("6. permissoes_avancadas: cargo personalizado/matriz só Pro+", async () => {
    for (let i = 0; i < 4; i++) {
      await asUser(ownerOf(i));
      const sql = `SELECT public.upsert_company_role(NULL, 'Cargo Rev3 ${i}', true, false,
        false, false, 'none', 'none', 0, 'own', false, 'none', false) AS id`;
      if (i === 0) {
        await expect(db.query(sql)).rejects.toThrow(/permissoes_avancadas/);
        await expect(
          db.query(
            `UPDATE public.company_roles SET can_view_costs = true
              WHERE company_id = '${companyOf(i)}' AND slug = 'caixa'`,
          ),
        ).rejects.toThrow(/permissoes_avancadas/);
      } else {
        const role = await one(sql);
        expect(role.id).toBeTruthy();
      }
    }
  });

  it("6. personalizacao_comprovantes: rodapé/logo só Pro+; identidade básica no Essencial", async () => {
    for (let i = 0; i < 4; i++) {
      await asUser(ownerOf(i));
      await query(
        `INSERT INTO public.receipt_settings (company_id, store_name)
         VALUES ('${companyOf(i)}', 'Loja ${PLANS[i]}')
         ON CONFLICT (company_id) DO UPDATE SET store_name = EXCLUDED.store_name`,
      );
      if (i === 0) {
        await expect(
          db.query(
            `UPDATE public.receipt_settings SET footer_message = 'Volte sempre, cliente VIP!'
              WHERE company_id = '${companyOf(i)}'`,
          ),
        ).rejects.toThrow(/personalizacao_comprovantes/);
      } else {
        await query(
          `UPDATE public.receipt_settings SET footer_message = 'Volte sempre, cliente VIP!'
            WHERE company_id = '${companyOf(i)}'`,
        );
      }
    }
  });
});

describe("Revisão 3 §4.1/§7 — release com probe e CI com PostgreSQL externo", () => {
  it("7. ambiente omitido apontando ao oficial bloqueia; release exige --probe", () => {
    const run = (env: Record<string, string>) =>
      spawnSync("node", ["scripts/check-env.mjs"], {
        encoding: "utf8",
        env: { ...process.env, VITE_SUPABASE_ANON_KEY: "sb_publishable_abc123def456", ...env },
      });
    expect(
      run({
        VITE_APP_ENV: "",
        VITE_SUPABASE_URL: "https://ynmigmkgvcdlzwhcoejn.supabase.co",
        VITE_SUPABASE_PROJECT_REF: "ynmigmkgvcdlzwhcoejn",
      }).status,
    ).toBe(1);
    expect(
      run({
        VITE_APP_ENV: "",
        VITE_SUPABASE_URL: "https://egfnckltqroptiefzacz.supabase.co",
        VITE_SUPABASE_PROJECT_REF: "egfnckltqroptiefzacz",
      }).status,
    ).toBe(0);
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts["release:check"]).toContain("--publication --probe");
    expect(pkg.scripts["desktop:dist"]).toContain("--publication --probe");
    expect(pkg.scripts["build:dev"]).not.toContain("--probe");
    expect(readFileSync("docs/DEPLOYMENT.md", "utf8")).toContain("release:check");
  });

  it("8. workflow em docs/ci conecta PostgreSQL externo ao job de concorrência", () => {
    const wf = readFileSync("docs/ci/ci-quality-gate.yml", "utf8");
    const database = wf.slice(wf.indexOf("  database:"), wf.indexOf("  e2e:"));
    expect(database).toContain("services:");
    expect(database).toContain("image: postgres:16");
    expect(database).toContain("pg_isready");
    expect(database).toContain("PHASE39_PG_HOST: 127.0.0.1");
    expect(database).toContain("PHASE39_PG_DATABASE: nexa39");
    expect(database).toContain("set -o pipefail");
    // Homologação não é substituída por build dev para verde.
    expect(wf).toContain("VITE_APP_ENV: staging");
    expect(wf).not.toContain("build:dev");
    const script = readFileSync("scripts/phase39-real-pg-concurrency.mjs", "utf8");
    expect(script).toContain("PHASE39_PG_HOST");
  });

  it("front/Edge não leem mais a flag is_superadmin como autoridade", () => {
    for (const file of [
      "src/hooks/usePermissions.ts",
      "src/lib/data.ts",
      "src/routes/_authenticated/route.tsx",
      "src/routes/_authenticated/suporte.tsx",
      "supabase/functions/_shared/security.ts",
      "supabase/functions/nexapdv-fiscal/index.ts",
      "supabase/functions/nexapdv-offline-auth/index.ts",
    ]) {
      const src = readFileSync(file, "utf8");
      expect(src, file).not.toMatch(
        /profile\?\.is_superadmin|membership\.is_superadmin|profileIsSuperadmin/,
      );
      expect(src, file).not.toContain("is_superadmin,");
    }
    const offline = readFileSync("supabase/functions/nexapdv-offline-auth/index.ts", "utf8");
    expect(offline).toContain("issue_offline_authorization");
    expect(offline).toContain("autorização não emitida");
  });
});
