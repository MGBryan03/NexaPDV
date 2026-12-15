import { describe, expect, it } from "vitest";
import { computeCommercialSnapshot } from "@/lib/commercial-metrics";

describe("Fase 40.19 — indicadores comerciais da Nexa", () => {
  it("calcula MRR, ARR, ticket, churn e margem sem inventar dados", () => {
    const snap = computeCommercialSnapshot({
      activeClients: 4,
      monthlyRecurring: [100, 159.9, 229.9, 349.9],
      clientsLostInPeriod: 1,
      clientsAtPeriodStart: 5,
      overdueAmount: 100,
      overdueClients: 1,
      supportTickets: 7,
      avgFirstResponseHours: 3.5,
      setupRevenue: 400,
      customDevRevenue: 0,
      operatingCosts: 500,
    });
    expect(snap.mrr).toBe(839.7);
    expect(snap.arr).toBe(10076.4);
    expect(snap.averageTicket).toBe(209.93);
    expect(snap.churnRate).toBe(0.2);
    expect(snap.costPerClient).toBe(125);
    expect(snap.operatingMargin).toBeGreaterThan(0);
  });

  it("zero clientes não divide por zero", () => {
    const snap = computeCommercialSnapshot({
      activeClients: 0,
      monthlyRecurring: [],
      clientsLostInPeriod: 0,
      clientsAtPeriodStart: 0,
      overdueAmount: 0,
      overdueClients: 0,
      supportTickets: 0,
      avgFirstResponseHours: null,
      setupRevenue: 0,
      customDevRevenue: 0,
      operatingCosts: 0,
    });
    expect(snap.mrr).toBe(0);
    expect(snap.averageTicket).toBe(0);
    expect(snap.churnRate).toBe(0);
  });
});
