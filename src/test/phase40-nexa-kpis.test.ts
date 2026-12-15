import { describe, expect, it } from "vitest";
import { computeNexaSaasKpis } from "@/lib/nexa-saas-kpis";

describe("Fase 40.19 — Indicadores SaaS da própria Nexa", () => {
  it("calcula MRR, ARR, ticket médio, churn, custo por cliente e margem operacional", () => {
    const res = computeNexaSaasKpis({
      activeCustomers: 5,
      monthlyRecurringRevenue: 559.9,
      canceledCustomersInMonth: 0,
      delinquentInvoicesCount: 1,
      delinquentAmount: 100,
      monthlyInfraAndSupportCost: 180,
      ticketsOpenedInMonth: 4,
      avgFirstResponseMinutes: 25,
      setupRevenueInMonth: 400,
      customServicesRevenueInMonth: 150,
    });

    expect(res.mrr).toBe(559.9);
    expect(res.arr).toBe(6718.8);
    expect(res.averageTicket).toBe(111.98);
    expect(res.churnRatePercent).toBe(0);
    expect(res.costPerCustomer).toBe(36);
    expect(res.totalMonthlyRevenue).toBe(1109.9);
    expect(res.operatingMarginPercent).toBe(83.78);
  });

  it("evita divisão por zero quando não há clientes ativos", () => {
    const res = computeNexaSaasKpis({
      activeCustomers: 0,
      monthlyRecurringRevenue: 0,
      canceledCustomersInMonth: 0,
      delinquentInvoicesCount: 0,
      delinquentAmount: 0,
      monthlyInfraAndSupportCost: 120,
      ticketsOpenedInMonth: 0,
      avgFirstResponseMinutes: 0,
      setupRevenueInMonth: 0,
      customServicesRevenueInMonth: 0,
    });

    expect(res.averageTicket).toBe(0);
    expect(res.costPerCustomer).toBe(0);
    expect(res.operatingMarginPercent).toBe(0);
  });
});
