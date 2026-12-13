import { describe, expect, it } from "vitest";
import {
  aggregatePaymentsByMethod,
  dashboardCoreFromIndicators,
  dashboardPeriodRange,
  localDateInTimezone,
  netRevenueFromFacts,
  overdueReceivables,
  salesReportSummaryFromIndicators,
  zonedDateStartUtcIso,
  type CommercialIndicators,
} from "@/lib/reporting-rules";

function indicatorsFixture(): CommercialIndicators {
  const base = {
    period: {
      from: "2026-12-10",
      to: "2026-12-10",
      timezone: "America/Sao_Paulo",
      opening: "inclusiva",
      closing: "exclusiva",
    },
    gross_revenue: 1300,
    discounts: 0,
    refunds_deduction: 50,
    net_revenue: 1250,
    presencial_net_revenue: 1150,
    online_gross_revenue: 100,
    online_net_revenue: 100,
    online_orders_count: 1,
    sales_count: 3,
    presencial_sales_count: 2,
    avg_ticket: 416.67,
    cancelled_count: 0,
    cancelled_amount: 0,
    refunds_count: 1,
    refunds_money_amount: 50,
    cmv_cost: 605,
    cmv_known_cost: 525,
    cmv_estimated_amount: 80,
    estimated_cost_sales_count: 1,
    gross_profit: 645,
    margin_pct: 51.6,
    markup_pct: 106.61,
    expenses: 70,
    fixed_expenses: 70,
    variable_expenses: 0,
    taxes: 0,
    other_income: 0,
    card_fees: 0,
    payments_by_method: [],
    daily_series: [],
    hourly_series: [],
    products: [],
    operators: [],
    customers: [],
    inventory: {
      as_of: "2026-12-10T00:00:00Z",
      active_skus: 0,
      physical_units: 0,
      available_units: 0,
      reserved_units: 0,
      damaged_units: 0,
      in_transit_units: 0,
      stock_value_cost: 0,
      available_value_cost: 0,
      available_value_price: 0,
      negative_available_skus: 0,
    },
    purchases: { received_amount: 0, received_units: 0, received_entries: 0, ordered_amount: 0 },
    receivables: {
      as_of: "2026-12-10",
      open_amount: 80,
      overdue_amount: 80,
      overdue_count: 1,
      card_open_amount: 0,
      supplier_overdue_amount: 0,
      legacy_unbilled_remaining_amount: 0,
    },
    stagnant_products: [],
    cash_drawer: {
      cash_sales: 0,
      suprimentos: 0,
      sangrias: 0,
      cash_refunds: 0,
      title_receipts: 0,
      title_payments: 0,
      inflows: 0,
      outflows: 0,
      net_movement: 0,
    },
  } satisfies CommercialIndicators;
  return base;
}

describe("38.17 — consistência dashboard x relatório de vendas", () => {
  it("mesmos indicadores geram o mesmo faturamento líquido nos dois", () => {
    const ind = indicatorsFixture();
    const dashboard = dashboardCoreFromIndicators(ind);
    const report = salesReportSummaryFromIndicators(ind);
    expect(dashboard.revenue).toBe(1250);
    expect(report.netRevenue).toBe(dashboard.revenue);
    expect(report.salesCount).toBe(dashboard.salesCount);
    expect(report.avgTicket).toBe(dashboard.avgTicket);
  });

  it("devolução parcial conta pelo líquido: 1000 - 50 = 950, venda não some", () => {
    const result = netRevenueFromFacts(
      [
        {
          channel: "presencial",
          grossAmount: 1000,
          discountAmount: 0,
          countsInSalesCount: true,
        },
      ],
      50,
    );
    expect(result.netRevenue).toBe(950);
    expect(result.salesCount).toBe(1);
    expect(result.avgTicket).toBe(950);
  });

  it("canal online pago entra identificado no faturamento", () => {
    const result = netRevenueFromFacts(
      [
        { channel: "presencial", grossAmount: 200, discountAmount: 0, countsInSalesCount: true },
        {
          channel: "online",
          grossAmount: 100,
          discountAmount: 0,
          onlineRefundsAmount: 0,
          countsInSalesCount: true,
        },
      ],
      0,
    );
    expect(result.netRevenue).toBe(300);
    expect(result.onlineNetRevenue).toBe(100);
    expect(result.salesCount).toBe(2);
  });
});

describe("38.17 — pagamentos pela modalidade real", () => {
  it("venda dividida aparece em cada modalidade, sem 'multiplo'", () => {
    const byMethod = aggregatePaymentsByMethod(
      [
        { method: "dinheiro", amount: 600, status: "manual_registered" },
        { method: "pix", amount: 400, status: "manual_registered" },
        { method: "pix", amount: 100, status: "provider_confirmed" },
        { method: "fiado", amount: 50, status: "manual_registered" },
        { method: "pix", amount: 999, status: "charge_generated" },
      ],
      [{ method: "dinheiro", amount: 50 }],
    );
    expect(byMethod).toEqual([
      {
        method: "dinheiro",
        received_amount: 600,
        refunded_amount: 50,
        net_received_amount: 550,
        transactions: 1,
      },
      {
        method: "pix",
        received_amount: 500,
        refunded_amount: 0,
        net_received_amount: 500,
        transactions: 2,
      },
    ]);
  });
});

describe("38.17 — período e fuso da empresa", () => {
  it("venda das 23h30 local pertence ao dia local, não ao dia UTC", () => {
    // 10/12 23h30 em America/Sao_Paulo = 11/12 02h30 UTC.
    expect(localDateInTimezone("2026-12-11T02:30:00Z", "America/Sao_Paulo")).toBe("2026-12-10");
    expect(zonedDateStartUtcIso("2026-12-10", "America/Sao_Paulo")).toBe(
      "2026-12-10T03:00:00.000Z",
    );
    expect(zonedDateStartUtcIso("2026-12-11", "America/Sao_Paulo")).toBe(
      "2026-12-11T03:00:00.000Z",
    );
  });

  it("limites do dashboard: abertura inclusiva e anterior comparável", () => {
    expect(dashboardPeriodRange("today", "2026-12-13")).toEqual({
      from: "2026-12-13",
      to: "2026-12-13",
      prevFrom: "2026-12-12",
      prevTo: "2026-12-12",
    });
    expect(dashboardPeriodRange("7d", "2026-12-13")).toEqual({
      from: "2026-12-07",
      to: "2026-12-13",
      prevFrom: "2026-11-30",
      prevTo: "2026-12-06",
    });
    expect(dashboardPeriodRange("month", "2026-12-13")).toEqual({
      from: "2026-12-01",
      to: "2026-12-13",
      prevFrom: "2026-11-01",
      prevTo: "2026-11-30",
    });
  });
});

describe("38.17 — inadimplência", () => {
  it("só título vencido pelo saldo restante; vencendo hoje não é inadimplência", () => {
    const result = overdueReceivables(
      [
        { amount: 90, settledAmount: 10, paid: false, dueDate: "2026-12-01" },
        { amount: 50, paid: false, dueDate: "2026-12-13" },
        { amount: 70, paid: true, dueDate: "2026-11-01" },
        { amount: 30, paid: false, dueDate: "2026-12-20" },
      ],
      "2026-12-13",
    );
    expect(result).toEqual({ overdueAmount: 80, overdueCount: 1, openAmount: 160 });
  });
});
