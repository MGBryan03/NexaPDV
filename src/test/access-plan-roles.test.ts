// @vitest-environment node
/**
 * Correção acesso por cargo/plano (15/12/2026).
 *
 * Causa raiz: usePermissions/suporte selecionavam plan_code e
 * fiscal_enabled de companies (colunas inexistentes) → PostgREST
 * errava, comp=null, política negava tudo para não-superadmin
 * ("Empresa inativa") mesmo com assinatura enterprise ativa.
 * Além disso o menu usava tiers hardcoded divergentes de
 * saas_plans.allowed_modules, o provisionamento de enabled_modules
 * era hardcoded/union-only e empresa nova nascia com cargos no
 * vocabulário legado (trigger fora das migrations).
 *
 * Front: política única + matriz de menu por cargo nos contextos
 * reais (enterprise Bar do Naldo, essencial, cada cargo, suspensa,
 * superadmin) e regressão do select de companies.
 * Banco (PGlite, todas as migrations): provisionamento por plano a
 * partir de saas_plans, empresa nova sem assinatura, troca de plano
 * (upgrade/downgrade preservando concessões), cargos canônicos,
 * normalização do legado e dono sem auto-concessão.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PLAN_CATALOG,
  evaluateFeatureAccess,
  resolveFeatureAccess,
  resolveFeatureReadAccess,
  type FeatureAccessContext,
} from "@/lib/commercial-catalog";
import { canAccessMenu, type MenuKey } from "@/lib/access-matrix";
import { resolvePermissions } from "@/lib/permissions";
import type { UserPermissions } from "@/types/permissions";

const SRC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATIONS_DIR = path.resolve(SRC_DIR, "../supabase/migrations");

// Catálogo canônico plano x módulos (cards, 15/12/2026): Essencial
// sem dashboard/financeiro/CRM/compras; Pro +dashboard/relatórios e
// subfunções; Business +financeiro/compras/CRM/segmento; Enterprise
// +integrações/API/e-commerce/offline piloto. Fiscal em nenhum.
const byCode = (code: string) => PLAN_CATALOG.find((p) => p.code === code)!.allowedModules;
const ESSENCIAL = byCode("essencial");
const PRO = byCode("pro");
const BUSINESS = byCode("business");
const ENTERPRISE = byCode("enterprise");
// enabled_modules provisionado = plano sem fiscal/offline/desktop.
const provisioned = (plan: string[]) =>
  plan.filter((m) => !["fiscal", "offline", "nexa_desktop"].includes(m));

function ctx(plan: string[], extra: Partial<FeatureAccessContext> = {}): FeatureAccessContext {
  return {
    channel: "stable",
    enabledModules: provisioned(plan),
    planModules: plan,
    licenseCanWrite: true,
    offlineAuthorized: false,
    isSuperadmin: false,
    userAuthorized: true,
    companyActive: true,
    ...extra,
  };
}

const ALL_MODULES = [
  "pdv",
  "estoque",
  "caixa",
  "compras",
  "financeiro",
  "relatorios",
  "crm",
  "nexa_connect",
];

describe("política única por plano (front)", () => {
  it("proprietário ENTERPRISE (contexto real Bar do Naldo) acessa PDV e todos os módulos do plano", () => {
    const c = ctx(ENTERPRISE);
    for (const m of ALL_MODULES) {
      expect(resolveFeatureAccess(m, c), m).toBe(true);
      expect(resolveFeatureReadAccess(m, c), m).toBe(true);
    }
    // Fiscal real continua bloqueado mesmo no enterprise.
    expect(resolveFeatureAccess("nexa_fiscal", c)).toBe(false);
    expect(evaluateFeatureAccess("pdv", c).reason).toBeNull();
  });

  it("proprietário Essencial acessa só o card: PDV/produtos/caixa, sem dashboard/financeiro/CRM/compras/integrações", () => {
    const c = ctx(ESSENCIAL);
    for (const m of ["pdv", "estoque", "caixa", "team", "settings"]) {
      expect(resolveFeatureAccess(m, c), m).toBe(true);
    }
    for (const m of [
      "relatorios",
      "financeiro",
      "crm",
      "compras",
      "operacoes",
      "nexa_connect",
      "nexacommerce",
      "estoque_avancado",
      "pagamentos_divididos",
      "permissoes_avancadas",
      "nexa_fiscal",
    ]) {
      expect(resolveFeatureAccess(m, c), m).toBe(false);
      expect(resolveFeatureReadAccess(m, c), m).toBe(false);
    }
  });

  it("Pro libera dashboard/relatórios e subfunções, sem financeiro/CRM/compras/integrações/fiscal", () => {
    const c = ctx(PRO);
    for (const m of [
      "relatorios",
      "estoque_avancado",
      "pagamentos_divididos",
      "permissoes_avancadas",
      "personalizacao_comprovantes",
    ]) {
      expect(resolveFeatureAccess(m, c), m).toBe(true);
    }
    for (const m of ["financeiro", "crm", "compras", "operacoes", "nexa_connect", "nexacommerce"]) {
      expect(resolveFeatureAccess(m, c), m).toBe(false);
    }
    expect(resolveFeatureAccess("nexa_fiscal", c)).toBe(false);
  });

  it("Business libera financeiro/compras/CRM/segmento, sem integrações/e-commerce/fiscal", () => {
    const c = ctx(BUSINESS);
    for (const m of ["financeiro", "compras", "crm", "operacoes", "relatorios"]) {
      expect(resolveFeatureAccess(m, c), m).toBe(true);
    }
    for (const m of ["nexa_connect", "nexacommerce", "nexa_fiscal"]) {
      expect(resolveFeatureAccess(m, c), m).toBe(false);
    }
  });

  it("operacoes exige Business+ E segment_ops: concessão preservada no Essencial não ativa", () => {
    const comSegmento = ctx(ESSENCIAL, {
      enabledModules: [...provisioned(ESSENCIAL), "segment_ops"],
    });
    expect(resolveFeatureAccess("operacoes", comSegmento)).toBe(false);
    const businessSemSegmento = ctx(BUSINESS, {
      enabledModules: provisioned(BUSINESS).filter((m) => m !== "segment_ops"),
    });
    expect(resolveFeatureAccess("operacoes", businessSemSegmento)).toBe(false);
    expect(resolveFeatureAccess("operacoes", ctx(BUSINESS))).toBe(true);
  });

  it("licença suspensa: somente consulta, sem escrita (exceto superadmin)", () => {
    const suspensa = ctx(ENTERPRISE, { licenseCanWrite: false });
    expect(resolveFeatureAccess("pdv", suspensa)).toBe(false);
    expect(resolveFeatureReadAccess("pdv", suspensa)).toBe(true);
    expect(resolveFeatureReadAccess("financeiro", suspensa)).toBe(true);
  });

  it("superadmin total: todos os módulos incl. fiscal, sem plano/licença", () => {
    const c = ctx([], {
      isSuperadmin: true,
      enabledModules: [],
      licenseCanWrite: false,
      companyActive: false,
    });
    for (const m of [...ALL_MODULES, "nexa_fiscal", "operacoes", "nexacommerce", "offline"]) {
      expect(resolveFeatureAccess(m, c), m).toBe(true);
    }
  });
});

// Matriz canônica gravada nos cargos (empresas corretas do dev).
const CANONICAL: Record<string, Partial<UserPermissions>> = {
  proprietario: {
    can_sell: true,
    can_manage_products: true,
    can_move_stock: true,
    can_view_costs: true,
    can_view_profits: true,
    can_configure_company: true,
    cancel_sale_mode: "direct",
    refund_sale_mode: "direct",
    discount_mode: "all",
    max_discount_percent: 100,
    close_cash_mode: "any",
    manage_users_mode: "all",
  },
  gerente: {
    can_sell: true,
    can_manage_products: true,
    can_move_stock: true,
    can_view_costs: true,
    can_view_profits: false,
    can_configure_company: false,
    cancel_sale_mode: "direct",
    refund_sale_mode: "direct",
    discount_mode: "all",
    max_discount_percent: 100,
    close_cash_mode: "any",
    manage_users_mode: "limited",
  },
  caixa: {
    can_sell: true,
    can_manage_products: false,
    can_move_stock: false,
    can_view_costs: false,
    can_view_profits: false,
    can_configure_company: false,
    cancel_sale_mode: "pin",
    refund_sale_mode: "pin",
    discount_mode: "limited",
    close_cash_mode: "own",
    manage_users_mode: "none",
  },
  estoquista: {
    can_sell: false,
    can_manage_products: true,
    can_move_stock: true,
    can_view_costs: false,
    can_view_profits: false,
    can_configure_company: false,
    cancel_sale_mode: "none",
    refund_sale_mode: "none",
    discount_mode: "none",
    max_discount_percent: 0,
    close_cash_mode: "none",
    manage_users_mode: "none",
  },
  financeiro: {
    can_sell: false,
    can_manage_products: false,
    can_move_stock: false,
    can_view_costs: true,
    can_view_profits: true,
    can_configure_company: false,
    cancel_sale_mode: "none",
    refund_sale_mode: "none",
    discount_mode: "none",
    max_discount_percent: 0,
    close_cash_mode: "none",
    manage_users_mode: "none",
  },
};

function menuFor(role: string, plan: string[] = ENTERPRISE, extraModules: string[] = []) {
  const permissions = resolvePermissions(
    { role_slug: role, ...CANONICAL[role] } as UserPermissions,
    false,
  );
  const c = ctx(plan, { enabledModules: [...provisioned(plan), ...extraModules] });
  const enabled = new Set(c.enabledModules.map((m) => m.toLowerCase()));
  return (key: MenuKey) =>
    canAccessMenu(key, {
      isSuperadmin: false,
      permissions,
      featureReadAccess: (f) => resolveFeatureReadAccess(f, c),
      featureAccess: (f) => resolveFeatureAccess(f, c),
      hasModule: (m) => enabled.has(m.toLowerCase()),
      hasSegmentOperation: extraModules.includes("segment_ops"),
    });
}

describe("menu por cargo x plano (sem tier)", () => {
  it("proprietário enterprise vê tudo do plano; fiscal e superadmin não", () => {
    const menu = menuFor("proprietario");
    for (const k of [
      "dashboard",
      "pdv",
      "produtos",
      "compras",
      "vendas",
      "clientes",
      "caixa",
      "financeiro",
      "relatorios",
      "equipe",
      "integracoes",
      "assinatura",
      "implantacao",
      "suporte",
    ] as MenuKey[]) {
      expect(menu(k), k).toBe(true);
    }
    expect(menu("fiscal")).toBe(false);
    expect(menu("superadmin")).toBe(false);
    expect(menu("operacao")).toBe(false); // sem segmento de operação
  });

  it("proprietário ESSENCIAL vê só o card: PDV/produtos/vendas/caixa/equipe, sem dashboard/financeiro/CRM/compras/integrações", () => {
    const menu = menuFor("proprietario", ESSENCIAL);
    for (const k of ["pdv", "produtos", "vendas", "caixa", "equipe", "assinatura"] as MenuKey[]) {
      expect(menu(k), k).toBe(true);
    }
    for (const k of [
      "dashboard",
      "compras",
      "clientes",
      "financeiro",
      "relatorios",
      "integracoes",
      "operacao",
      "pedidos-online",
      "fiscal",
    ] as MenuKey[]) {
      expect(menu(k), k).toBe(false);
    }
  });

  it("gerente: quase tudo, sem lucros/config da empresa/assinatura/integrações", () => {
    const menu = menuFor("gerente");
    for (const k of [
      "dashboard",
      "pdv",
      "produtos",
      "compras",
      "vendas",
      "clientes",
      "caixa",
      "financeiro",
      "relatorios",
      "equipe",
    ] as MenuKey[]) {
      expect(menu(k), k).toBe(true);
    }
    for (const k of ["integracoes", "fiscal", "assinatura", "implantacao"] as MenuKey[]) {
      expect(menu(k), k).toBe(false);
    }
    const p = resolvePermissions(
      { role_slug: "gerente", ...CANONICAL.gerente } as UserPermissions,
      false,
    );
    expect(p.canViewProfits).toBe(false);
    expect(p.canConfigureCompany).toBe(false);
  });

  it("caixa: vende e opera caixa, sem custos/financeiro/relatórios/produtos/equipe", () => {
    const menu = menuFor("caixa", BUSINESS);
    for (const k of ["pdv", "vendas", "clientes", "caixa"] as MenuKey[]) {
      expect(menu(k), k).toBe(true);
    }
    for (const k of [
      "dashboard",
      "produtos",
      "compras",
      "financeiro",
      "relatorios",
      "equipe",
      "integracoes",
      "assinatura",
    ] as MenuKey[]) {
      expect(menu(k), k).toBe(false);
    }
  });

  it("estoquista: produtos/estoque e compras, não vende nem vê financeiro/clientes", () => {
    const menu = menuFor("estoquista", BUSINESS);
    expect(menu("produtos")).toBe(true);
    expect(menu("compras")).toBe(true);
    for (const k of [
      "pdv",
      "vendas",
      "caixa",
      "clientes",
      "financeiro",
      "dashboard",
      "relatorios",
      "equipe",
    ] as MenuKey[]) {
      expect(menu(k), k).toBe(false);
    }
  });

  it("financeiro: financeiro/relatórios/compras/clientes, sem vender/caixa/produtos", () => {
    const menu = menuFor("financeiro", BUSINESS);
    for (const k of ["dashboard", "compras", "clientes", "financeiro", "relatorios"] as MenuKey[]) {
      expect(menu(k), k).toBe(true);
    }
    for (const k of ["pdv", "vendas", "caixa", "produtos", "equipe", "integracoes"] as MenuKey[]) {
      expect(menu(k), k).toBe(false);
    }
  });

  it("operação do segmento aparece para quem vende no Business+ com segment_ops; Essencial com concessão não vê", () => {
    expect(menuFor("proprietario", BUSINESS, ["segment_ops"])("operacao")).toBe(true);
    expect(menuFor("caixa", BUSINESS, ["segment_ops"])("operacao")).toBe(true);
    expect(menuFor("estoquista", BUSINESS, ["segment_ops"])("operacao")).toBe(false);
    expect(menuFor("proprietario", ESSENCIAL, ["segment_ops"])("operacao")).toBe(false);
    expect(menuFor("proprietario", BUSINESS)("operacao")).toBe(false);
  });
});

describe("regressão: select em companies só pede coluna existente", () => {
  // Colunas reais de companies (dev, 15/12/2026).
  const COMPANIES_COLUMNS = new Set([
    "id",
    "name",
    "logo_url",
    "created_at",
    "phone",
    "pix_key",
    "address",
    "city_state",
    "receipt_footer",
    "manager_pin",
    "business_segment",
    "enabled_modules",
    "offline_enabled",
    "offline_max_hours",
    "offline_max_sales",
    "timezone",
    "release_channel",
    "offline_authorized",
  ]);

  function sourceFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) return e.name === "test" ? [] : sourceFiles(full);
      return /\.(ts|tsx)$/.test(e.name) ? [full] : [];
    });
  }

  it("nenhum .from('companies').select(...) pede plan_code/fiscal_enabled ou coluna inexistente", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(SRC_DIR)) {
      const text = readFileSync(file, "utf8");
      const re = /\.from\(\s*["']companies["']\s*\)\s*\.select\(\s*["']([^"']*)["']\s*\)/g;
      for (const match of text.matchAll(re)) {
        const cols = match[1]
          .split(",")
          .map((c) => c.trim())
          .filter(Boolean);
        for (const col of cols) {
          if (col !== "*" && !COMPANIES_COLUMNS.has(col)) {
            offenders.push(`${path.relative(SRC_DIR, file)}: ${col}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

// ---------------------------------------------------------------------
// Banco (PGlite): migrations até 202612150006, cenário legado, depois
// 202612150007 (normalização/backfill) e operação normal.
// ---------------------------------------------------------------------
type Row = Record<string, unknown>;
let db: PGlite;
const query = async (sql: string): Promise<Row[]> => (await db.query(sql)).rows as Row[];
const one = async (sql: string): Promise<Row> => (await query(sql))[0];

const OWNER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const LEGACY_COMPANY = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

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

const modulesOf = async (companyId: string): Promise<string[]> => {
  const row = await one(`SELECT enabled_modules FROM public.companies WHERE id = '${companyId}'`);
  return (row.enabled_modules as string[]).slice().sort();
};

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
  const before007 = files.filter((f) => f < "202612150007");
  const migration007 = files.filter((f) => f.startsWith("202612150007"));
  expect(migration007).toHaveLength(1);
  for (const file of before007) {
    await db.exec(readFileSync(path.join(MIGRATIONS_DIR, file), "utf8"));
  }

  // Planos reais + empresa legada (cargos vocabulário antigo, refund
  // none, enabled_modules parcial) como as empresas novas do dev.
  await db.exec(`
    -- Planos divergentes pré-auditoria: a 202612150010 tem que corrigir.
    INSERT INTO public.saas_plans (code, name, allowed_modules, integrations_included, fiscal_included) VALUES
      ('essencial', 'Essencial', '["cash","customers","finance","pdv","products","purchases","reports","sales","settings","team"]'::jsonb, false, false),
      ('pro', 'Pro', '["api","cash","customers","finance","integrations","omnichannel","pdv","products","purchases","reports","sales","settings","team"]'::jsonb, true, false),
      ('business', 'Business', '["api","cash","customers","finance","fiscal","integrations","omnichannel","pdv","products","purchases","reports","sales","settings","team"]'::jsonb, true, true),
      ('enterprise', 'Enterprise', '["api","cash","customers","finance","fiscal","integrations","omnichannel","pdv","products","purchases","reports","sales","settings","team"]'::jsonb, true, true);
    INSERT INTO auth.users (id, email) VALUES ('${OWNER}', 'dono@nexa.local');
    INSERT INTO public.companies (id, name, timezone, enabled_modules)
    VALUES ('${LEGACY_COMPANY}', 'Empresa Legada', 'America/Sao_Paulo',
            '["pdv","products","sales","cash","reports"]'::jsonb);
    INSERT INTO public.user_profiles (id, company_id, role, status, full_name)
    VALUES ('${OWNER}', '${LEGACY_COMPANY}', 'proprietario', 'ativo', 'Dono Legado');
    INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
    VALUES ('${LEGACY_COMPANY}', 'enterprise', 'active');
    -- Recria o estado quebrado: cargos de sistema no vocabulário legado.
    UPDATE public.company_roles SET
      cancel_sale_mode = 'all', refund_sale_mode = 'none',
      discount_mode = 'unlimited', close_cash_mode = 'all'
    WHERE company_id = '${LEGACY_COMPANY}' AND slug IN ('proprietario', 'gerente');
    UPDATE public.company_roles SET
      cancel_sale_mode = 'auth_required', refund_sale_mode = 'none'
    WHERE company_id = '${LEGACY_COMPANY}' AND slug = 'caixa';
  `);

  await db.exec(readFileSync(path.join(MIGRATIONS_DIR, migration007[0]), "utf8"));
  const migration008 = files.filter((f) => f.startsWith("202612150008"));
  expect(migration008).toHaveLength(1);
  await db.exec(readFileSync(path.join(MIGRATIONS_DIR, migration008[0]), "utf8"));
  const migration009 = files.filter((f) => f.startsWith("202612150009"));
  expect(migration009).toHaveLength(1);
  await db.exec(readFileSync(path.join(MIGRATIONS_DIR, migration009[0]), "utf8"));
  const migration010 = files.filter((f) => f.startsWith("202612150010"));
  expect(migration010).toHaveLength(1);
  await db.exec(readFileSync(path.join(MIGRATIONS_DIR, migration010[0]), "utf8"));
}, 180_000);

afterAll(async () => {
  await db.close();
});

describe("banco: provisionamento e cargos (migration 202612150007)", () => {
  it("backfill enterprise: enabled_modules = plano sem fiscal, com integrações", async () => {
    expect(await modulesOf(LEGACY_COMPANY)).toEqual(provisioned(ENTERPRISE).slice().sort());
  });

  it("cargos legados normalizados para a matriz canônica", async () => {
    const roles = await query(
      `SELECT slug, can_sell, can_manage_products, can_move_stock, can_view_costs,
              can_view_profits, can_configure_company, cancel_sale_mode,
              refund_sale_mode, discount_mode, max_discount_percent,
              close_cash_mode, manage_users_mode
         FROM public.company_roles WHERE company_id = '${LEGACY_COMPANY}' ORDER BY slug`,
    );
    const bySlug = Object.fromEntries(roles.map((r) => [r.slug, r]));
    expect(Object.keys(bySlug).sort()).toEqual([
      "caixa",
      "estoquista",
      "financeiro",
      "gerente",
      "proprietario",
    ]);
    expect(bySlug.proprietario).toMatchObject({
      cancel_sale_mode: "direct",
      refund_sale_mode: "direct",
      discount_mode: "all",
      close_cash_mode: "any",
      manage_users_mode: "all",
      can_view_profits: true,
      can_configure_company: true,
    });
    expect(bySlug.gerente).toMatchObject({
      cancel_sale_mode: "direct",
      refund_sale_mode: "direct",
      discount_mode: "all",
      close_cash_mode: "any",
      manage_users_mode: "limited",
      can_view_profits: false,
      can_configure_company: false,
    });
    expect(bySlug.caixa).toMatchObject({
      cancel_sale_mode: "pin",
      refund_sale_mode: "pin",
      discount_mode: "limited",
      close_cash_mode: "own",
      can_sell: true,
      can_view_costs: false,
    });
    expect(Number(bySlug.caixa.max_discount_percent)).toBe(10);
    expect(bySlug.estoquista).toMatchObject({
      can_sell: false,
      can_manage_products: true,
      can_move_stock: true,
    });
    expect(bySlug.financeiro).toMatchObject({
      can_sell: false,
      can_view_costs: true,
      can_view_profits: true,
    });
  });

  it("company_feature_enabled enterprise: pdv/financeiro/crm/integrações sim, fiscal não", async () => {
    await asService();
    const row = await one(`
      SELECT public.company_feature_enabled('${LEGACY_COMPANY}', 'pdv') AS pdv,
             public.company_feature_enabled('${LEGACY_COMPANY}', 'financeiro') AS financeiro,
             public.company_feature_enabled('${LEGACY_COMPANY}', 'crm') AS crm,
             public.company_feature_enabled('${LEGACY_COMPANY}', 'nexa_connect') AS connect,
             public.company_feature_enabled('${LEGACY_COMPANY}', 'nexa_fiscal') AS fiscal,
             public.company_feature_enabled('${LEGACY_COMPANY}', 'operacoes') AS operacoes`);
    expect(row).toMatchObject({
      pdv: true,
      financeiro: true,
      crm: true,
      connect: true,
      fiscal: false,
      operacoes: true,
    });
  });

  it("empresa recém-criada sem assinatura nasce provisionada (essencial) com cargos canônicos", async () => {
    // Criação é operação do sistema (trigger de auth/service), como no
    // cadastro real; os triggers de provisionamento disparam nela.
    await asService();
    const created = await one(
      `INSERT INTO public.companies (name, timezone)
       VALUES ('Empresa Nova', 'America/Sao_Paulo') RETURNING id`,
    );
    const id = created.id as string;
    expect(await modulesOf(id)).toEqual(provisioned(ESSENCIAL).slice().sort());
    const roles = await query(
      `SELECT slug, cancel_sale_mode, refund_sale_mode, discount_mode, close_cash_mode
         FROM public.company_roles WHERE company_id = '${id}' ORDER BY slug`,
    );
    expect(roles.map((r) => r.slug)).toEqual([
      "caixa",
      "estoquista",
      "financeiro",
      "gerente",
      "proprietario",
    ]);
    expect(roles.find((r) => r.slug === "caixa")).toMatchObject({
      cancel_sale_mode: "pin",
      refund_sale_mode: "pin",
    });
    // Essencial: só o card (PDV/produtos/caixa); dashboard/financeiro/
    // CRM/compras/integrações fora.
    await asService();
    const row = await one(`
      SELECT public.company_feature_enabled('${id}', 'pdv') AS pdv,
             public.company_feature_enabled('${id}', 'relatorios') AS relatorios,
             public.company_feature_enabled('${id}', 'financeiro') AS financeiro,
             public.company_feature_enabled('${id}', 'crm') AS crm,
             public.company_feature_enabled('${id}', 'compras') AS compras,
             public.company_feature_enabled('${id}', 'nexa_connect') AS connect`);
    expect(row).toMatchObject({
      pdv: true,
      relatorios: false,
      financeiro: false,
      crm: false,
      compras: false,
      connect: false,
    });
  });

  it("troca de plano: upgrade adiciona, downgrade remove só do plano anterior e preserva concessões", async () => {
    await asService();
    const created = await one(
      `INSERT INTO public.companies (name, timezone)
       VALUES ('Empresa Troca', 'America/Sao_Paulo') RETURNING id`,
    );
    const id = created.id as string;
    // Concessões individuais fora do plano.
    await query(
      `UPDATE public.companies
          SET enabled_modules = enabled_modules || '["segment_ops","nexacommerce"]'::jsonb
        WHERE id = '${id}'`,
    );
    await query(
      `INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
       VALUES ('${id}', 'pro', 'active')`,
    );
    let mods = await modulesOf(id);
    expect(mods).toEqual([...provisioned(PRO), "nexacommerce", "segment_ops"].sort());
    expect(mods).not.toContain("fiscal");

    await query(
      `UPDATE public.saas_subscriptions SET plan_code = 'essencial' WHERE company_id = '${id}'`,
    );
    mods = await modulesOf(id);
    expect(mods).toEqual([...provisioned(ESSENCIAL), "nexacommerce", "segment_ops"].sort());
    const row = await one(`
      SELECT public.company_feature_enabled('${id}', 'nexa_connect') AS connect,
             public.company_feature_enabled('${id}', 'operacoes') AS operacoes,
             public.company_feature_enabled('${id}', 'nexacommerce') AS commerce,
             public.company_feature_enabled('${id}', 'pdv') AS pdv`);
    // Concessões preservadas em enabled_modules, mas inativas fora do
    // plano (segmento Business+, e-commerce Enterprise).
    expect(row).toMatchObject({
      connect: false,
      operacoes: false,
      commerce: false,
      pdv: true,
    });
  });

  it("proprietário não se auto-concede módulo parcial, mas pode habilitar segment_ops do segmento", async () => {
    await asUser(OWNER);
    await expect(
      db.query(
        `UPDATE public.companies
            SET enabled_modules = enabled_modules || '["nexa_payments"]'::jsonb
          WHERE id = '${LEGACY_COMPANY}'`,
      ),
    ).rejects.toThrow(/autorização individual/);
    await query(
      `UPDATE public.companies
          SET enabled_modules = enabled_modules || '["segment_ops"]'::jsonb,
              business_segment = 'restaurant'
        WHERE id = '${LEGACY_COMPANY}'`,
    );
    expect(await modulesOf(LEGACY_COMPANY)).toContain("segment_ops");
    await asService();
    const row = await one(
      `SELECT public.company_feature_enabled('${LEGACY_COMPANY}', 'operacoes') AS operacoes`,
    );
    expect(row.operacoes).toBe(true);
  });

  it("licença suspensa no banco: escrita negada, consulta preservada", async () => {
    await asService();
    await query(
      `UPDATE public.saas_subscriptions SET status = 'suspended'
        WHERE company_id = '${LEGACY_COMPANY}'`,
    );
    const row = await one(`
      SELECT public.company_feature_enabled('${LEGACY_COMPANY}', 'pdv') AS write_pdv,
             public.company_feature_read_enabled('${LEGACY_COMPANY}', 'pdv') AS read_pdv`);
    expect(row).toMatchObject({ write_pdv: false, read_pdv: true });
    await query(
      `UPDATE public.saas_subscriptions SET status = 'active'
        WHERE company_id = '${LEGACY_COMPANY}'`,
    );
  });
});

describe("banco: downgrade estrito e histórico (migration 202612150008)", () => {
  it("enterprise→essencial bloqueia integrações/dashboard, preserva segment_ops inativo e grava histórico; essencial→pro libera dashboard, não integrações", async () => {
    await asService();
    const created = await one(
      `INSERT INTO public.companies (name, timezone)
       VALUES ('Empresa Downgrade', 'America/Sao_Paulo') RETURNING id`,
    );
    const id = created.id as string;
    await query(
      `UPDATE public.companies
          SET enabled_modules = enabled_modules || '["segment_ops"]'::jsonb
        WHERE id = '${id}'`,
    );
    await query(
      `INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
       VALUES ('${id}', 'enterprise', 'active')`,
    );
    expect(await modulesOf(id)).toContain("integrations");

    await query(
      `UPDATE public.saas_subscriptions SET plan_code = 'essencial' WHERE company_id = '${id}'`,
    );
    const mods = await modulesOf(id);
    // segment_ops e nexacommerce (provisionado no Enterprise) ficam
    // preservados como concessão, inativos fora do plano.
    expect(mods).toEqual([...provisioned(ESSENCIAL), "nexacommerce", "segment_ops"].sort());
    const row = await one(`
      SELECT public.company_feature_enabled('${id}', 'nexa_connect') AS connect,
             public.company_feature_enabled('${id}', 'operacoes') AS operacoes,
             public.company_feature_enabled('${id}', 'nexacommerce') AS commerce,
             public.company_feature_enabled('${id}', 'relatorios') AS relatorios,
             public.company_feature_enabled('${id}', 'pdv') AS pdv`);
    expect(row).toMatchObject({
      connect: false,
      operacoes: false,
      commerce: false,
      relatorios: false,
      pdv: true,
    });

    const history = await query(
      `SELECT old_plan_code, new_plan_code, source FROM public.company_plan_history
        WHERE company_id = '${id}' ORDER BY created_at, old_plan_code NULLS FIRST`,
    );
    expect(history).toContainEqual(
      expect.objectContaining({
        old_plan_code: "enterprise",
        new_plan_code: "essencial",
        source: "subscription_change",
      }),
    );

    await query(
      `UPDATE public.saas_subscriptions SET plan_code = 'pro' WHERE company_id = '${id}'`,
    );
    expect(await modulesOf(id)).toEqual(
      [...provisioned(PRO), "nexacommerce", "segment_ops"].sort(),
    );
    const row2 = await one(
      `SELECT public.company_feature_enabled('${id}', 'nexa_connect') AS connect,
              public.company_feature_enabled('${id}', 'relatorios') AS relatorios`,
    );
    expect(row2).toMatchObject({ connect: false, relatorios: true });
  });

  it("reconciliação conserta essencial inconsistente com módulos enterprise", async () => {
    await asService();
    const created = await one(
      `INSERT INTO public.companies (name, timezone)
       VALUES ('Empresa Inconsistente', 'America/Sao_Paulo') RETURNING id`,
    );
    const id = created.id as string;
    await query(
      `INSERT INTO public.saas_subscriptions (company_id, plan_code, status)
       VALUES ('${id}', 'essencial', 'active')`,
    );
    // Estado legado quebrado (downgrade anterior à 007, sync só-union).
    await query(
      `UPDATE public.companies
          SET enabled_modules = '["pdv","products","integrations","api","omnichannel","fiscal","segment_ops"]'::jsonb
        WHERE id = '${id}'`,
    );
    await query(`SELECT public.sync_company_plan_modules('${id}', 'essencial', NULL)`);
    expect(await modulesOf(id)).toEqual([...provisioned(ESSENCIAL), "segment_ops"].sort());
  });
});
