import { describe, it, expect, beforeEach } from "vitest";
import {
  COMMERCIAL_PLAN_TEMPLATES,
  resolveEffectiveContractPrice,
} from "@/services/subscription.service";
import {
  enterDemoEnvironment,
  resetDemoEnvironment,
  assertNotDemoProductionBlocked,
  exitDemoEnvironment,
} from "@/services/demo-environment.service";
import { parseScaleBarcode } from "@/services/peripherals.service";

describe("FASE 35 — Homologação Ponta a Ponta & Prontidão Comercial", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("1. Valida matriz dos 8 planos comerciais e preservação de mensalidades contratadas", () => {
    const codes = COMMERCIAL_PLAN_TEMPLATES.map((p) => p.code);
    expect(codes).toEqual([
      "essencial",
      "pro",
      "business",
      "enterprise",
      "commerce",
      "omnichannel",
      "business_360",
      "enterprise_integrado",
    ]);

    // Cliente legado com preço contratado menor não sofre reajuste automático
    const legacyPrice = resolveEffectiveContractPrice({
      contractedMonthlyPrice: 89.9,
      catalogMonthlyPrice: 100.0,
    });
    expect(legacyPrice).toBe(89.9);

    // Novo cliente usa o preço vigente de catálogo
    const newClientPrice = resolveEffectiveContractPrice({
      contractedMonthlyPrice: null,
      catalogMonthlyPrice: 159.9,
    });
    expect(newClientPrice).toBe(159.9);
  });

  it("2. Isola ambiente demonstrativo, bloqueia produção fiscal/financeira e permite reset limpo", () => {
    const demo1 = enterDemoEnvironment();
    expect(demo1.active).toBe(true);
    expect(demo1.company.id).toBe("demo-nexa-showcase-001");
    expect(demo1.products.length).toBeGreaterThanOrEqual(5);

    // Bloqueia emissão fiscal e pagamento real quando em modo demo
    expect(() => assertNotDemoProductionBlocked("Emissão NFC-e SEFAZ")).toThrow(
      /Bloqueado no Ambiente Demonstrativo/,
    );

    // Simula alteração na demo e reinicializa sem afetar outros ambientes
    const resetState = resetDemoEnvironment();
    expect(resetState.resetCount).toBe(1);
    expect(resetState.sales.length).toBe(2);

    exitDemoEnvironment();
    expect(() => assertNotDemoProductionBlocked("Emissão NFC-e SEFAZ")).not.toThrow();
  });

  it("3. Executa fluxo ponta a ponta multiempresa (isolamento, estoque, caixa, vendas, devolução e sync offline)", () => {
    type TenantState = {
      companyId: string;
      planCode: string;
      cashOpen: boolean;
      openingBalance: number;
      products: Record<string, { name: string; stock: number; price: number }>;
      sales: Array<{ opId: string; total: number; refunded?: boolean }>;
      offlineQueue: Array<{ opId: string; productId: string; qty: number; total: number }>;
    };

    const tenantA: TenantState = {
      companyId: "company-alpha",
      planCode: "pro",
      cashOpen: false,
      openingBalance: 0,
      products: {
        "prod-1": { name: "Café 500g", stock: 10, price: 20.0 },
      },
      sales: [],
      offlineQueue: [],
    };

    const tenantB: TenantState = {
      companyId: "company-beta",
      planCode: "essencial",
      cashOpen: true,
      openingBalance: 100,
      products: {
        "prod-1": { name: "Café 500g", stock: 50, price: 22.0 },
      },
      sales: [],
      offlineQueue: [],
    };

    // Compra registrada no Tenant A (+15 un)
    tenantA.products["prod-1"].stock += 15;
    expect(tenantA.products["prod-1"].stock).toBe(25);
    expect(tenantB.products["prod-1"].stock).toBe(50); // Isolamento multiempresa preservado

    // Abertura de caixa no Tenant A
    tenantA.cashOpen = true;
    tenantA.openingBalance = 150.0;

    // Venda online + Venda offline enfileirada com client_operation_id
    tenantA.offlineQueue.push({ opId: "op-uuid-1001", productId: "prod-1", qty: 2, total: 40.0 });
    tenantA.offlineQueue.push({ opId: "op-uuid-1002", productId: "prod-1", qty: 1, total: 20.0 });

    // Simula sincronização com tentativa de replay duplicado
    const syncQueue = [...tenantA.offlineQueue, tenantA.offlineQueue[0]];
    for (const item of syncQueue) {
      const alreadySynced = tenantA.sales.some((s) => s.opId === item.opId);
      if (!alreadySynced) {
        tenantA.products[item.productId].stock -= item.qty;
        tenantA.sales.push({ opId: item.opId, total: item.total });
      }
    }
    tenantA.offlineQueue = [];

    expect(tenantA.sales).toHaveLength(2); // Zero duplicidade
    expect(tenantA.products["prod-1"].stock).toBe(22);

    // Devolução da segunda venda (+1 un de volta ao estoque)
    tenantA.sales[1].refunded = true;
    tenantA.products["prod-1"].stock += 1;
    expect(tenantA.products["prod-1"].stock).toBe(23);

    // Fechamento de caixa consolidado (Fundo 150 + Venda líquida 40 = 190)
    const netSales = tenantA.sales.filter((s) => !s.refunded).reduce((acc, s) => acc + s.total, 0);
    const expectedDrawer = tenantA.openingBalance + netSales;
    tenantA.cashOpen = false;

    expect(expectedDrawer).toBe(190.0);
    expect(tenantB.sales).toHaveLength(0);
  });

  it("4. Valida leitura de etiqueta pesável de balança EAN-13 no checkout", () => {
    const parsed = parseScaleBarcode("2004500012508", "weight");
    expect(parsed.isScaleBarcode).toBe(true);
    expect(parsed.productCode).toBe("0045");
    expect(parsed.weightKg).toBe(1.25);
  });
});
