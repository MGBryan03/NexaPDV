import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  PLAN_CATALOG,
  provisionedModulesForPlan,
  resolveFeatureAccess,
  type FeatureAccessContext,
} from "@/lib/commercial-catalog";

/**
 * Auditoria planos × funções (15/12/2026): cada plano acessa só o que
 * está marcado no card. Matriz completa módulo × plano, sem concessão
 * individual além do provisionado pelo plano.
 */
const MODULES = [
  "pdv",
  "estoque",
  "caixa",
  "team",
  "settings",
  "relatorios",
  "estoque_avancado",
  "pagamentos_divididos",
  "permissoes_avancadas",
  "personalizacao_comprovantes",
  "financeiro",
  "compras",
  "crm",
  "operacoes",
  "nexa_connect",
  "nexacommerce",
  "offline",
  "nexa_desktop",
  "nexa_fiscal",
] as const;

// true = liberado só pelo plano (stable, sem autorização offline).
const EXPECTED: Record<string, Record<string, boolean>> = {
  essencial: {
    pdv: true,
    estoque: true,
    caixa: true,
    team: true,
    settings: true,
  },
  pro: {
    pdv: true,
    estoque: true,
    caixa: true,
    team: true,
    settings: true,
    relatorios: true,
    estoque_avancado: true,
    pagamentos_divididos: true,
    permissoes_avancadas: true,
    personalizacao_comprovantes: true,
  },
  business: {
    pdv: true,
    estoque: true,
    caixa: true,
    team: true,
    settings: true,
    relatorios: true,
    estoque_avancado: true,
    pagamentos_divididos: true,
    permissoes_avancadas: true,
    personalizacao_comprovantes: true,
    financeiro: true,
    compras: true,
    crm: true,
    operacoes: true,
  },
  enterprise: {
    pdv: true,
    estoque: true,
    caixa: true,
    team: true,
    settings: true,
    relatorios: true,
    estoque_avancado: true,
    pagamentos_divididos: true,
    permissoes_avancadas: true,
    personalizacao_comprovantes: true,
    financeiro: true,
    compras: true,
    crm: true,
    operacoes: true,
    nexa_connect: true,
    nexacommerce: true,
    // offline: só piloto autorizado; desktop: aguardando homologação;
    // fiscal: bloqueado para todos. Nenhum libera só pelo plano.
  },
};

function ctxFor(code: string, extra: Partial<FeatureAccessContext> = {}): FeatureAccessContext {
  const plan = PLAN_CATALOG.find((p) => p.code === code)!;
  return {
    channel: "stable",
    enabledModules: provisionedModulesForPlan(code),
    planModules: plan.allowedModules,
    licenseCanWrite: true,
    offlineAuthorized: false,
    isSuperadmin: false,
    userAuthorized: true,
    companyActive: true,
    ...extra,
  };
}

describe("matriz completa plano × módulo (cards)", () => {
  for (const plan of PLAN_CATALOG) {
    it(`${plan.code} acessa exatamente o que o card marca`, () => {
      const ctx = ctxFor(plan.code);
      for (const module of MODULES) {
        expect(resolveFeatureAccess(module, ctx), `${plan.code}/${module}`).toBe(
          Boolean(EXPECTED[plan.code][module]),
        );
      }
    });
  }

  it("dashboard/relatórios fora do Essencial, dentro do Pro em diante", () => {
    expect(resolveFeatureAccess("relatorios", ctxFor("essencial"))).toBe(false);
    for (const code of ["pro", "business", "enterprise"]) {
      expect(resolveFeatureAccess("relatorios", ctxFor(code)), code).toBe(true);
    }
  });

  it("offline Enterprise só em piloto autorizado; abaixo do Enterprise nunca", () => {
    const pilot = {
      channel: "pilot" as const,
      offlineAuthorized: true,
    };
    expect(
      resolveFeatureAccess("offline", {
        ...ctxFor("enterprise", pilot),
        enabledModules: [...provisionedModulesForPlan("enterprise"), "offline"],
      }),
    ).toBe(true);
    for (const code of ["essencial", "pro", "business"]) {
      expect(
        resolveFeatureAccess("offline", {
          ...ctxFor(code, pilot),
          enabledModules: [...provisionedModulesForPlan(code), "offline"],
        }),
        code,
      ).toBe(false);
    }
  });

  it("nenhum card anuncia fiscal e nenhum plano inclui fiscal", () => {
    for (const plan of PLAN_CATALOG) {
      expect(plan.fiscalIncluded, plan.code).toBe(false);
      expect(plan.allowedModules, plan.code).not.toContain("fiscal");
      expect(plan.highlights.join(" "), plan.code).not.toMatch(/NFC-e|NF-e|fiscal/i);
    }
  });

  it("limites dos cards: terminais 1/3/5 e filiais só no Enterprise", () => {
    const byCode = Object.fromEntries(PLAN_CATALOG.map((p) => [p.code, p]));
    expect(byCode.essencial.maxRegisters).toBe(1);
    expect(byCode.pro.maxRegisters).toBe(3);
    expect(byCode.business.maxRegisters).toBe(5);
    expect(byCode.essencial.maxBranches).toBe(1);
    expect(byCode.pro.maxBranches).toBe(1);
    expect(byCode.business.maxBranches).toBe(1);
    expect(byCode.enterprise.maxBranches).toBeGreaterThan(1);
    expect(byCode.pro.integrationsIncluded).toBe(false);
    expect(byCode.business.integrationsIncluded).toBe(false);
    expect(byCode.enterprise.integrationsIncluded).toBe(true);
  });

  it("migration 202612150010 espelha o catálogo e reconcilia empresas", () => {
    const sql = readFileSync(
      "supabase/migrations/202612150010_plan_catalog_modules_audit.sql",
      "utf8",
    );
    for (const plan of PLAN_CATALOG) {
      expect(sql, plan.code).toContain(`'${plan.code}'`);
      for (const module of plan.allowedModules) {
        expect(sql, `${plan.code}/${module}`).toContain(`"${module}"`);
      }
    }
    expect(sql).toContain("sync_company_plan_modules(c.id, c.plan_code, NULL)");
    expect(sql).not.toMatch(/'fiscal_included', true/);
  });

  it("cards do site e de Minha Assinatura vêm do catálogo canônico", () => {
    for (const file of ["src/routes/site.tsx", "src/routes/_authenticated/minha-assinatura.tsx"]) {
      const src = readFileSync(file, "utf8");
      expect(src, file).toContain("PLAN_CATALOG");
      expect(src, file).not.toMatch(/Emissão fiscal|Módulo fiscal completo/);
    }
  });
});
