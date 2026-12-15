import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  evaluateFeatureAccess,
  resolveFeatureReadAccess,
  ROUTE_FEATURE_MODULES,
  type FeatureAccessContext,
} from "@/lib/commercial-catalog";

const base: FeatureAccessContext = {
  channel: "stable",
  enabledModules: ["customers", "segment_ops"],
  planModules: ["pdv", "products", "purchases", "sales", "customers", "cash", "finance", "reports"],
  licenseCanWrite: true,
  userAuthorized: true,
  companyActive: true,
};

describe("Pré-piloto §4.2 (U2) — cadeia completa de feature flags", () => {
  it("qualquer 'não' da cadeia bloqueia operação nova", () => {
    expect(evaluateFeatureAccess("pdv", base).allowed).toBe(true);
    expect(evaluateFeatureAccess("pdv", { ...base, userAuthorized: false }).allowed).toBe(false);
    expect(evaluateFeatureAccess("pdv", { ...base, companyActive: false }).allowed).toBe(false);
    expect(evaluateFeatureAccess("pdv", { ...base, planModules: [] }).allowed).toBe(false);
    // Parcial sem autorização individual: piloto não concede.
    expect(evaluateFeatureAccess("nexacommerce", { ...base, channel: "pilot" }).allowed).toBe(
      false,
    );
    // E-commerce é Enterprise: concessão sem o plano não ativa.
    expect(
      evaluateFeatureAccess("nexacommerce", {
        ...base,
        channel: "pilot",
        enabledModules: ["nexacommerce"],
      }).allowed,
    ).toBe(false);
    expect(
      evaluateFeatureAccess("nexacommerce", {
        ...base,
        channel: "stable",
        enabledModules: ["nexacommerce"],
        planModules: [...(base.planModules ?? []), "nexacommerce"],
      }).allowed,
    ).toBe(true);
    // Piloto: canal errado barra mesmo com autorização individual.
    expect(
      evaluateFeatureAccess("integracao_experimental", {
        ...base,
        enabledModules: ["integracao_experimental"],
      }).allowed,
    ).toBe(false);
    // nexa_connect exige plano E autorização individual.
    expect(
      evaluateFeatureAccess("nexa_connect", { ...base, enabledModules: ["nexa_connect"] }).allowed,
    ).toBe(false);
    expect(
      evaluateFeatureAccess("nexa_connect", {
        ...base,
        enabledModules: ["nexa_connect"],
        planModules: [...(base.planModules ?? []), "integrations"],
      }).allowed,
    ).toBe(true);
    // Fiscal negado para todos.
    expect(
      evaluateFeatureAccess("nexa_fiscal", {
        ...base,
        channel: "pilot",
        enabledModules: ["nexa_fiscal"],
      }).allowed,
    ).toBe(false);
  });

  it("licença suspensa bloqueia escrita e preserva consulta/exportação", () => {
    const suspended = { ...base, licenseCanWrite: false };
    const decision = evaluateFeatureAccess("pdv", suspended);
    expect(decision.allowed).toBe(false);
    expect(decision.readAllowed).toBe(true);
    expect(resolveFeatureReadAccess("crm", suspended)).toBe(true);
    expect(resolveFeatureReadAccess("nexa_fiscal", suspended)).toBe(false);
    // Módulo nunca autorizado não ganha leitura pela suspensão.
    expect(resolveFeatureReadAccess("nexacommerce", suspended)).toBe(false);
  });

  it("todas as rotas de módulo têm gate próprio antes de montar a página", () => {
    const files: Record<string, string> = {
      "/dashboard": "dashboard.tsx",
      "/pdv": "pdv.tsx",
      "/operacao": "operacao.tsx",
      "/pedidos-online": "pedidos-online.tsx",
      "/produtos": "produtos.tsx",
      "/compras": "compras.tsx",
      "/vendas": "vendas.tsx",
      "/clientes": "clientes.tsx",
      "/caixa": "caixa.tsx",
      "/financeiro": "financeiro.tsx",
      "/relatorios": "relatorios.tsx",
      "/integracoes": "integracoes.tsx",
      "/fiscal": "fiscal.tsx",
      "/usuarios": "usuarios.tsx",
    };
    for (const [route, module] of Object.entries(ROUTE_FEATURE_MODULES)) {
      const src = readFileSync(`src/routes/_authenticated/${files[route]}`, "utf8");
      expect(src, route).toContain(`<FeatureGate module="${module}"`);
    }
    const fiscal = readFileSync("src/routes/_authenticated/fiscal.tsx", "utf8");
    expect(fiscal).toContain("allowReadOnly={false}");
  });

  it("serviços de escrita chamam o guard; consulta não", () => {
    const omnichannel = readFileSync("src/services/omnichannel-orders.service.ts", "utf8");
    expect(omnichannel).toContain('assertFeatureAccess("nexacommerce")');
    expect(omnichannel).toContain('params.target !== "cancelled"');
    const integrations = readFileSync("src/services/integrations.service.ts", "utf8");
    expect(
      integrations.match(/assertFeatureAccess\("nexa_connect"\)/g)?.length,
    ).toBeGreaterThanOrEqual(5);
    const fiscal = readFileSync("src/services/fiscal.service.ts", "utf8");
    expect(fiscal).toContain('assertFeatureAccess("nexa_fiscal")');
    const payments = readFileSync("src/services/payments.service.ts", "utf8");
    expect(payments).toContain('assertFeatureAccess("pdv"');
  });

  it("migration 202612150004 impõe a política nas operações do banco", () => {
    const sql = readFileSync(
      "supabase/migrations/202612150004_residual_pre_pilot_feature_gates.sql",
      "utf8",
    );
    for (const table of [
      "sales",
      "products",
      "purchase_orders",
      "customers",
      "cash_sessions",
      "segment_orders",
      "omnichannel_orders",
      "api_keys",
      "webhook_endpoints",
      "integration_connections",
      "fiscal_documents",
    ]) {
      expect(sql, table).toContain(`trg_feature_gate_${table}`);
    }
    expect(sql).toContain("company_feature_read_enabled");
    expect(sql).toContain("synced_from_offline");
    expect(sql).not.toContain("DROP TRIGGER IF EXISTS trg_stock");
  });

  it("Edge API preserva leitura e pedido novo é barrado no banco", () => {
    const api = readFileSync("supabase/functions/nexapdv-api/index.ts", "utf8");
    expect(api).toContain("company_feature_read_enabled");
    expect(api).toContain("isReadRequest");
    expect(api).toContain("trg_feature_gate_omnichannel_orders");
  });
});
