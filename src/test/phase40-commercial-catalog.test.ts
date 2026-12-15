import { describe, expect, it } from "vitest";
import { canAdvertise, COMMERCIAL_MODULES, resolveFeatureAccess } from "@/lib/commercial-catalog";
import { COMMERCIAL_PLAN_TEMPLATES } from "@/services/subscription.service";

describe("Fase 40.2/40.3 — inventário comercial e feature flags", () => {
  it("fiscal é desabilitado, não anunciável e negado em qualquer canal", () => {
    const fiscal = COMMERCIAL_MODULES.find((m) => m.id === "nexa_fiscal")!;
    expect(fiscal.status).toBe("desabilitado");
    expect(canAdvertise(fiscal)).toBe(false);
    for (const channel of ["stable", "pilot"] as const) {
      expect(
        resolveFeatureAccess("nexa_fiscal", { channel, enabledModules: ["nexa_fiscal"] }),
      ).toBe(false);
      expect(resolveFeatureAccess("fiscal", { channel, enabledModules: ["fiscal"] })).toBe(false);
    }
  });

  it("núcleo homologado vale para stable e pilot", () => {
    for (const feature of ["pdv", "estoque", "caixa", "financeiro"]) {
      expect(resolveFeatureAccess(feature, { channel: "stable", enabledModules: [] })).toBe(true);
      expect(resolveFeatureAccess(feature, { channel: "pilot", enabledModules: [] })).toBe(true);
    }
  });

  it("offline e integração experimental exigem piloto + flag explícita", () => {
    for (const feature of ["offline", "integracao_experimental"]) {
      expect(resolveFeatureAccess(feature, { channel: "stable", enabledModules: [feature] })).toBe(
        false,
      );
      expect(resolveFeatureAccess(feature, { channel: "pilot", enabledModules: [] })).toBe(false);
      expect(
        resolveFeatureAccess(feature, {
          channel: "pilot",
          enabledModules: [feature],
          offlineAuthorized: true,
        }),
      ).toBe(true);
    }
  });

  it("desktop aguardando homologação não é liberado nem anunciado", () => {
    const desktop = COMMERCIAL_MODULES.find((m) => m.id === "nexa_desktop")!;
    expect(desktop.status).toBe("aguardando_homologacao");
    expect(canAdvertise(desktop)).toBe(false);
    expect(
      resolveFeatureAccess("nexa_desktop", { channel: "pilot", enabledModules: ["nexa_desktop"] }),
    ).toBe(false);
  });
});

describe("Fase 40.8 — planos preliminares sem promessa não homologada", () => {
  it("tabela segue a spec e nenhum plano inclui fiscal/offline", () => {
    const byCode = new Map(COMMERCIAL_PLAN_TEMPLATES.map((p) => [p.code, p]));
    expect(byCode.get("essencial")).toMatchObject({ setupFee: 400, monthlyPrice: 100 });
    expect(byCode.get("commerce")).toMatchObject({ setupFee: 1200, monthlyPrice: 149.9 });
    expect(byCode.get("omnichannel")).toMatchObject({ setupFee: 2490, monthlyPrice: 349.9 });
    expect(byCode.get("business_360")).toMatchObject({ setupFee: 3990, monthlyPrice: 499.9 });
    expect(byCode.get("enterprise_integrado")).toMatchObject({
      setupFee: 6000,
      monthlyPrice: 799.9,
    });
    for (const plan of COMMERCIAL_PLAN_TEMPLATES) {
      expect(plan.fiscalIncluded).toBe(false);
      expect(plan.modules).not.toContain("fiscal_nfce_nfe");
      expect(plan.modules).not.toContain("offline_desktop");
    }
  });
});

describe("Auditoria v1.20.0 §4.1 — política única front/banco", () => {
  it("offline piloto sem autorização explícita é negado", () => {
    expect(resolveFeatureAccess("offline", { channel: "pilot", enabledModules: ["offline"] })).toBe(
      false,
    );
  });

  it("módulo desconhecido é negado (fail-closed), mesmo piloto com flag", () => {
    expect(
      resolveFeatureAccess("modulo_inventado", {
        channel: "pilot",
        enabledModules: ["modulo_inventado"],
      }),
    ).toBe(false);
  });

  it("aliases do licenciamento histórico normalizam para o catálogo", () => {
    const ctx = { channel: "stable" as const, enabledModules: ["cash", "finance"] };
    expect(resolveFeatureAccess("caixa", ctx)).toBe(true);
    expect(resolveFeatureAccess("cash", ctx)).toBe(true);
    expect(resolveFeatureAccess("fiscal", ctx)).toBe(false);
  });

  it("plano contratado é respeitado no núcleo e no Nexa Connect", () => {
    const semConnect = {
      channel: "pilot" as const,
      enabledModules: ["nexa_connect"],
      planModules: ["pdv", "products", "cash"],
    };
    expect(resolveFeatureAccess("nexa_connect", semConnect)).toBe(false);
    expect(resolveFeatureAccess("integrations", semConnect)).toBe(false);
    expect(resolveFeatureAccess("estoque", semConnect)).toBe(true);
    expect(resolveFeatureAccess("financeiro", semConnect)).toBe(false);
  });

  it("pré-piloto §4.2: canal pilot não libera módulo parcial sem autorização individual", () => {
    for (const feature of ["crm", "operacoes", "nexacommerce", "nexa_payments", "nexa_admin"]) {
      expect(resolveFeatureAccess(feature, { channel: "pilot", enabledModules: [] })).toBe(false);
      expect(resolveFeatureAccess(feature, { channel: "pilot", enabledModules: [feature] })).toBe(
        true,
      );
      expect(resolveFeatureAccess(feature, { channel: "stable", enabledModules: [feature] })).toBe(
        true,
      );
    }
    // Fiscal segue negado mesmo piloto com flag individual.
    expect(
      resolveFeatureAccess("nexa_fiscal", { channel: "pilot", enabledModules: ["nexa_fiscal"] }),
    ).toBe(false);
  });

  it("licença suspensa (sem escrita) bloqueia qualquer módulo", () => {
    expect(
      resolveFeatureAccess("pdv", {
        channel: "pilot",
        enabledModules: ["pdv"],
        licenseCanWrite: false,
      }),
    ).toBe(false);
  });
});
