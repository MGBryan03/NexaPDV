// @vitest-environment node
/**
 * Auditoria Revisão 2 §5.1–§5.4 — Unidade C.
 * §5.1 ambientes (front + check-env, sem rede e sem tocar no oficial),
 * §5.2 exceção offline só com autorização legítima (7 situações do PDF),
 * §5.3 somente-consulta com licença suspensa + CRM/operacoes no plano,
 * §5.4 CI (Playwright com vars de homologação, pipefail no tee).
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
import {
  AUTHORIZED_PRODUCTION_SUPABASE_REF,
  DEVELOPMENT_SUPABASE_REF,
  validateEnvConfig,
} from "@/lib/env";
import { evaluateFeatureAccess } from "@/lib/commercial-catalog";

const PROD = AUTHORIZED_PRODUCTION_SUPABASE_REF;
const DEV = DEVELOPMENT_SUPABASE_REF;
const STAGING = "abcdefghijklmnopqrst";
const KEY = "sb_publishable_abc123def456";
const url = (ref: string) => `https://${ref}.supabase.co`;

describe("Revisão 2 §5.1 — identificação dos ambientes Supabase", () => {
  it("refs oficiais: produção é o oficial, egfn é desenvolvimento", () => {
    expect(PROD).toBe("ynmigmkgvcdlzwhcoejn");
    expect(DEV).toBe("egfnckltqroptiefzacz");
  });

  it("cenários obrigatórios no validador do front", () => {
    // dev como produção: REJEITADO
    expect(() =>
      validateEnvConfig({ appEnv: "production", supabaseUrl: url(DEV), supabaseAnonKey: KEY }),
    ).toThrow(/não é o projeto de produção autorizado/);
    // oficial como produção: aceito
    expect(
      validateEnvConfig({ appEnv: "production", supabaseUrl: url(PROD), supabaseAnonKey: KEY })
        .supabaseUrl,
    ).toBe(url(PROD));
    // dev como development: aceito
    expect(
      validateEnvConfig({ appEnv: "development", supabaseUrl: url(DEV), supabaseAnonKey: KEY })
        .supabaseUrl,
    ).toBe(url(DEV));
    // dev como staging: rejeitado
    expect(() =>
      validateEnvConfig({
        appEnv: "staging",
        supabaseUrl: url(DEV),
        supabaseAnonKey: KEY,
        supabaseProjectRef: DEV,
      }),
    ).toThrow(/desenvolvimento/);
    // oficial como development/staging: rejeitado
    expect(() =>
      validateEnvConfig({ appEnv: "development", supabaseUrl: url(PROD), supabaseAnonKey: KEY }),
    ).toThrow(/oficial de produção/);
    expect(() =>
      validateEnvConfig({
        appEnv: "staging",
        supabaseUrl: url(PROD),
        supabaseAnonKey: KEY,
        supabaseProjectRef: PROD,
      }),
    ).toThrow(/oficial de produção/);
    // staging isolado com ref explícito: aceito
    expect(
      validateEnvConfig({
        appEnv: "staging",
        supabaseUrl: url(STAGING),
        supabaseAnonKey: KEY,
        supabaseProjectRef: STAGING,
      }).supabaseUrl,
    ).toBe(url(STAGING));
  });

  it("check-env.mjs espelha os cenários e --probe é opt-in (sem flag, sem rede)", () => {
    const run = (env: string, ref: string, extra: string[] = []) =>
      spawnSync("node", ["scripts/check-env.mjs", ...extra], {
        encoding: "utf8",
        env: {
          ...process.env,
          VITE_APP_ENV: env,
          VITE_SUPABASE_URL: url(ref),
          VITE_SUPABASE_ANON_KEY: KEY,
          VITE_SUPABASE_PROJECT_REF: ref,
        },
      });
    expect(run("production", DEV).status).toBe(1);
    expect(run("production", PROD).status).toBe(0);
    expect(run("development", DEV).status).toBe(0);
    expect(run("staging", DEV).status).toBe(1);
    expect(run("development", PROD).status).toBe(1);
    expect(run("staging", PROD).status).toBe(1);
    expect(run("staging", STAGING).status).toBe(0);
    const src = readFileSync("scripts/check-env.mjs", "utf8");
    expect(src).toContain('"--probe"');
    expect(src).toContain("/rest/v1/");
    // config.toml documenta egfn = desenvolvimento
    const toml = readFileSync("supabase/config.toml", "utf8");
    expect(toml).toContain('project_id = "egfnckltqroptiefzacz"');
    expect(toml).toContain("DESENVOLVIMENTO");
    expect(toml).toContain(PROD);
  });
});

describe("Revisão 2 §5.4 — CI", () => {
  it("Playwright recebe vars de homologação e concorrência usa pipefail (docs/ci = workflows)", () => {
    for (const file of ["docs/ci/ci-quality-gate.yml", ".github/workflows/ci-quality-gate.yml"]) {
      const wf = readFileSync(file, "utf8");
      const e2e = wf.slice(wf.indexOf("  e2e:"));
      expect(e2e, file).toContain("VITE_APP_ENV: staging");
      expect(e2e, file).toContain("VITE_SUPABASE_URL: ${{ vars.VITE_SUPABASE_URL }}");
      expect(e2e, file).toContain("VITE_SUPABASE_ANON_KEY: ${{ vars.VITE_SUPABASE_ANON_KEY }}");
      expect(e2e, file).toContain(
        "VITE_SUPABASE_PROJECT_REF: ${{ vars.VITE_SUPABASE_PROJECT_REF }}",
      );
      expect(wf, file).toContain("set -o pipefail");
      expect(wf, file).toContain("commercial-approval");
    }
    // Os refs oficial/dev só vivem no cabeçalho da cópia ATIVA; a
    // referência em docs/ci foi limpa deles (16/12/2026) e o corpo
    // YAML dos dois arquivos é idêntico (garantido em
    // residual-prepilot-u3-ci-env.test.ts).
    const active = readFileSync(".github/workflows/ci-quality-gate.yml", "utf8");
    expect(active).toContain(PROD);
    expect(active).toContain(DEV);
    // Revisão 3 §10-A item 8: o job database usa o Postgres do
    // service container (PHASE39_PG_*) nas duas cópias.
    const docsCi = readFileSync("docs/ci/ci-quality-gate.yml", "utf8");
    expect(docsCi).toContain("services:");
    expect(docsCi).toContain("image: postgres:16");
    expect(docsCi).toContain("PHASE39_PG_HOST: 127.0.0.1");
  });
});

describe("Revisão 2 §5.3 + auditoria planos — CRM/segmento só Business+ (front)", () => {
  const base = {
    channel: "stable" as const,
    enabledModules: ["customers", "segment_ops"],
    licenseCanWrite: true,
    userAuthorized: true,
    companyActive: true,
  };
  it("crm e operacoes exigem plano Business+; operacoes também segment_ops do segmento", () => {
    // Card Business: CRM/fiado e módulo específico do segmento.
    // Concessão segment_ops preservada fora do plano não ativa.
    const plan = ["pdv", "products", "customers", "cash", "finance", "reports", "purchases"];
    expect(evaluateFeatureAccess("crm", { ...base, planModules: plan }).allowed).toBe(true);
    expect(evaluateFeatureAccess("operacoes", { ...base, planModules: plan }).allowed).toBe(false);
    expect(
      evaluateFeatureAccess("operacoes", { ...base, planModules: [...plan, "segment_ops"] })
        .allowed,
    ).toBe(true);
    expect(
      evaluateFeatureAccess("operacoes", {
        ...base,
        enabledModules: ["customers"],
        planModules: [...plan, "segment_ops"],
      }).allowed,
    ).toBe(false);
    // Superadmin total preservado.
    expect(
      evaluateFeatureAccess("operacoes", { ...base, planModules: [], isSuperadmin: true }).allowed,
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Banco (PGlite, todas as migrations)
// ---------------------------------------------------------------------------
const COMPANY_A = "11111111-1111-4111-8111-111111111111";
const COMPANY_B = "55555555-5555-4555-8555-555555555555";
const USER_A = "22222222-2222-4222-8222-222222222222";
const USER_B = "66666666-6666-4666-8666-666666666666";
const SUPER = "99999999-9999-4999-8999-999999999999";
const PRODUCT_A = "33333333-3333-4333-8333-333333333333";
const MIGRATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../supabase/migrations",
);

type Row = Record<string, unknown>;
let db: PGlite;
let jtiA = "";
let jtiExpired = "";
let jtiB = "";
let opSeq = 0;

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

function offlineSaleSql(over: Partial<Record<string, string>> = {}): string {
  opSeq += 1;
  const v = {
    company: COMPANY_A,
    user: USER_A,
    terminal: "'TERM-A'",
    jti: `'${jtiA}'`,
    created: "now() - interval '1 hour'",
    op: `'aaaaaaaa-aaaa-4aaa-8aaa-${String(opSeq).padStart(12, "0")}'`,
    ...over,
  };
  return `INSERT INTO public.sales (company_id, user_id, total, payment_method,
      synced_from_offline, client_operation_id, offline_terminal_id,
      offline_auth_jti, offline_created_at)
    VALUES ('${v.company}', '${v.user}', 10, 'dinheiro', true,
      ${v.op}, ${v.terminal}, ${v.jti}, ${v.created}) RETURNING id`;
}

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
  expect(files).toContain("202612150006_audit_rev2_offline_authorized_and_readonly.sql");
  for (const file of files) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }
  await db.exec(`
    INSERT INTO auth.users (id, email) VALUES
      ('${USER_A}', 'a@nexa.local'), ('${USER_B}', 'b@nexa.local'),
      ('${SUPER}', 'super@nexa.local');
    INSERT INTO public.companies (id, name, timezone) VALUES
      ('${COMPANY_A}', 'Empresa A Rev2', 'America/Sao_Paulo'),
      ('${COMPANY_B}', 'Empresa B Rev2', 'America/Sao_Paulo');
    INSERT INTO public.user_profiles (id, company_id, role, status, full_name, is_superadmin) VALUES
      ('${USER_A}', '${COMPANY_A}', 'admin', 'ativo', 'Operador A', false),
      ('${USER_B}', '${COMPANY_B}', 'admin', 'ativo', 'Operador B', false),
      ('${SUPER}', '${COMPANY_A}', 'admin', 'ativo', 'Superadmin', false);
    -- Revisão 3 §6.1: superadmin só via platform_staff.
    INSERT INTO public.platform_staff (user_id, platform_role, active)
    VALUES ('${SUPER}', 'nexa_admin', true);
    INSERT INTO public.products (id, company_id, name, barcode, price, cost, stock, active, sync_online)
    VALUES ('${PRODUCT_A}', '${COMPANY_A}', 'Produto A', '7891001', 10, 5, 50, true, true);
    INSERT INTO public.offline_terminals (company_id, terminal_id, status) VALUES
      ('${COMPANY_A}', 'TERM-A', 'active'),
      ('${COMPANY_B}', 'TERM-B', 'active');
  `);
  await asService();
  jtiA = (
    await one(
      `INSERT INTO public.offline_authorizations
         (company_id, user_id, terminal_id, issued_at, expires_at, signature)
       VALUES ('${COMPANY_A}', '${USER_A}', 'TERM-A',
               now() - interval '2 hours', now() + interval '10 hours', 'sig-a')
       RETURNING jti`,
    )
  ).jti as string;
  jtiExpired = (
    await one(
      `INSERT INTO public.offline_authorizations
         (company_id, user_id, terminal_id, issued_at, expires_at, signature)
       VALUES ('${COMPANY_A}', '${USER_A}', 'TERM-A',
               now() - interval '3 days', now() - interval '2 days', 'sig-exp')
       RETURNING jti`,
    )
  ).jti as string;
  jtiB = (
    await one(
      `INSERT INTO public.offline_authorizations
         (company_id, user_id, terminal_id, issued_at, expires_at, signature)
       VALUES ('${COMPANY_B}', '${USER_B}', 'TERM-B',
               now() - interval '2 hours', now() + interval '10 hours', 'sig-b')
       RETURNING jti`,
    )
  ).jti as string;
  await asUser(USER_A);
}, 180_000);

afterAll(async () => {
  await db.close();
});

describe("Revisão 2 §5.2 — exceção offline só com autorização legítima", () => {
  it("1. autorização válida no momento da operação: sincroniza", async () => {
    await asUser(USER_A);
    const sale = await one(offlineSaleSql());
    expect(sale.id).toBeTruthy();
  });

  it("2. já registrada: replay do mesmo client_operation_id não duplica", async () => {
    await asUser(USER_A);
    const op = "'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'";
    const first = await one(offlineSaleSql({ op }));
    await expect(db.query(offlineSaleSql({ op }))).rejects.toThrow(/unique|duplicate/i);
    const rows = await query(
      `SELECT count(*)::int AS c FROM public.sales WHERE client_operation_id = ${op}`,
    );
    expect(rows[0].c).toBe(1);
    expect(first.id).toBeTruthy();
  });

  it("3. sem autorização correspondente: bloqueia", async () => {
    await asUser(USER_A);
    await expect(db.query(offlineSaleSql({ jti: "NULL" }))).rejects.toThrow(/§5\.2/);
    await expect(db.query(offlineSaleSql({ op: "NULL" }))).rejects.toThrow(/§5\.2/);
  });

  it("4. terminal de outra empresa: bloqueia", async () => {
    await asUser(USER_A);
    // Autorização da empresa B/terminal B tentando entrar na empresa A.
    await expect(
      db.query(offlineSaleSql({ terminal: "'TERM-B'", jti: `'${jtiB}'` })),
    ).rejects.toThrow(/outra empresa|outro terminal/);
    // Terminal não provisionado.
    await expect(db.query(offlineSaleSql({ terminal: "'TERM-X'" }))).rejects.toThrow(
      /outro terminal|não provisionado/,
    );
  });

  it("5. identificador de autorização adulterado/expirado/revogado: bloqueia", async () => {
    await asUser(USER_A);
    await expect(
      db.query(offlineSaleSql({ jti: "'cccccccc-cccc-4ccc-8ccc-ccccccccccc1'" })),
    ).rejects.toThrow(/adulterada/);
    // Venda criada fora da janela de validade da autorização.
    await expect(
      db.query(offlineSaleSql({ jti: `'${jtiExpired}'`, created: "now()" })),
    ).rejects.toThrow(/janela de validade/);
  });

  it("7. venda nova disfarçada de offline (sem jti, via service_role): bloqueia", async () => {
    await asService();
    await expect(db.query(offlineSaleSql({ jti: "NULL" }))).rejects.toThrow(/§5\.2/);
    await asUser(USER_A);
  });
});

describe("Revisão 2 §5.3 — somente consulta + reconciliação legítima", () => {
  it("6+§5.3: suspensa consulta, não altera preço/estoque/venda nova; offline legítimo reconcilia; superadmin total", async () => {
    await asService();
    await query(
      `INSERT INTO public.saas_plans (code, name) VALUES ('essencial', 'Essencial')
       ON CONFLICT (code) DO NOTHING`,
    );
    await query(
      `INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
       VALUES ('${COMPANY_A}', 'essencial', 'suspended')`,
    );
    try {
      await asUser(USER_A);
      // Consultar: permitido.
      const rows = await query(`SELECT price FROM public.products WHERE id = '${PRODUCT_A}'`);
      expect(Number(rows[0].price)).toBe(10);
      const sales = await query(
        `SELECT count(*)::int AS c FROM public.sales WHERE company_id = '${COMPANY_A}'`,
      );
      expect(Number(sales[0].c)).toBeGreaterThan(0);
      // Alterar preço (UPDATE direto): bloqueado (trigger de licença
      // existente ou o somente-consulta da Revisão 2 §5.3, defesa em
      // profundidade — qualquer um dos dois com a mesma decisão).
      await expect(
        db.query(`UPDATE public.products SET price = 99 WHERE id = '${PRODUCT_A}'`),
      ).rejects.toThrow(/somente consulta|Licença suspended/);
      // Ajuste de estoque sem autorização excepcional: bloqueado.
      await expect(
        db.query(`SELECT public.adjust_stock('${PRODUCT_A}'::uuid, 'in', 5, 'ajuste suspenso')`),
      ).rejects.toThrow(/somente consulta|Licença suspended/);
      // Venda nova online: bloqueada.
      await expect(
        db.query(
          `INSERT INTO public.sales (company_id, user_id, total, payment_method)
           VALUES ('${COMPANY_A}', '${USER_A}', 10, 'dinheiro')`,
        ),
      ).rejects.toThrow(/pré-piloto 4\.2|Licença/);
      // Configuração comercial protegida: bloqueada.
      await expect(
        db.query(`UPDATE public.companies SET offline_authorized = true WHERE id = '${COMPANY_A}'`),
      ).rejects.toThrow(/administração Nexa/);
      // 6. Revisão 4 §5.1: nem a venda offline legítima entra por
      // INSERT direto — a exceção por client_operation_id no trigger
      // de licença foi removida e as políticas de escrita direta
      // fechadas. A reconciliação legítima com licença suspensa é
      // pelo checkout real (checkout_sale_v2 + autorização validada),
      // provada em audit-rev3-security e audit-rev4-authenticated-role.
      await expect(db.query(offlineSaleSql())).rejects.toThrow(/Licença/);
      // Superadmin total mesmo com licença suspensa.
      await asUser(SUPER);
      await query(`UPDATE public.products SET price = 11 WHERE id = '${PRODUCT_A}'`);
      await query(`UPDATE public.products SET price = 10 WHERE id = '${PRODUCT_A}'`);
    } finally {
      await asService();
      await query(`DELETE FROM public.saas_subscriptions WHERE company_id = '${COMPANY_A}'`);
      await asUser(USER_A);
    }
  });

  it("CRM/operacoes no banco: concessão sem plano não ativa; Business libera os dois", async () => {
    await asService();
    await query(
      `UPDATE public.companies
          SET enabled_modules = '["customers","segment_ops"]'::jsonb
        WHERE id = '${COMPANY_A}'`,
    );
    try {
      // Sem assinatura = Essencial: CRM/segmento são do Business.
      let crm = await one(`SELECT public.company_feature_enabled('${COMPANY_A}', 'crm') AS v`);
      let ops = await one(
        `SELECT public.company_feature_enabled('${COMPANY_A}', 'operacoes') AS v`,
      );
      expect(crm.v).toBe(false);
      expect(ops.v).toBe(false);
      await query(
        `INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
         VALUES ('${COMPANY_A}', 'business', 'active')`,
      );
      crm = await one(`SELECT public.company_feature_enabled('${COMPANY_A}', 'crm') AS v`);
      ops = await one(`SELECT public.company_feature_enabled('${COMPANY_A}', 'operacoes') AS v`);
      expect(crm.v).toBe(true);
      expect(ops.v).toBe(true);
    } finally {
      await query(`DELETE FROM public.saas_subscriptions WHERE company_id = '${COMPANY_A}'`);
      await query(
        `UPDATE public.companies SET enabled_modules = '[]'::jsonb WHERE id = '${COMPANY_A}'`,
      );
      await asUser(USER_A);
    }
  });
});
