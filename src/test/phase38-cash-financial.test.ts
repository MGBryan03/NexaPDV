import { describe, expect, it } from "vitest";
import {
  buildProjection,
  cashFromPayments,
  computeDre,
  expectedCash,
  historicalCmv,
  paymentsByMethod,
  remainingAmount,
  transferEffect,
} from "@/lib/financial-rules";

describe("38.14 — esperado da gaveta", () => {
  it("exemplo da spec: 100 + 500 + 50 - 200 - 30 = 420", () => {
    expect(
      expectedCash({
        openingAmount: 100,
        cashSales: 500,
        suprimento: 50,
        sangria: 200,
        cashRefunds: 30,
      }),
    ).toBe(420);
  });

  it("venda dividida: só a parte em dinheiro entra na gaveta", () => {
    const payments = [
      { method: "dinheiro", amount: 200 },
      { method: "pix", amount: 300 },
      { method: "credito", amount: 400 },
    ];
    expect(cashFromPayments(payments)).toBe(200);
    expect(paymentsByMethod(payments)).toEqual({ dinheiro: 200, pix: 300, credito: 400 });
    expect(
      expectedCash({
        openingAmount: 100,
        cashSales: cashFromPayments(payments),
        suprimento: 0,
        sangria: 0,
        cashRefunds: 0,
      }),
    ).toBe(300);
  });

  it("estorno em dinheiro subtrai; venda cancelada reembolsada não conta em dobro", () => {
    // Venda de 500 em dinheiro cancelada com reembolso de 500 na mesma sessão.
    expect(
      expectedCash({
        openingAmount: 100,
        cashSales: 500,
        suprimento: 0,
        sangria: 0,
        cashRefunds: 500,
      }),
    ).toBe(100);
  });

  it("Pix/cartão/online fora da gaveta mesmo com venda alta", () => {
    expect(
      cashFromPayments([
        { method: "pix", amount: 300 },
        { method: "debito", amount: 400 },
      ]),
    ).toBe(0);
  });
});

describe("38.16 — transferência entre contas próprias é neutra", () => {
  it("não vira receita, despesa nem fluxo; só muda onde o dinheiro está", () => {
    const effect = transferEffect(300);
    expect(effect.fromDelta).toBe(-300);
    expect(effect.toDelta).toBe(300);
    expect(effect.revenue).toBe(0);
    expect(effect.expense).toBe(0);
    expect(effect.cashFlowNet).toBe(0);
  });
});

describe("38.16 — DRE única", () => {
  it("devolução deduz receita (não é despesa) e CMV é histórico", () => {
    // Vendas 1.200, devolução 30, CMV histórico líquido 585, fixa 100, taxa 8.
    const dre = computeDre({
      grossRevenue: 1200,
      salesDiscounts: 0,
      refundsDeduction: 30,
      otherIncome: 0,
      taxes: 0,
      cmv: 585,
      fixedExpenses: 100,
      variableExpenses: 0,
      cardFees: 8,
    });
    expect(dre.netRevenue).toBe(1170);
    expect(dre.grossProfit).toBe(585);
    expect(dre.netProfit).toBe(477);
  });

  it("homologação 38.20: vendas líquidas 250, CMV 125, lucro bruto 125", () => {
    const cmv = historicalCmv([
      { quantity: 20, returnedResellableQty: 5, historicalUnitCost: 5 },
      { quantity: 10, historicalUnitCost: 5 },
    ]);
    expect(cmv).toBe(125);
    const dre = computeDre({
      grossRevenue: 300,
      salesDiscounts: 0,
      refundsDeduction: 50,
      otherIncome: 0,
      taxes: 0,
      cmv,
      fixedExpenses: 0,
      variableExpenses: 0,
      cardFees: 0,
    });
    expect(dre.netRevenue).toBe(250);
    expect(dre.grossProfit).toBe(125);
  });

  it("custo atual diferente não reescreve o CMV histórico", () => {
    expect(historicalCmv([{ quantity: 10, historicalUnitCost: 5 }])).toBe(50);
  });
});

describe("38.16 — projeção separada do realizado", () => {
  it("vencido entra hoje e título parcial projeta só o saldo", () => {
    const points = buildProjection({
      daysAhead: 2,
      initialBalance: 1000,
      todayIso: "2026-12-13",
      titles: [
        // Conta a pagar vencida de 500 já baixada 200: projeta 300 hoje.
        {
          kind: "expense",
          amount: 500,
          settledAmount: 200,
          paid: false,
          dueDate: "2026-12-01",
        },
        { kind: "income", amount: 150, paid: false, dueDate: "2026-12-15" },
        { kind: "income", amount: 999, settledAmount: 999, paid: true, dueDate: "2026-12-13" },
      ],
      cardReceivables: [
        { netAmount: 392, settled: false, expectedDate: "2026-12-14", status: "pending" },
        { netAmount: 100, settled: false, expectedDate: "2026-12-13", status: "cancelled" },
      ],
    });
    expect(points[0]).toMatchObject({ date: "2026-12-13", outflows: 300, projectedBalance: 700 });
    expect(points[1]).toMatchObject({ inflows: 392, projectedBalance: 1092 });
    expect(points[2]).toMatchObject({ inflows: 150, projectedBalance: 1242 });
  });

  it("saldo restante de título baixado parcialmente", () => {
    expect(remainingAmount({ amount: 500, settledAmount: 200, paid: false })).toBe(300);
    expect(remainingAmount({ amount: 500, settledAmount: 500, paid: true })).toBe(0);
  });
});
