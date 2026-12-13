import { describe, expect, it } from "vitest";
import {
  allowedOmnichannelTransitions,
  canonicalJson,
  channelPrice,
  evaluateDeclaredPrice,
  evaluateIdempotency,
  evaluateOmnichannelTransition,
  evaluatePartialCancel,
  evaluatePaymentEvidence,
  evaluateSegmentOrderTransition,
  type OmnichannelDimensions,
} from "@/lib/omnichannel-rules";

const awaiting: OmnichannelDimensions = {
  order_status: "awaiting_payment",
  payment_status: "pending",
  stock_status: "reserved",
  delivery_status: "pending",
};

const paidDeductedReady: OmnichannelDimensions = {
  order_status: "ready",
  payment_status: "paid",
  stock_status: "deducted",
  delivery_status: "ready",
};

describe("38.11 — máquina de estados das 4 dimensões", () => {
  it("rejeita salto awaiting_payment -> completed (entregue sem pagar/baixar)", () => {
    const result = evaluateOmnichannelTransition(awaiting, "completed");
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("em transporte");
  });

  it("confirmar é permitido aguardando pagamento e não exige pago", () => {
    expect(evaluateOmnichannelTransition(awaiting, "confirmed").allowed).toBe(true);
  });

  it("despacho exige pagamento confirmado e estoque baixado", () => {
    const unpaidReady: OmnichannelDimensions = {
      order_status: "ready",
      payment_status: "pending",
      stock_status: "committed",
      delivery_status: "ready",
    };
    const result = evaluateOmnichannelTransition(unpaidReady, "out_for_delivery");
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("pagamento confirmado");
    expect(evaluateOmnichannelTransition(paidDeductedReady, "out_for_delivery").allowed).toBe(true);
  });

  it("cancelar após despacho/conclusão é proibido (vira devolução)", () => {
    const dispatched: OmnichannelDimensions = {
      ...paidDeductedReady,
      order_status: "out_for_delivery",
      delivery_status: "dispatched",
    };
    expect(evaluateOmnichannelTransition(dispatched, "cancelled").allowed).toBe(false);
    expect(
      evaluateOmnichannelTransition({ ...dispatched, order_status: "completed" }, "cancelled")
        .allowed,
    ).toBe(false);
  });

  it("estorno exige pagamento confirmado; sem pago é cancelamento", () => {
    expect(evaluateOmnichannelTransition(awaiting, "refunded", { paidAmount: 0 }).allowed).toBe(
      false,
    );
    expect(evaluateOmnichannelTransition(awaiting, "cancelled").allowed).toBe(true);
    expect(
      evaluateOmnichannelTransition(
        {
          ...awaiting,
          order_status: "confirmed",
          payment_status: "paid",
          stock_status: "deducted",
        },
        "refunded",
        { paidAmount: 100 },
      ).allowed,
    ).toBe(true);
  });

  it("transições oferecidas à UI seguem a máquina", () => {
    expect(allowedOmnichannelTransitions(awaiting)).toEqual(["confirmed", "cancelled"]);
    expect(allowedOmnichannelTransitions(paidDeductedReady, 100)).toEqual([
      "out_for_delivery",
      "cancelled",
    ]);
  });

  it("segment_orders é comanda fora do motor comercial, com máquina mínima", () => {
    expect(evaluateSegmentOrderTransition("pending", "preparing").allowed).toBe(true);
    expect(evaluateSegmentOrderTransition("pending", "completed").allowed).toBe(false);
    expect(evaluateSegmentOrderTransition("completed", "preparing").allowed).toBe(false);
  });
});

describe("38.10 — idempotência de pedidos externos", () => {
  it("hash canônico ignora ordem de campos e espaçamento", () => {
    const a = canonicalJson({ external_order_id: "WEB-1", items: [{ sku: "A", quantity: 2 }] });
    const b = canonicalJson({ items: [{ quantity: 2, sku: "A" }], external_order_id: "WEB-1" });
    expect(a).toBe(b);
    expect(canonicalJson({ a: 1 })).not.toBe(canonicalJson({ a: 2 }));
  });

  it("pedido registrado e e-commerce sem resposta: reenvio é replay", () => {
    expect(evaluateIdempotency({ existingHash: "h1", requestHash: "h1" })).toBe("replay");
  });

  it("mesma chave com dados diferentes é conflito", () => {
    expect(evaluateIdempotency({ existingHash: "h1", requestHash: "h2" })).toBe("conflict");
  });

  it("chave ausente ou expirada processa (external_order_id ainda protege)", () => {
    expect(evaluateIdempotency({ existingHash: null, requestHash: "h1" })).toBe("process");
    expect(
      evaluateIdempotency({
        existingHash: "h1",
        requestHash: "h2",
        expiresAt: "2026-01-01T00:00:00Z",
        now: new Date("2026-12-13T00:00:00Z"),
      }),
    ).toBe("process");
  });
});

describe("38.9 — preço do canal definido no ERP", () => {
  it("channel_price do mapping tem prioridade sobre online_price e presencial", () => {
    expect(channelPrice({ channelPrice: 9, onlinePrice: 10, posPrice: 12 })).toBe(9);
    expect(channelPrice({ channelPrice: null, onlinePrice: 10, posPrice: 12 })).toBe(10);
    expect(channelPrice({ channelPrice: null, onlinePrice: null, posPrice: 12 })).toBe(12);
  });

  it("unit_price do chamador divergente é rejeitado, não aceito em silêncio", () => {
    expect(evaluateDeclaredPrice(0.01, 10).allowed).toBe(false);
    expect(evaluateDeclaredPrice(10, 10).allowed).toBe(true);
    expect(evaluateDeclaredPrice(undefined, 10).allowed).toBe(true);
  });
});

describe("38.11 — pagamento online honesto", () => {
  it("paid declaratório sem evidência nunca nasce confirmado", () => {
    const result = evaluatePaymentEvidence({
      declaredPaymentStatus: "paid",
      evidence: null,
      orderTotal: 100,
    });
    expect(result.allowed).toBe(false);
    expect(result.paid).toBe(false);
  });

  it("pendente sem evidência nasce pendente (reserva)", () => {
    expect(
      evaluatePaymentEvidence({
        declaredPaymentStatus: "pending",
        evidence: null,
        orderTotal: 100,
      }),
    ).toEqual({ allowed: true, paid: false });
  });

  it("evidência completa com valor conferido confirma", () => {
    expect(
      evaluatePaymentEvidence({
        declaredPaymentStatus: "paid",
        evidence: { provider: "psp", reference: "tx-1", amount: 100, method: "pix" },
        orderTotal: 100,
      }),
    ).toEqual({ allowed: true, paid: true });
  });

  it("evidência com valor divergente do total do ERP é rejeitada", () => {
    const result = evaluatePaymentEvidence({
      declaredPaymentStatus: "paid",
      evidence: { provider: "psp", reference: "tx-1", amount: 90 },
      orderTotal: 100,
    });
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("diverge do total");
  });

  it("manual só pelo operador do ERP, nunca pela integração", () => {
    expect(
      evaluatePaymentEvidence({
        evidence: { source: "manual", amount: 100 },
        orderTotal: 100,
        manualByOperator: false,
      }).allowed,
    ).toBe(false);
    expect(
      evaluatePaymentEvidence({
        evidence: { source: "manual", amount: 100 },
        orderTotal: 100,
        manualByOperator: true,
      }).paid,
    ).toBe(true);
  });
});

describe("38.11 — cancelamento parcial", () => {
  const items = [{ quantity: 10, cancelledQuantity: 0, totalPrice: 100 }];

  it("cancelar 2 de 10 recalcula total e estorno proporcional", () => {
    const result = evaluatePartialCancel({
      items,
      cancelQuantities: [2],
      discountAmount: 0,
      shippingAmount: 0,
      oldTotal: 100,
    });
    expect(result).toMatchObject({
      allowed: true,
      newSubtotal: 80,
      newTotal: 80,
      refundAmount: 20,
      allCancelled: false,
    });
  });

  it("cancelar tudo devolve também o frete", () => {
    const result = evaluatePartialCancel({
      items,
      cancelQuantities: [10],
      discountAmount: 0,
      shippingAmount: 12,
      oldTotal: 112,
    });
    expect(result).toMatchObject({ newTotal: 0, refundAmount: 112, allCancelled: true });
  });

  it("item inválido é erro explícito, nunca ignorado", () => {
    const result = evaluatePartialCancel({
      items,
      cancelQuantities: [99],
      discountAmount: 0,
      shippingAmount: 0,
      oldTotal: 100,
    });
    expect(result.allowed).toBe(false);
    expect(result.reason).toContain("supera o restante");
  });

  it("segundo parcial considera o já cancelado", () => {
    const result = evaluatePartialCancel({
      items: [{ quantity: 10, cancelledQuantity: 2, totalPrice: 100 }],
      cancelQuantities: [3],
      discountAmount: 0,
      shippingAmount: 0,
      oldTotal: 80,
    });
    expect(result).toMatchObject({ newTotal: 50, refundAmount: 30, allCancelled: false });
  });
});
