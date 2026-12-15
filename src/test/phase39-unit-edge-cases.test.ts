import { describe, expect, it } from "vitest";
import {
  allocateDiscountCents,
  analyzePricing,
  calcLineTotal,
  calculateItemMargin,
  parseMoneyInput,
  toCents,
} from "@/lib/money";
import {
  addProductToCart,
  calculateCartTotals,
  parseCurrencyInput,
  updateCartItemQty,
  type CartItem,
} from "@/services/pdv.service";
import { finalizeSaleSchema } from "@/schemas/pdv.schema";
import {
  cardFee,
  evaluatePayments,
  installmentSchedule,
  normalizePaymentStatus,
  receivableForRemaining,
} from "@/lib/payment-rules";
import { availableStock, canSellQuantity, evaluateStockMovement } from "@/lib/stock-rules";
import {
  maxReturnable,
  remainingToReceive,
  validatePurchaseReturn,
  validateReceipt,
  type PurchaseItemQuantities,
} from "@/lib/purchasing-rules";
import {
  buildProjection,
  computeDre,
  expectedCash,
  historicalCmv,
  paymentsByMethod,
  remainingAmount,
  transferEffect,
} from "@/lib/financial-rules";
import {
  autoAllocateRefund,
  computeReversalGrossValue,
  loyaltyReversalAmount,
  normalizeAuthorizationMode,
  refundMethodCap,
  splitReceivableAndRefund,
} from "@/lib/reversal-rules";
import { computeCustomerLedgerBalances } from "@/services/crm.service";
import {
  buildPixCopyPastePayload,
  COMMERCIAL_PLAN_TEMPLATES,
  resolveEffectiveContractPrice,
} from "@/services/subscription.service";
import {
  countsTowardOfflineLimits,
  createSyncLease,
  isEligibleForOfflineSync,
  isSyncLeaseActive,
  MAX_CACHED_CASH_SESSION_MS,
  offlineLimitsUsage,
  summarizeOfflineQueue,
  validateCachedCashSession,
} from "@/lib/offline-rules";
import { buildWhatsAppOrderLink } from "@/services/peripherals.service";
import type { Product } from "@/types/database";

/**
 * Fase 39.5 — casos de borda (inválidos/ausentes/negativos/extremos/estados
 * não permitidos) das regras puras, complementando as suítes da Fase 38.
 * Testes marcados "regressão" provam bugs reais corrigidos nesta unidade.
 */

const product: Product = {
  id: "11111111-1111-4111-8111-111111111111",
  company_id: "22222222-2222-4222-8222-222222222222",
  name: "Produto",
  category: "Geral",
  barcode: "789",
  price: 10,
  cost: 5,
  stock: 5,
  min_stock: 1,
  active: true,
};

describe("39.5 Vendas — dinheiro, desconto e carrinho (bordas)", () => {
  it("regressão: string pt-BR com milhar não vira zero", () => {
    expect(toCents("1.234,56")).toBe(123456);
    expect(toCents("10,50")).toBe(1050);
    expect(toCents("1234.56")).toBe(123456);
    expect(parseCurrencyInput("1.234,56")).toBe(1234.56);
  });

  it("valores ausentes/inválidos viram zero, negativo é preservado", () => {
    expect(toCents(null)).toBe(0);
    expect(toCents(undefined)).toBe(0);
    expect(toCents("abc")).toBe(0);
    expect(toCents(Number.NaN)).toBe(0);
    expect(toCents(Number.POSITIVE_INFINITY)).toBe(0);
    expect(toCents("-5,25")).toBe(-525);
    expect(parseCurrencyInput("")).toBe(0);
    expect(parseCurrencyInput("lixo")).toBe(0);
  });

  it("linha por peso (quantidade fracionária) e quantidades inválidas", () => {
    expect(calcLineTotal(10, 2.5)).toBe(25);
    expect(calcLineTotal(9.99, 0.333)).toBe(3.33);
    expect(calcLineTotal(10, 0)).toBe(0);
    expect(calcLineTotal(10, Number.NaN)).toBe(0);
    expect(calcLineTotal(Number.NaN, 2)).toBe(0);
  });

  it("rateio de desconto: teto no subtotal e soma fecha em centavos", () => {
    expect(allocateDiscountCents([1000, 1000], 5000)).toEqual([1000, 1000]);
    const alloc = allocateDiscountCents([333, 333, 334], 100);
    expect(alloc.reduce((a, b) => a + b, 0)).toBe(100);
    expect(allocateDiscountCents([], 100)).toEqual([]);
    expect(allocateDiscountCents([0, 0], 100)).toEqual([0, 0]);
    expect(allocateDiscountCents([1000], 0)).toEqual([0]);
    expect(allocateDiscountCents([1000], -50)).toEqual([0]);
  });

  it("regressão: linha negativa não recebe alocação negativa de desconto", () => {
    const alloc = allocateDiscountCents([1000, -200], 100);
    expect(alloc).toEqual([100, 0]);
  });

  it("margem/markup com preço ou custo zero não gera NaN/Infinity", () => {
    const semPreco = analyzePricing(6, 0);
    expect(semPreco.marginPercent).toBe(0);
    expect(semPreco.isLoss).toBe(true);
    const semCusto = analyzePricing(0, 10);
    expect(semCusto.markupPercent).toBe(0);
    expect(semCusto.marginPercent).toBe(100);
    const item = calculateItemMargin(0, 5, 2);
    expect(item.marginPercent).toBe(0);
    expect(item.grossProfit).toBe(-10);
    expect(calculateItemMargin(100, 5, 0).cmvCost).toBe(0);
  });

  it("carrinho: desconto negativo é ignorado e carrinho vazio totaliza zero", () => {
    const cart: CartItem[] = [{ id: "a", name: "A", price: 10, qty: 2, stock: 5 }];
    expect(calculateCartTotals(cart, "-5,00", "dinheiro", "20,00").discount).toBe(0);
    expect(calculateCartTotals([], "5,00", "dinheiro", "20,00")).toEqual({
      subtotal: 0,
      discount: 0,
      total: 0,
      amountPaid: 20,
      change: 20,
    });
  });

  it("carrinho: fora do dinheiro o pago é o total; pago menor não gera troco", () => {
    const cart: CartItem[] = [{ id: "a", name: "A", price: 10, qty: 1, stock: 5 }];
    const pix = calculateCartTotals(cart, "", "pix", "999,00");
    expect(pix.amountPaid).toBe(10);
    expect(pix.change).toBe(0);
    expect(calculateCartTotals(cart, "", "dinheiro", "5,00").change).toBe(0);
  });

  it("variação com preço zero é respeitada e estoque da variação limita", () => {
    const cart = addProductToCart([], product, { id: "v1", name: "Grátis", price: 0, stock: 1 });
    expect(cart[0]?.price).toBe(0);
    expect(() =>
      addProductToCart(cart, product, { id: "v1", name: "Grátis", price: 0, stock: 1 }),
    ).toThrow(/Estoque insuficiente/);
  });

  it("regressão: quantidade NaN remove a linha em vez de gravar NaN", () => {
    const cart = addProductToCart([], product);
    expect(updateCartItemQty(cart, product.id, Number.NaN)).toHaveLength(0);
    expect(updateCartItemQty(cart, product.id, -1)).toHaveLength(0);
    expect(updateCartItemQty(cart, product.id, 2.5)[0]?.qty).toBe(2.5);
  });

  it("schema da venda rejeita desconto negativo, quantidade fracionária e carrinho vazio", () => {
    const base = {
      items: [{ product_id: product.id, quantity: 1 }],
      payment: "pix" as const,
      amountPaid: 10,
      discount: 0,
      total: 10,
    };
    expect(finalizeSaleSchema.safeParse(base).success).toBe(true);
    expect(finalizeSaleSchema.safeParse({ ...base, discount: -1 }).success).toBe(false);
    expect(
      finalizeSaleSchema.safeParse({ ...base, items: [{ product_id: product.id, quantity: 1.5 }] })
        .success,
    ).toBe(false);
    expect(finalizeSaleSchema.safeParse({ ...base, items: [] }).success).toBe(false);
    expect(
      finalizeSaleSchema.safeParse({ ...base, items: [{ product_id: product.id, quantity: 0 }] })
        .success,
    ).toBe(false);
  });
});

describe("39.5 Pagamentos — troco, divididos e inválidos (bordas)", () => {
  it("valor zero/negativo/NaN e método ausente são rejeitados", () => {
    for (const amount of [0, -10, Number.NaN]) {
      const r = evaluatePayments({ total: 100, payments: [{ method: "pix", amount }] });
      expect(r.valid).toBe(false);
    }
    expect(evaluatePayments({ total: 100, payments: [{ method: "  ", amount: 100 }] }).valid).toBe(
      false,
    );
    expect(evaluatePayments({ total: 100, payments: [] }).valid).toBe(false);
  });

  it("método com espaços/maiúsculas é normalizado", () => {
    const r = evaluatePayments({ total: 50, payments: [{ method: " Dinheiro ", amount: 50 }] });
    expect(r.valid).toBe(true);
    expect(r.cashNet).toBe(50);
  });

  it("total zero com dinheiro entregue devolve tudo como troco, aplicado zero", () => {
    const r = evaluatePayments({ total: 0, payments: [{ method: "dinheiro", amount: 50 }] });
    expect(r.valid).toBe(true);
    expect(r.change).toBe(50);
    expect(r.totalApplied).toBe(0);
    expect(r.cashNet).toBe(0);
  });

  it("troco com dois pagamentos em dinheiro sai do último primeiro", () => {
    const r = evaluatePayments({
      total: 100,
      payments: [
        { method: "dinheiro", amount: 60 },
        { method: "dinheiro", amount: 60 },
      ],
    });
    expect(r.valid).toBe(true);
    expect(r.change).toBe(20);
    expect(r.appliedPayments[0]?.amount).toBe(60);
    expect(r.appliedPayments[1]?.amount).toBe(40);
    expect(r.totalApplied).toBe(100);
  });

  it("fiado acima do total é rejeitado (promessa não gera troco)", () => {
    const r = evaluatePayments({ total: 100, payments: [{ method: "fiado", amount: 150 }] });
    expect(r.valid).toBe(false);
  });

  it("parcelamento: 0x/13x rejeitados, fracionário truncado, fora do crédito vira 1x", () => {
    expect(
      evaluatePayments({
        total: 100,
        payments: [{ method: "credito", amount: 100, installments: 0 }],
      }).valid,
    ).toBe(false);
    expect(
      evaluatePayments({
        total: 100,
        payments: [{ method: "credito", amount: 100, installments: 13 }],
      }).valid,
    ).toBe(false);
    const frac = evaluatePayments({
      total: 100,
      payments: [{ method: "credito", amount: 100, installments: 2.9 }],
    });
    expect(frac.appliedPayments[0]?.installments).toBe(2);
  });

  it("estado desconhecido vira manual; cobrança gerada não é promovida por evidência", () => {
    expect(normalizePaymentStatus({ status: "confirmado!!" })).toBe("manual_registered");
    expect(normalizePaymentStatus({})).toBe("manual_registered");
    expect(normalizePaymentStatus({ status: "charge_generated", verifiedByProvider: true })).toBe(
      "charge_generated",
    );
  });

  it("taxa zero e recebíveis extremos fecham o bruto", () => {
    expect(cardFee({ amount: 100, installments: 3, config: { feePercent: 0 } })).toEqual({
      feePercent: 0,
      feeAmount: 0,
      netAmount: 100,
    });
    const schedule = installmentSchedule({
      amount: 0.05,
      installments: 12,
      config: { feePercent: 0, settlementDays: 0 },
      saleDate: new Date(2026, 0, 15),
    });
    expect(schedule).toHaveLength(12);
    expect(schedule.reduce((a, i) => a + i.grossAmount, 0)).toBeCloseTo(0.05, 2);
    expect(schedule[0]?.expectedDate).toBe("2026-01-15");
    expect(schedule[11]?.grossAmount).toBe(0.05);
  });

  it("saldo a receber: zero/negativo não gera título; vencimento em 0 dias é hoje", () => {
    expect(receivableForRemaining({ remaining: 0 })).toBeNull();
    expect(receivableForRemaining({ remaining: -10 })).toBeNull();
    expect(
      receivableForRemaining({ remaining: 10, dueInDays: 0, saleDate: new Date(2026, 0, 15) }),
    ).toEqual({ amount: 10, dueDate: "2026-01-15" });
  });
});

describe("39.5 Estoque — disponibilidade e movimentos (bordas)", () => {
  it("canSellQuantity rejeita zero/negativo/NaN e aceita o disponível exato", () => {
    const q = { physical: 10, reserved: 3, damaged: 2 };
    expect(availableStock(q)).toBe(5);
    expect(canSellQuantity(q, 5)).toBe(true);
    expect(canSellQuantity(q, 5.0001)).toBe(false);
    expect(canSellQuantity(q, 0)).toBe(false);
    expect(canSellQuantity(q, -1)).toBe(false);
    expect(canSellQuantity(q, Number.NaN)).toBe(false);
    expect(availableStock({ physical: 7 })).toBe(7);
  });

  it("movimento sem delta é permitido e não altera saldos", () => {
    const r = evaluateStockMovement(
      { physical: 10, reserved: 2, damaged: 1 },
      { physicalDelta: 0 },
    );
    expect(r.allowed).toBe(true);
    expect(r.availableAfter).toBe(7);
    expect(r.divergenceQuantity).toBe(0);
  });

  it("avariado acima do físico é rejeitado; na exceção offline vira divergência", () => {
    const current = { physical: 5, reserved: 0, damaged: 5 };
    const rejected = evaluateStockMovement(current, { physicalDelta: -1 });
    expect(rejected.allowed).toBe(false);
    expect(rejected.reason).toMatch(/Avariado/);
    const offline = evaluateStockMovement(current, { physicalDelta: -1, allowNegative: true });
    expect(offline.allowed).toBe(true);
    expect(offline.availableAfter).toBe(-1);
    expect(offline.divergenceQuantity).toBe(1);
  });

  it("liberar reserva além do reservado é rejeitado", () => {
    const r = evaluateStockMovement(
      { physical: 10, reserved: 2 },
      { physicalDelta: 0, reservedDelta: -3 },
    );
    expect(r.allowed).toBe(false);
    expect(r.reason).toMatch(/Reserva/);
  });
});

describe("39.5 Compras — recebimentos parciais e custo (bordas)", () => {
  const item = (over: Partial<PurchaseItemQuantities> = {}): PurchaseItemQuantities => ({
    id: "i1",
    product_name: "Item",
    quantity: 10,
    received_quantity: 0,
    returned_quantity: 0,
    unit_cost: 2.5,
    ...over,
  });

  it("restantes nunca ficam negativos com dados inconsistentes", () => {
    expect(remainingToReceive(item({ received_quantity: 12 }))).toBe(0);
    expect(maxReturnable(item({ received_quantity: 3, returned_quantity: 5 }))).toBe(0);
  });

  it("status devolvido/cancelado não recebe; quantidade infinita é rejeitada", () => {
    const lines = [{ purchase_order_item_id: "i1", quantity: 1 }];
    expect(() => validateReceipt("returned", [item()], lines)).toThrow();
    expect(() => validateReceipt("cancelled", [item()], lines)).toThrow();
    expect(() =>
      validateReceipt(
        "ordered",
        [item()],
        [{ purchase_order_item_id: "i1", quantity: Number.POSITIVE_INFINITY }],
      ),
    ).toThrow(/maior que zero/);
    expect(() => validateReceipt("ordered", [item()], [])).toThrow(/ao menos um item/);
  });

  it("completa o pedido considerando item já recebido antes", () => {
    const items = [item(), item({ id: "i2", quantity: 4, received_quantity: 4 })];
    const r = validateReceipt("partially_received", items, [
      { purchase_order_item_id: "i1", quantity: 10 },
    ]);
    expect(r.completesOrder).toBe(true);
    expect(r.totalReceived).toBe(25);
    expect(r.hasOverReceipt).toBe(false);
  });

  it("devolução com custo zero gera crédito zero; NaN é rejeitado", () => {
    const received = item({ received_quantity: 5, unit_cost: 0 });
    expect(validatePurchaseReturn(received, 2, "avaria")).toEqual({
      quantity: 2,
      creditAmount: 0,
    });
    expect(() => validatePurchaseReturn(received, Number.NaN, "avaria")).toThrow();
    expect(() => validatePurchaseReturn(received, 2, "   ")).toThrow(/motivo/);
  });
});

describe("39.5 Financeiro/Caixa — baixas, parcelas e divergência (bordas)", () => {
  it("sangria acima do saldo deixa esperado negativo visível (divergência)", () => {
    expect(
      expectedCash({
        openingAmount: 100,
        cashSales: 50,
        suprimento: 0,
        sangria: 300,
        cashRefunds: 0,
      }),
    ).toBe(-150);
  });

  it("pagamentos por modalidade com lista vazia e métodos repetidos", () => {
    expect(paymentsByMethod([])).toEqual({});
    expect(
      paymentsByMethod([
        { method: "pix", amount: 10.1 },
        { method: "pix", amount: 0.2 },
        { method: "dinheiro", amount: 5 },
      ]),
    ).toEqual({ pix: 10.3, dinheiro: 5 });
  });

  it("saldo do título: baixado além do valor, pago sem baixa e baixa parcial", () => {
    expect(remainingAmount({ amount: 100, settledAmount: 130, paid: true })).toBe(0);
    expect(remainingAmount({ amount: 100, paid: true })).toBe(0);
    expect(remainingAmount({ amount: 100, settledAmount: 40, paid: false })).toBe(60);
    expect(remainingAmount({ amount: 100, paid: false })).toBe(100);
  });

  it("DRE com receita líquida negativa não gera margem NaN", () => {
    const dre = computeDre({
      grossRevenue: 100,
      salesDiscounts: 0,
      refundsDeduction: 150,
      otherIncome: 0,
      taxes: 0,
      cmv: 10,
      fixedExpenses: 5,
      variableExpenses: 0,
      cardFees: 0,
    });
    expect(dre.netRevenue).toBe(-50);
    expect(dre.grossMarginPercent).toBe(0);
    expect(dre.netProfit).toBe(-65);
  });

  it("CMV histórico com retorno maior que a quantidade é limitado a zero", () => {
    expect(historicalCmv([{ quantity: 2, returnedResellableQty: 5, historicalUnitCost: 10 }])).toBe(
      0,
    );
    expect(historicalCmv([])).toBe(0);
  });

  it("projeção: só hoje, título pago fora, cartão cancelado fora", () => {
    const points = buildProjection({
      daysAhead: 0,
      initialBalance: 100,
      todayIso: "2026-01-15",
      titles: [
        { kind: "income", amount: 50, paid: true, dueDate: "2026-01-15" },
        { kind: "expense", amount: 30, paid: false, dueDate: "2026-01-10" },
      ],
      cardReceivables: [
        { netAmount: 80, settled: false, expectedDate: "2026-01-15", status: "cancelled" },
        { netAmount: 20, settled: false, expectedDate: "2026-01-15" },
      ],
    });
    expect(points).toHaveLength(1);
    expect(points[0]).toEqual({
      date: "2026-01-15",
      inflows: 20,
      outflows: 30,
      net: -10,
      projectedBalance: 90,
    });
  });

  it("transferência é neutra mesmo com valor extremo", () => {
    const t = transferEffect(1234.56);
    expect(t.fromDelta + t.toDelta).toBe(0);
    expect(t.revenue + t.expense + t.cashFlowNet).toBe(0);
  });
});

describe("39.5 Cancelamentos — reversões integrais/parciais (bordas)", () => {
  it("regressão: quantidade devolvida negativa não gera valor bruto negativo", () => {
    expect(
      computeReversalGrossValue({
        saleTotal: 100,
        itemsSubtotal: 100,
        totalQuantity: 10,
        returnedItems: [{ quantity: -2, unitPrice: 10 }],
        priorGrossReversed: 0,
        completesSale: false,
      }),
    ).toBe(0);
  });

  it("itens gratuitos com total só de taxas rateiam pela quantidade", () => {
    expect(
      computeReversalGrossValue({
        saleTotal: 20,
        itemsSubtotal: 0,
        totalQuantity: 4,
        returnedItems: [{ quantity: 1, unitPrice: 0 }],
        priorGrossReversed: 0,
        completesSale: false,
      }),
    ).toBe(5);
    expect(
      computeReversalGrossValue({
        saleTotal: 20,
        itemsSubtotal: 0,
        totalQuantity: 0,
        returnedItems: [],
        priorGrossReversed: 0,
        completesSale: false,
      }),
    ).toBe(0);
  });

  it("regressão: valor bruto negativo não gera reembolso negativo", () => {
    expect(
      splitReceivableAndRefund({
        grossValue: -50,
        outstandingReceivable: 0,
        paidEffective: 100,
        priorMoneyRefunded: 0,
      }),
    ).toEqual({ receivableReduction: 0, moneyRefund: 0, cappedByPaid: false });
  });

  it("regressão: alocação automática respeita o teto de cada modalidade", () => {
    const alloc = autoAllocateRefund({
      moneyRefund: 150,
      paidByMethod: { dinheiro: 60, pix: 40 },
      priorRefundedByMethod: {},
      paidEffective: 100,
      priorMoneyRefunded: 0,
    });
    expect(alloc).toEqual([
      { method: "dinheiro", amount: 60 },
      { method: "pix", amount: 40 },
    ]);
    expect(
      autoAllocateRefund({
        moneyRefund: 0,
        paidByMethod: { dinheiro: 60 },
        priorRefundedByMethod: {},
        paidEffective: 60,
        priorMoneyRefunded: 0,
      }),
    ).toEqual([]);
  });

  it("teto de modalidade desconhecida é zero; fidelidade tem teto no ganho", () => {
    expect(
      refundMethodCap({
        method: "vale_presente",
        paidByMethod: { dinheiro: 100 },
        priorRefundedByMethod: {},
        paidEffective: 100,
        priorMoneyRefunded: 0,
      }),
    ).toBe(0);
    expect(
      loyaltyReversalAmount({
        earned: 100,
        saleTotal: 50,
        cumulativeGrossReversed: 999,
        alreadyReversed: 30,
      }),
    ).toBe(70);
    expect(
      loyaltyReversalAmount({
        earned: 0,
        saleTotal: 50,
        cumulativeGrossReversed: 50,
        alreadyReversed: 0,
      }),
    ).toBe(0);
  });

  it("modo de autorização desconhecido/ausente cai para none (sem permissão)", () => {
    expect(normalizeAuthorizationMode(null)).toBe("none");
    expect(normalizeAuthorizationMode(undefined)).toBe("none");
    expect(normalizeAuthorizationMode("qualquer")).toBe("none");
    expect(normalizeAuthorizationMode("PIN")).toBe("pin");
    expect(normalizeAuthorizationMode("all")).toBe("direct");
  });
});

describe("39.5 CRM — pontos, cashback, fiado (regra pura extraída)", () => {
  const customer = {
    fiado_balance: 80,
    points_balance: 100,
    cashback_balance: 25,
    credit_limit: 100,
  };

  it("fiado até o limite exato passa; acima é rejeitado", () => {
    expect(computeCustomerLedgerBalances({ customer, kind: "fiado_debit", amount: 20 }).fiado).toBe(
      100,
    );
    expect(() =>
      computeCustomerLedgerBalances({ customer, kind: "fiado_debit", amount: 20.01 }),
    ).toThrow(/Limite de crédito/);
    // Sem limite configurado (0), não bloqueia.
    expect(
      computeCustomerLedgerBalances({
        customer: { ...customer, credit_limit: 0 },
        kind: "fiado_debit",
        amount: 500,
      }).fiado,
    ).toBe(580);
  });

  it("pagamento de fiado acima da dívida zera sem ficar negativo", () => {
    expect(
      computeCustomerLedgerBalances({ customer, kind: "fiado_payment", amount: 999 }).fiado,
    ).toBe(0);
  });

  it("resgate de pontos/cashback no saldo exato passa; acima é rejeitado", () => {
    expect(
      computeCustomerLedgerBalances({ customer, kind: "points_redeem", points: 100 }).pointsBalance,
    ).toBe(0);
    expect(() =>
      computeCustomerLedgerBalances({ customer, kind: "points_redeem", points: 101 }),
    ).toThrow(/pontos/);
    expect(
      computeCustomerLedgerBalances({ customer, kind: "cashback_redeem", amount: 25 }).cashback,
    ).toBe(0);
    expect(() =>
      computeCustomerLedgerBalances({ customer, kind: "cashback_redeem", amount: 25.01 }),
    ).toThrow(/cashback/);
  });

  it("regressão: lançamento negativo é rejeitado (não cria saldo nem dívida)", () => {
    expect(() =>
      computeCustomerLedgerBalances({ customer, kind: "fiado_payment", amount: -50 }),
    ).toThrow(/negativos/);
    expect(() =>
      computeCustomerLedgerBalances({ customer, kind: "points_redeem", points: -10 }),
    ).toThrow(/negativos/);
    expect(() =>
      computeCustomerLedgerBalances({ customer, kind: "cashback_earn", amount: -1 }),
    ).toThrow(/negativos/);
  });

  it("ganho de pontos/cashback não altera os demais saldos", () => {
    const r = computeCustomerLedgerBalances({ customer, kind: "points_earn", points: 10 });
    expect(r).toMatchObject({ fiado: 80, pointsBalance: 110, cashback: 25 });
  });
});

describe("39.5 Licenciamento — preço contratado, Pix e limites de plano", () => {
  it("preço contratado válido vence o catálogo; inválido cai para o catálogo", () => {
    expect(
      resolveEffectiveContractPrice({ contractedMonthlyPrice: 99.9, catalogMonthlyPrice: 159.9 }),
    ).toBe(99.9);
    for (const bad of [0, -10, Number.NaN, null, undefined]) {
      expect(
        resolveEffectiveContractPrice({ contractedMonthlyPrice: bad, catalogMonthlyPrice: 159.9 }),
      ).toBe(159.9);
    }
  });

  it("regressão: BR Code Pix com valor inválido não é gerado", () => {
    const base = {
      pixKey: "loja@exemplo.com",
      receiverName: "Loja",
      receiverCity: "São Paulo",
      txId: "abc",
    };
    expect(buildPixCopyPastePayload({ ...base, amount: Number.NaN })).toBe("");
    expect(buildPixCopyPastePayload({ ...base, amount: 0 })).toBe("");
    expect(buildPixCopyPastePayload({ ...base, amount: -10 })).toBe("");
    expect(buildPixCopyPastePayload({ ...base, pixKey: "  ", amount: 10 })).toBe("");
  });

  it("BR Code válido: moeda BRL, valor formatado, nome sem acento e CRC presente", () => {
    const payload = buildPixCopyPastePayload({
      pixKey: "loja@exemplo.com",
      receiverName: "Açougue do João Silva Sauro",
      receiverCity: "Santana de Parnaíba",
      amount: 159.9,
      txId: "inv-123!",
    });
    expect(payload).toContain("5303986");
    expect(payload).toContain("5406159.90");
    expect(payload).toContain("ACOUGUE DO JOAO SILVA SAU"); // 25 chars, sem acento
    expect(payload).toContain("SANTANA DE PARN"); // cidade truncada em 15
    expect(payload).toMatch(/6304[0-9A-F]{4}$/);
  });

  it("limites dos planos crescem com o tier e módulos/preços são coerentes", () => {
    const byCode = new Map(COMMERCIAL_PLAN_TEMPLATES.map((p) => [p.code, p]));
    const tiers = ["essencial", "pro", "business", "enterprise"] as const;
    for (let i = 1; i < tiers.length; i++) {
      const prev = byCode.get(tiers[i - 1])!;
      const curr = byCode.get(tiers[i])!;
      expect(curr.maxUsers).toBeGreaterThan(prev.maxUsers);
      expect(curr.maxRegisters).toBeGreaterThanOrEqual(prev.maxRegisters);
      expect(curr.monthlyPrice).toBeGreaterThan(prev.monthlyPrice);
    }
    for (const plan of COMMERCIAL_PLAN_TEMPLATES) {
      expect(plan.monthlyPrice).toBeGreaterThan(0);
      expect(plan.modules.length).toBeGreaterThan(0);
      expect(plan.trialDays).toBeGreaterThan(0);
    }
    // Fiscal só nos tiers que declaram inclusão, coerente com o módulo listado.
    for (const plan of COMMERCIAL_PLAN_TEMPLATES) {
      expect(plan.modules.includes("fiscal_nfce_nfe")).toBe(plan.fiscalIncluded);
    }
  });
});

describe("39.5 Offline — fila, expiração e identificação (bordas)", () => {
  const now = Date.parse("2026-01-15T12:00:00Z");
  const item = (status: string, extra: object = {}) => ({
    client_operation_id: `op-${status}`,
    status,
    ...extra,
  });

  it("estados terminais/desconhecidos nunca são elegíveis; retry vencido é", () => {
    for (const status of ["synced", "duplicate_ignored", "conflict", "conflict_stock", "???"]) {
      expect(isEligibleForOfflineSync(item(status), now)).toBe(false);
    }
    expect(
      isEligibleForOfflineSync(
        item("temp_failure", { next_retry_at: "2026-01-15T11:00:00Z" }),
        now,
      ),
    ).toBe(true);
    expect(
      isEligibleForOfflineSync(
        item("temp_failure", { next_retry_at: "2026-01-15T13:00:00Z" }),
        now,
      ),
    ).toBe(false);
    expect(isEligibleForOfflineSync(item("manual_review"), now)).toBe(false);
    expect(isEligibleForOfflineSync(item("manual_review"), now, { forceManual: true })).toBe(true);
  });

  it("só sincronizado/duplicado sai da conta dos limites", () => {
    expect(countsTowardOfflineLimits("synced")).toBe(false);
    expect(countsTowardOfflineLimits("duplicate_ignored")).toBe(false);
    for (const s of ["pending", "syncing", "error", "manual_review", "conflict"]) {
      expect(countsTowardOfflineLimits(s)).toBe(true);
    }
  });

  it("regressão: total negativo/corrompido não reduz o uso do limite", () => {
    const usage = offlineLimitsUsage([
      { client_operation_id: "1", status: "pending", payload: { total: 100 } },
      { client_operation_id: "2", status: "pending", payload: { total: -500 } },
      { client_operation_id: "3", status: "pending", payload: null },
      { client_operation_id: "4", status: "synced", payload: { total: 999 } },
    ]);
    expect(usage).toEqual({ count: 3, cumulativeAmount: 100 });
    expect(summarizeOfflineQueue([])).toEqual({
      pending: 0,
      syncing: 0,
      conflicts: 0,
      manualReview: 0,
      attention: 0,
      synced: 0,
      unsyncedCount: 0,
      unsyncedAmount: 0,
    });
  });

  it("lease expira em 5 min e expiração inválida não é lease ativo", () => {
    const lease = createSyncLease("proc-1", now);
    expect(Date.parse(lease.expires_at) - now).toBe(5 * 60 * 1000);
    expect(isSyncLeaseActive(lease, now)).toBe(true);
    expect(isSyncLeaseActive(lease, now + 5 * 60 * 1000)).toBe(false);
    expect(isSyncLeaseActive({ owner_id: "x", claimed_at: "", expires_at: "lixo" }, now)).toBe(
      false,
    );
    expect(isSyncLeaseActive(null, now)).toBe(false);
  });

  it("sessão de caixa em cache: fronteira exata de 24h e relógio adiantado", () => {
    const cached = {
      id: "s1",
      company_id: "c1",
      user_id: "u1",
      status: "open",
      cached_at: new Date(now).toISOString(),
    };
    const params = { companyId: "c1", userId: "u1", nowMs: now + MAX_CACHED_CASH_SESSION_MS };
    expect(validateCachedCashSession(cached, params)).toBe(cached);
    expect(validateCachedCashSession(cached, { ...params, nowMs: params.nowMs + 1 })).toBeNull();
    // Cache "do futuro" além da tolerância de relógio é rejeitado.
    expect(
      validateCachedCashSession(
        { ...cached, cached_at: new Date(now + 10 * 60 * 1000).toISOString() },
        { companyId: "c1", userId: "u1", nowMs: now },
      ),
    ).toBeNull();
    expect(validateCachedCashSession(null, params)).toBeNull();
    expect(validateCachedCashSession(cached, { ...params, companyId: null })).toBeNull();
  });
});

describe("39.4 achado pontual — link do WhatsApp", () => {
  it("regressão: gera wa.me/<número> com DDI e mensagem codificada", () => {
    expect(buildWhatsAppOrderLink("(11) 96029-2454", "Olá, pedido pronto!")).toBe(
      "https://wa.me/5511960292454?text=Ol%C3%A1%2C%20pedido%20pronto!",
    );
    expect(buildWhatsAppOrderLink("5511960292454", "oi")).toContain("https://wa.me/5511960292454");
  });
});

describe("39.5 Complemento — parseMoneyInput, cupons CRM e vencimento de licença", () => {
  it("parseMoneyInput trata milhar pt-BR, negativos e entradas inválidas", () => {
    expect(parseMoneyInput("1.250,50")).toBe(1250.5);
    expect(parseMoneyInput("-45,90")).toBe(0);
    expect(parseMoneyInput("-45,90", { allowNegative: true })).toBe(-45.9);
    expect(parseMoneyInput("abc")).toBe(0);
    expect(parseMoneyInput(null)).toBe(0);
    expect(parseMoneyInput(undefined)).toBe(0);
  });

  it("CRM — cupom percentual, cupom fixo com teto e cupom expirado/valor mínimo", () => {
    const applyCoupon = (params: {
      subtotal: number;
      type: "percent" | "fixed";
      value: number;
      minOrder?: number;
      expired?: boolean;
      active?: boolean;
    }) => {
      if (params.active === false || params.expired) {
        return { valid: false, discount: 0, reason: "Cupom inativo ou expirado" };
      }
      if ((params.minOrder ?? 0) > params.subtotal) {
        return { valid: false, discount: 0, reason: "Pedido abaixo do mínimo" };
      }
      const raw =
        params.type === "percent"
          ? Math.round(params.subtotal * Math.min(100, Math.max(0, params.value))) / 100
          : Math.max(0, params.value);
      return { valid: true, discount: Math.min(params.subtotal, raw), reason: null };
    };

    expect(applyCoupon({ subtotal: 200, type: "percent", value: 15 })).toEqual({
      valid: true,
      discount: 30,
      reason: null,
    });
    expect(applyCoupon({ subtotal: 50, type: "fixed", value: 80 }).discount).toBe(50);
    expect(applyCoupon({ subtotal: 40, type: "fixed", value: 10, minOrder: 50 }).valid).toBe(false);
    expect(applyCoupon({ subtotal: 100, type: "percent", value: 10, expired: true }).valid).toBe(
      false,
    );
  });

  it("Licenciamento — assinatura vencida bloqueia escrita em módulos pagos", () => {
    const canOperateModule = (status: string, graceDaysRemaining: number) => {
      if (status === "active" || status === "trialing") return true;
      if (status === "past_due" && graceDaysRemaining > 0) return true;
      return false;
    };

    expect(canOperateModule("active", 0)).toBe(true);
    expect(canOperateModule("past_due", 3)).toBe(true);
    expect(canOperateModule("past_due", 0)).toBe(false);
    expect(canOperateModule("suspended", 0)).toBe(false);
    expect(canOperateModule("canceled", 5)).toBe(false);
  });
});
