import { describe, expect, it } from "vitest";
import {
  allocationEffect,
  autoAllocateRefund,
  computeReversalGrossValue,
  loyaltyReversalAmount,
  normalizeAuthorizationMode,
  refundMethodCap,
  splitReceivableAndRefund,
  stockEffectForCondition,
} from "@/lib/reversal-rules";
import { saleReversalSchema } from "@/schemas/pdv.schema";

describe("38.15 — valor proporcional ao efetivamente pago", () => {
  it("devolução em venda com 50% de desconto reembolsa metade do preço cheio", () => {
    // 10 un x R$ 20 = 200, desconto de 100, total pago 100. Devolve 2.
    const gross = computeReversalGrossValue({
      saleTotal: 100,
      itemsSubtotal: 200,
      totalQuantity: 10,
      returnedItems: [{ quantity: 2, unitPrice: 20 }],
      priorGrossReversed: 0,
      completesSale: false,
    });
    expect(gross).toBe(20);
  });

  it("acréscimo e taxa de entrega também são rateados", () => {
    // Subtotal 100, total 120 (entrega). Devolve metade dos itens.
    const gross = computeReversalGrossValue({
      saleTotal: 120,
      itemsSubtotal: 100,
      totalQuantity: 4,
      returnedItems: [{ quantity: 2, unitPrice: 25 }],
      priorGrossReversed: 0,
      completesSale: false,
    });
    expect(gross).toBe(60);
  });

  it("reversão que completa a venda fecha exatamente no saldo restante", () => {
    const gross = computeReversalGrossValue({
      saleTotal: 99.99,
      itemsSubtotal: 300,
      totalQuantity: 3,
      returnedItems: [{ quantity: 1, unitPrice: 100 }],
      priorGrossReversed: 66.66,
      completesSale: true,
    });
    expect(gross).toBe(33.33);
  });

  it("teto: reversões acumuladas nunca passam do total da venda", () => {
    const gross = computeReversalGrossValue({
      saleTotal: 50,
      itemsSubtotal: 50,
      totalQuantity: 5,
      returnedItems: [{ quantity: 5, unitPrice: 10 }],
      priorGrossReversed: 40,
      completesSale: false,
    });
    expect(gross).toBe(10);
  });

  it("38.20: devolver 5 de 20 un a R$ 10 em dinheiro reembolsa R$ 50", () => {
    const gross = computeReversalGrossValue({
      saleTotal: 200,
      itemsSubtotal: 200,
      totalQuantity: 20,
      returnedItems: [{ quantity: 5, unitPrice: 10 }],
      priorGrossReversed: 0,
      completesSale: false,
    });
    const split = splitReceivableAndRefund({
      grossValue: gross,
      outstandingReceivable: 0,
      paidEffective: 200,
      priorMoneyRefunded: 0,
    });
    expect(gross).toBe(50);
    expect(split.moneyRefund).toBe(50);
    expect(split.receivableReduction).toBe(0);
  });
});

describe("38.15 — parcial, conta a receber e teto pelo pago", () => {
  it("cancelamento de venda parcial extingue o saldo a receber antes de reembolsar", () => {
    // Total 100, pago 40, a receber 60. Cancela tudo.
    const split = splitReceivableAndRefund({
      grossValue: 100,
      outstandingReceivable: 60,
      paidEffective: 40,
      priorMoneyRefunded: 0,
    });
    expect(split.receivableReduction).toBe(60);
    expect(split.moneyRefund).toBe(40);
    expect(split.cappedByPaid).toBe(false);
  });

  it("devolução parcial primeiro abate o saldo a receber aberto", () => {
    const split = splitReceivableAndRefund({
      grossValue: 50,
      outstandingReceivable: 60,
      paidEffective: 40,
      priorMoneyRefunded: 0,
    });
    expect(split.receivableReduction).toBe(50);
    expect(split.moneyRefund).toBe(0);
  });

  it("reembolso é limitado ao pago líquido de troco ainda não devolvido", () => {
    const split = splitReceivableAndRefund({
      grossValue: 80,
      outstandingReceivable: 0,
      paidEffective: 100,
      priorMoneyRefunded: 50,
    });
    expect(split.moneyRefund).toBe(50);
    expect(split.cappedByPaid).toBe(true);
  });

  it("teto por modalidade: não devolve em dinheiro o que entrou em Pix", () => {
    const cap = refundMethodCap({
      method: "dinheiro",
      paidByMethod: { pix: 100 },
      priorRefundedByMethod: {},
      paidEffective: 100,
      priorMoneyRefunded: 0,
    });
    expect(cap).toBe(0);
  });

  it("teto por modalidade considera reembolsos anteriores na mesma modalidade", () => {
    const cap = refundMethodCap({
      method: "dinheiro",
      paidByMethod: { dinheiro: 60, pix: 40 },
      priorRefundedByMethod: { dinheiro: 25 },
      paidEffective: 100,
      priorMoneyRefunded: 25,
    });
    expect(cap).toBe(35);
  });

  it("crédito do cliente pode substituir qualquer modalidade", () => {
    const cap = refundMethodCap({
      method: "credito_cliente",
      paidByMethod: { pix: 100 },
      priorRefundedByMethod: {},
      paidEffective: 100,
      priorMoneyRefunded: 30,
    });
    expect(cap).toBe(70);
  });

  it("alocação automática devolve em cada modalidade o que nela entrou", () => {
    const allocations = autoAllocateRefund({
      moneyRefund: 50,
      paidByMethod: { dinheiro: 60, pix: 40 },
      priorRefundedByMethod: {},
      paidEffective: 100,
      priorMoneyRefunded: 0,
    });
    expect(allocations).toEqual([
      { method: "dinheiro", amount: 30 },
      { method: "pix", amount: 20 },
    ]);
    expect(allocations.reduce((acc, a) => acc + a.amount, 0)).toBe(50);
  });
});

describe("38.15 — condição por item e efeitos por método", () => {
  it("revendável volta ao disponível e ao saldo da variação", () => {
    expect(stockEffectForCondition("revendavel")).toEqual({
      physicalDeltaPerUnit: 1,
      damagedDeltaPerUnit: 0,
      availableDeltaPerUnit: 1,
      variantDeltaPerUnit: 1,
    });
  });

  it("danificado volta ao físico como avariado, nunca ao disponível", () => {
    const effect = stockEffectForCondition("danificado");
    expect(effect.physicalDeltaPerUnit).toBe(1);
    expect(effect.damagedDeltaPerUnit).toBe(1);
    expect(effect.availableDeltaPerUnit).toBe(0);
    expect(effect.variantDeltaPerUnit).toBe(0);
  });

  it("sem retorno não movimenta estoque", () => {
    expect(stockEffectForCondition("sem_retorno").physicalDeltaPerUnit).toBe(0);
  });

  it("dinheiro com caixa aberto sai da gaveta; sem caixa vira pendência", () => {
    expect(
      allocationEffect({ method: "dinheiro", providerConfirmed: false, hasOpenCashSession: true }),
    ).toBe("saida_gaveta");
    expect(
      allocationEffect({
        method: "dinheiro",
        providerConfirmed: false,
        hasOpenCashSession: false,
      }),
    ).toBe("pendencia_caixa");
  });

  it("Pix confirmado pelo provedor não vira estorno manual silencioso", () => {
    expect(
      allocationEffect({ method: "pix", providerConfirmed: true, hasOpenCashSession: true }),
    ).toBe("pendencia_provedor");
    expect(
      allocationEffect({ method: "pix", providerConfirmed: false, hasOpenCashSession: true }),
    ).toBe("estorno_financeiro_manual");
    expect(
      allocationEffect({
        method: "credito",
        providerConfirmed: true,
        hasOpenCashSession: true,
      }),
    ).toBe("pendencia_provedor");
  });

  it("fidelidade reverte proporcionalmente ao valor acumulado revertido", () => {
    expect(
      loyaltyReversalAmount({
        earned: 100,
        saleTotal: 200,
        cumulativeGrossReversed: 50,
        alreadyReversed: 0,
      }),
    ).toBe(25);
    expect(
      loyaltyReversalAmount({
        earned: 100,
        saleTotal: 200,
        cumulativeGrossReversed: 200,
        alreadyReversed: 25,
      }),
    ).toBe(75);
  });

  it("modos de autorização históricos são normalizados", () => {
    expect(normalizeAuthorizationMode("direct")).toBe("direct");
    expect(normalizeAuthorizationMode("all")).toBe("direct");
    expect(normalizeAuthorizationMode("pin")).toBe("pin");
    expect(normalizeAuthorizationMode("auth_required")).toBe("pin");
    expect(normalizeAuthorizationMode("none")).toBe("none");
    expect(normalizeAuthorizationMode(null)).toBe("none");
  });
});

describe("38.15 — schema da reversão", () => {
  const base = {
    saleId: "11111111-1111-4111-8111-111111111111",
    reason: "Cliente desistiu",
    idempotencyKey: "22222222-2222-4222-8222-222222222222",
  };

  it("devolução exige itens com condição", () => {
    expect(() => saleReversalSchema.parse({ ...base, kind: "devolucao", items: null })).toThrow();
    const parsed = saleReversalSchema.parse({
      ...base,
      kind: "devolucao",
      managerPin: "1234",
      items: [
        {
          sale_item_id: "33333333-3333-4333-8333-333333333333",
          quantity: 1,
          condition: "danificado",
        },
      ],
      refundMethod: "pix",
    });
    expect(parsed.items?.[0]?.condition).toBe("danificado");
  });

  it("estorno financeiro sem itens exige valor; PIN é opcional no schema (banco decide)", () => {
    expect(() =>
      saleReversalSchema.parse({ ...base, kind: "estorno_financeiro", items: null }),
    ).toThrow();
    const parsed = saleReversalSchema.parse({
      ...base,
      kind: "estorno_financeiro",
      items: null,
      refundAmount: 10,
      refundMethod: "dinheiro",
    });
    expect(parsed.refundAmount).toBe(10);
  });

  it("justificativa curta é rejeitada", () => {
    expect(() =>
      saleReversalSchema.parse({ ...base, kind: "cancelamento", reason: "x", items: null }),
    ).toThrow();
  });
});
