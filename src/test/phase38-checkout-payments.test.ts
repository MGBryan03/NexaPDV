import { describe, expect, it } from "vitest";
import {
  cardFee,
  evaluatePayments,
  installmentSchedule,
  normalizePaymentStatus,
  receivableForRemaining,
} from "@/lib/payment-rules";
import {
  clearCheckoutOperation,
  ensureCheckoutOperation,
  markCheckoutAttempted,
  resolveIdempotentReplay,
  restoreCheckoutOperation,
  saleFingerprint,
  type OperationStorage,
} from "@/lib/checkout-operation";

function memoryStorage(): OperationStorage & { dump: () => Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
    removeItem: (key) => void map.delete(key),
    dump: () => Object.fromEntries(map),
  };
}

describe("38.13 — troco líquido e Σ modalidades = total devido", () => {
  it("dinheiro entregue acima do total: aplicado é líquido e a gaveta fica com o líquido", () => {
    const result = evaluatePayments({
      total: 20,
      payments: [{ method: "dinheiro", amount: 50 }],
    });
    expect(result.valid).toBe(true);
    expect(result.change).toBe(30);
    expect(result.totalApplied).toBe(20);
    expect(result.cashNet).toBe(20);
    expect(result.appliedPayments[0]).toMatchObject({
      amount: 20,
      amountReceived: 50,
      changeAmount: 30,
    });
    expect(result.remaining).toBe(0);
  });

  it("pagamento dividido com troco: Σ aplicadas = total, troco só sai do dinheiro", () => {
    const result = evaluatePayments({
      total: 100,
      payments: [
        { method: "pix", amount: 60 },
        { method: "dinheiro", amount: 50 },
      ],
    });
    expect(result.valid).toBe(true);
    expect(result.change).toBe(10);
    expect(result.totalApplied).toBe(100);
    expect(result.cashNet).toBe(40);
    expect(result.appliedPayments[0]?.amount).toBe(60);
    expect(result.appliedPayments[1]?.amount).toBe(40);
  });

  it("excedente sem dinheiro é rejeitado (Pix/cartão não geram troco)", () => {
    const result = evaluatePayments({
      total: 10,
      payments: [{ method: "pix", amount: 15 }],
    });
    expect(result.valid).toBe(false);
    expect(result.errors.join(" ")).toMatch(/sem dinheiro suficiente para troco/);
  });

  it("parcial sem autorização é rejeitado; com autorização gera saldo a receber", () => {
    const rejected = evaluatePayments({
      total: 100,
      payments: [{ method: "pix", amount: 40 }],
    });
    expect(rejected.valid).toBe(false);

    const partial = evaluatePayments({
      total: 100,
      payments: [{ method: "pix", amount: 40 }],
      allowPartial: true,
    });
    expect(partial.valid).toBe(true);
    expect(partial.totalApplied).toBe(40);
    expect(partial.remaining).toBe(60);
    expect(
      receivableForRemaining({ remaining: partial.remaining, saleDate: new Date(2026, 11, 13) }),
    ).toEqual({ amount: 60, dueDate: "2027-01-12" });
    expect(receivableForRemaining({ remaining: 0 })).toBeNull();
  });

  it("fiado e cobrança gerada entram no Σ aplicado, mas viram saldo a receber", () => {
    const fiado = evaluatePayments({
      total: 80,
      payments: [{ method: "fiado", amount: 80 }],
    });
    expect(fiado.valid).toBe(true);
    expect(fiado.totalApplied).toBe(80);
    expect(fiado.totalReceived).toBe(0);
    expect(fiado.remaining).toBe(80);

    const charge = evaluatePayments({
      total: 10,
      payments: [{ method: "pix", amount: 10, status: "charge_generated" }],
    });
    expect(charge.valid).toBe(true);
    expect(charge.remaining).toBe(10);
    expect(charge.appliedPayments[0]?.status).toBe("charge_generated");
  });

  it("parcelamento fora do crédito e acima de 12x é rejeitado", () => {
    expect(
      evaluatePayments({
        total: 100,
        payments: [{ method: "debito", amount: 100, installments: 3 }],
      }).valid,
    ).toBe(false);
    expect(
      evaluatePayments({
        total: 100,
        payments: [{ method: "credito", amount: 100, installments: 13 }],
      }).valid,
    ).toBe(false);
  });
});

describe("38.13 — estados honestos de pagamento", () => {
  it("confirmado por provedor exige evidência; sem ela rebaixa para manual", () => {
    expect(normalizePaymentStatus({ status: "provider_confirmed" })).toBe("manual_registered");
    expect(
      normalizePaymentStatus({ status: "provider_confirmed", verifiedByProvider: false }),
    ).toBe("manual_registered");
    expect(normalizePaymentStatus({ status: "provider_confirmed", verifiedByProvider: true })).toBe(
      "provider_confirmed",
    );
    expect(normalizePaymentStatus({ status: "charge_generated" })).toBe("charge_generated");
    expect(normalizePaymentStatus({})).toBe("manual_registered");
  });

  it("Pix estático registrado pelo operador nunca nasce confirmado", () => {
    const result = evaluatePayments({
      total: 25,
      payments: [{ method: "pix", amount: 25, status: "provider_confirmed" }],
    });
    expect(result.appliedPayments[0]?.status).toBe("manual_registered");
    expect(result.appliedPayments[0]?.verifiedByProvider).toBe(false);
  });
});

describe("38.13 — taxa de cartão e recebíveis por parcela", () => {
  const config = { feePercent: 3.49, extraInstallmentPercent: 1.5, settlementDays: 30 };

  it("taxa efetiva soma o adicional por parcela além da primeira", () => {
    expect(cardFee({ amount: 400, installments: 1, config })).toEqual({
      feePercent: 3.49,
      feeAmount: 13.96,
      netAmount: 386.04,
    });
    expect(cardFee({ amount: 400, installments: 4, config })).toEqual({
      feePercent: 7.99,
      feeAmount: 31.96,
      netAmount: 368.04,
    });
  });

  it("4x gera 4 recebíveis com vencimentos e líquido por parcela", () => {
    const schedule = installmentSchedule({
      amount: 400,
      installments: 4,
      config,
      saleDate: new Date(2026, 11, 13),
    });
    expect(schedule).toHaveLength(4);
    expect(schedule.map((i) => i.grossAmount)).toEqual([100, 100, 100, 100]);
    expect(schedule.map((i) => i.netAmount)).toEqual([92.01, 92.01, 92.01, 92.01]);
    expect(schedule.map((i) => i.expectedDate)).toEqual([
      "2027-01-12",
      "2027-02-11",
      "2027-03-13",
      "2027-04-12",
    ]);
  });

  it("resíduo de centavos vai para a última parcela e o bruto fecha", () => {
    const schedule = installmentSchedule({
      amount: 100,
      installments: 3,
      config: { feePercent: 0, settlementDays: 30 },
      saleDate: new Date(2026, 11, 13),
    });
    expect(schedule.map((i) => i.grossAmount)).toEqual([33.33, 33.33, 33.34]);
    expect(schedule.reduce((acc, i) => acc + i.grossAmount, 0)).toBeCloseTo(100, 2);
  });
});

describe("38.6 — identificador único da operação online/offline", () => {
  const fingerprint = saleFingerprint({
    items: [{ id: "p1", qty: 2 }],
    discount: 0,
    customerName: "Cliente",
  });

  it("cria uma vez, persiste e reutiliza em retry e reinicialização", () => {
    const storage = memoryStorage();
    let counter = 0;
    const createId = () => `op-${++counter}`;

    const first = ensureCheckoutOperation({ fingerprint, storage, createId });
    expect(first.operationId).toBe("op-1");
    expect(Object.keys(storage.dump())).toHaveLength(1);

    // Retry online e fila offline usam a mesma operação.
    markCheckoutAttempted({ operationId: first.operationId, fingerprint, storage });
    const retry = ensureCheckoutOperation({ fingerprint, storage, createId });
    expect(retry.operationId).toBe("op-1");

    // Reinicialização do terminal: o ID persistido é recuperado.
    const afterRestart = ensureCheckoutOperation({ fingerprint, storage, createId });
    expect(afterRestart.operationId).toBe("op-1");
    expect(counter).toBe(1);
  });

  it("carrinho alterado depois da tentativa é outra operação", () => {
    const storage = memoryStorage();
    let counter = 0;
    const createId = () => `op-${++counter}`;
    const first = ensureCheckoutOperation({ fingerprint, storage, createId });
    markCheckoutAttempted({ operationId: first.operationId, fingerprint, storage });

    const changed = saleFingerprint({ items: [{ id: "p1", qty: 3 }] });
    const next = ensureCheckoutOperation({ fingerprint: changed, storage, createId });
    expect(next.operationId).toBe("op-2");
  });

  it("venda suspensa/recuperada mantém o mesmo identificador", () => {
    const storage = memoryStorage();
    const first = ensureCheckoutOperation({
      fingerprint,
      storage,
      createId: () => "op-suspensa",
    });
    markCheckoutAttempted({ operationId: first.operationId, fingerprint, storage });
    clearCheckoutOperation({ operationId: first.operationId, storage });

    const restored = restoreCheckoutOperation({
      operationId: first.operationId,
      attemptedFingerprint: fingerprint,
      storage,
    });
    expect(restored.operationId).toBe("op-suspensa");
    expect(
      ensureCheckoutOperation({ fingerprint, storage, createId: () => "op-nova" }).operationId,
    ).toBe("op-suspensa");
  });

  it("descartar só limpa o ID ativo informado", () => {
    const storage = memoryStorage();
    ensureCheckoutOperation({ fingerprint, storage, createId: () => "op-atual" });
    clearCheckoutOperation({ operationId: "op-antiga", storage });
    expect(
      ensureCheckoutOperation({ fingerprint, storage, createId: () => "op-nova" }).operationId,
    ).toBe("op-atual");
    clearCheckoutOperation({ operationId: "op-atual", storage });
    expect(
      ensureCheckoutOperation({ fingerprint, storage, createId: () => "op-nova" }).operationId,
    ).toBe("op-nova");
  });

  it("impressão distingue variação e quantidade", () => {
    const a = saleFingerprint({ items: [{ id: "p1", variantId: "v1", qty: 1 }] });
    const b = saleFingerprint({ items: [{ id: "p1", variantId: "v2", qty: 1 }] });
    const c = saleFingerprint({ items: [{ id: "p1", variantId: "v1", qty: 1 }] });
    expect(a).not.toBe(b);
    expect(a).toBe(c);
  });
});

describe("38.6 — replay idempotente", () => {
  it("mesma operação devolve a venda anterior, sem criar outra", () => {
    const existing = {
      id: "sale-1",
      number: 42,
      clientOperationId: "op-1",
      idempotencyKey: "op-1",
    };
    expect(resolveIdempotentReplay(existing, "op-1")).toEqual({
      replay: true,
      saleId: "sale-1",
      number: 42,
    });
    expect(resolveIdempotentReplay(existing, "op-2")).toEqual({ replay: false });
    expect(resolveIdempotentReplay(null, "op-1")).toEqual({ replay: false });
  });
});
