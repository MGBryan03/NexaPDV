import { describe, expect, it } from "vitest";
import {
  analyzePricing,
  calculateAverageCostAfterRemoval,
  calculateItemMargin,
  calculateWeightedAverageCost,
  resolveHistoricalUnitCost,
} from "@/lib/money";
import {
  canCancelOrder,
  canReceiveOrder,
  maxReturnable,
  remainingToReceive,
  validatePurchaseReturn,
  validateReceipt,
  type PurchaseItemQuantities,
} from "@/lib/purchasing-rules";

describe("38.8 — custo médio ponderado", () => {
  it("exemplo da spec: 100 un a R$ 5 + 100 un a R$ 7 → custo médio R$ 6", () => {
    const afterFirst = calculateWeightedAverageCost(0, 0, 100, 5);
    expect(afterFirst).toBe(5);
    expect(calculateWeightedAverageCost(100, afterFirst, 100, 7)).toBe(6);
  });

  it("considera o saldo anterior na ponderação", () => {
    // 10 un a R$ 10 + 30 un a R$ 6 = (100 + 180) / 40 = 7
    expect(calculateWeightedAverageCost(10, 10, 30, 6)).toBe(7);
  });

  it("estoque zerado: custo médio é o custo da entrada", () => {
    expect(calculateWeightedAverageCost(0, 9.99, 50, 4)).toBe(4);
  });

  it("saldo anterior negativo tem peso 0 (mesma política do núcleo SQL)", () => {
    expect(calculateWeightedAverageCost(-20, 10, 100, 7)).toBe(7);
  });

  it("entrada inválida não altera o custo vigente", () => {
    expect(calculateWeightedAverageCost(100, 6, 0, 7)).toBe(6);
  });

  it("devolução ao fornecedor remove quantidade x custo original do valor em estoque", () => {
    // 200 un, médio R$ 6 (valor R$ 1.200); devolve 100 un compradas a R$ 7
    // → restam 100 un valendo R$ 500 → médio R$ 5.
    expect(calculateAverageCostAfterRemoval(200, 6, 100, 7)).toBe(5);
  });

  it("devolução que zera o estoque mantém o custo vigente", () => {
    expect(calculateAverageCostAfterRemoval(100, 6, 100, 7)).toBe(6);
  });

  it("custo médio após remoção nunca fica negativo", () => {
    expect(calculateAverageCostAfterRemoval(10, 1, 5, 100)).toBe(0);
  });
});

describe("38.8 — margem × markup", () => {
  it("exemplo da spec: custo R$ 6, venda R$ 10 → lucro R$ 4, margem 40%, markup 66,7%", () => {
    const pricing = analyzePricing(6, 10);
    expect(pricing.unitProfit).toBe(4);
    expect(pricing.marginPercent).toBe(40);
    expect(pricing.markupPercent).toBe(66.67);
    expect(pricing.isLoss).toBe(false);
  });

  it("calculateItemMargin diferencia margem (lucro/receita) de markup (lucro/custo)", () => {
    const margin = calculateItemMargin(1000, 6, 100);
    expect(margin.cmvCost).toBe(600);
    expect(margin.grossProfit).toBe(400);
    expect(margin.marginPercent).toBe(40);
    expect(margin.markupPercent).toBe(66.67);
  });

  it("prejuízo aparece como margem/markup negativos, sem clamp para zero", () => {
    const pricing = analyzePricing(10, 8);
    expect(pricing.unitProfit).toBe(-2);
    expect(pricing.marginPercent).toBe(-25);
    expect(pricing.markupPercent).toBe(-20);
    expect(pricing.isLoss).toBe(true);

    const margin = calculateItemMargin(800, 10, 100);
    expect(margin.grossProfit).toBe(-200);
    expect(margin.marginPercent).toBe(-25);
    expect(margin.isLoss).toBe(true);
  });

  it("snapshot histórico vence o custo atual; custo atual é só estimativa sem snapshot", () => {
    expect(resolveHistoricalUnitCost(6, 99)).toBe(6);
    expect(resolveHistoricalUnitCost(0, 99)).toBe(0);
    expect(resolveHistoricalUnitCost(null, 99)).toBe(99);
    expect(resolveHistoricalUnitCost(undefined, undefined)).toBe(0);
  });
});

const item = (overrides: Partial<PurchaseItemQuantities> = {}): PurchaseItemQuantities => ({
  id: "item-1",
  product_name: "Produto A",
  quantity: 100,
  received_quantity: 0,
  returned_quantity: 0,
  unit_cost: 5,
  ...overrides,
});

describe("38.7 — regras de recebimento", () => {
  it("recebimento integral gera conta a pagar pelo valor recebido e completa o pedido", () => {
    const result = validateReceipt(
      "ordered",
      [item()],
      [{ purchase_order_item_id: "item-1", quantity: 100 }],
    );
    expect(result.totalReceived).toBe(500);
    expect(result.completesOrder).toBe(true);
    expect(result.hasOverReceipt).toBe(false);
  });

  it("recebimento parcial só conta a quantidade recebida", () => {
    const result = validateReceipt(
      "ordered",
      [item()],
      [{ purchase_order_item_id: "item-1", quantity: 40 }],
    );
    expect(result.totalReceived).toBe(200);
    expect(result.completesOrder).toBe(false);
  });

  it("segundo recebimento parcial completa o pedido pelo saldo", () => {
    const items = [item({ received_quantity: 40 })];
    expect(remainingToReceive(items[0])).toBe(60);
    const result = validateReceipt("partially_received", items, [
      { purchase_order_item_id: "item-1", quantity: 60 },
    ]);
    expect(result.totalReceived).toBe(300);
    expect(result.completesOrder).toBe(true);
  });

  it("acima do autorizado sem justificativa é rejeitado", () => {
    expect(() =>
      validateReceipt("ordered", [item()], [{ purchase_order_item_id: "item-1", quantity: 101 }]),
    ).toThrow(/acima do autorizado/);
  });

  it("acima do autorizado com justificativa registrada é aceito e sinalizado", () => {
    const result = validateReceipt(
      "ordered",
      [item()],
      [{ purchase_order_item_id: "item-1", quantity: 101 }],
      "Fornecedor enviou 1 un a mais, conferido na NF",
    );
    expect(result.hasOverReceipt).toBe(true);
    expect(result.totalReceived).toBe(505);
  });

  it("pedido em rascunho não recebe (aprovação antes do recebimento)", () => {
    expect(() =>
      validateReceipt("draft", [item()], [{ purchase_order_item_id: "item-1", quantity: 10 }]),
    ).toThrow(/não aprovado/);
  });

  it("pedido já recebido/cancelado não recebe de novo", () => {
    expect(() =>
      validateReceipt(
        "received",
        [item({ received_quantity: 100 })],
        [{ purchase_order_item_id: "item-1", quantity: 1 }],
      ),
    ).toThrow(/já foi recebido/);
    expect(() =>
      validateReceipt("cancelled", [item()], [{ purchase_order_item_id: "item-1", quantity: 1 }]),
    ).toThrow(/não pode ser recebido/);
  });

  it("quantidade zero/negativa e item de outro pedido são rejeitados", () => {
    expect(() =>
      validateReceipt("ordered", [item()], [{ purchase_order_item_id: "item-1", quantity: 0 }]),
    ).toThrow(/maior que zero/);
    expect(() =>
      validateReceipt("ordered", [item()], [{ purchase_order_item_id: "outro", quantity: 1 }]),
    ).toThrow(/não pertence/);
  });

  it("linhas repetidas do mesmo item são agregadas antes de validar o teto", () => {
    expect(() =>
      validateReceipt(
        "ordered",
        [item()],
        [
          { purchase_order_item_id: "item-1", quantity: 60 },
          { purchase_order_item_id: "item-1", quantity: 60 },
        ],
      ),
    ).toThrow(/acima do autorizado/);
  });

  it("transições permitidas por status", () => {
    expect(canReceiveOrder("ordered")).toBe(true);
    expect(canReceiveOrder("partially_received")).toBe(true);
    expect(canReceiveOrder("draft")).toBe(false);
    expect(canReceiveOrder("received")).toBe(false);
    expect(canCancelOrder("draft")).toBe(true);
    expect(canCancelOrder("ordered")).toBe(true);
    expect(canCancelOrder("partially_received")).toBe(true);
    expect(canCancelOrder("received")).toBe(false);
    expect(canCancelOrder("cancelled")).toBe(false);
  });
});

describe("38.7 — regras de devolução ao fornecedor", () => {
  it("crédito é quantidade x custo da compra original", () => {
    const items = item({ received_quantity: 100, returned_quantity: 10, unit_cost: 7 });
    expect(maxReturnable(items)).toBe(90);
    expect(validatePurchaseReturn(items, 30, "Avariado")).toEqual({
      quantity: 30,
      creditAmount: 210,
    });
  });

  it("não devolve além do recebido líquido de devoluções anteriores", () => {
    const items = item({ received_quantity: 100, returned_quantity: 90 });
    expect(() => validatePurchaseReturn(items, 11, "Avariado")).toThrow(/máximo disponível: 10/);
  });

  it("sem recebimento não há devolução; motivo é obrigatório", () => {
    expect(() => validatePurchaseReturn(item(), 1, "Avariado")).toThrow(/máximo disponível: 0/);
    expect(() => validatePurchaseReturn(item({ received_quantity: 10 }), 1, "  ")).toThrow(
      /motivo/,
    );
  });
});
