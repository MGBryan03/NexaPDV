import { describe, expect, it } from "vitest";
import {
  OFFLINE_SYNC_LEASE_MS,
  canRecoverSyncingItem,
  committedOfflineQuantities,
  countsTowardOfflineLimits,
  createSyncLease,
  evaluateOfflineStock,
  isEligibleForOfflineSync,
  normalizeOfflinePayment,
  offlineLimitsUsage,
  offlineLocalStockLimit,
  offlineStatusLabel,
  summarizeOfflineQueue,
  validateCachedCashSession,
  type OfflineQueueItemLike,
} from "@/lib/offline-rules";
import { buildThermalReceiptHtml } from "@/services/receipt.service";
import { DEFAULT_RECEIPT_SETTINGS } from "@/repositories/receipt.repository";

const NOW = Date.parse("2026-12-14T10:00:00.000Z");

function queueItem(
  partial: Partial<OfflineQueueItemLike> & { status: string },
): OfflineQueueItemLike {
  return {
    client_operation_id: partial.client_operation_id || `op-${partial.status}`,
    attempts: 0,
    payload: { total: 0, items: [] },
    ...partial,
  };
}

describe("Fase 38.18 — recuperação de item preso em syncing (lease)", () => {
  it("item legado syncing sem lease é recuperado", () => {
    const legacy = queueItem({ status: "syncing", sync_lease: null });
    expect(canRecoverSyncingItem(legacy, NOW, "owner-a")).toBe(true);
    expect(isEligibleForOfflineSync(legacy, NOW, { currentOwnerId: "owner-a" })).toBe(true);
    const semCampo = queueItem({ status: "syncing" });
    expect(canRecoverSyncingItem(semCampo, NOW, "owner-a")).toBe(true);
  });

  it("lease expirado (crash/reinício/energia) é recuperado", () => {
    const lease = createSyncLease("owner-a", NOW - OFFLINE_SYNC_LEASE_MS - 1000);
    const item = queueItem({ status: "syncing", sync_lease: lease });
    expect(canRecoverSyncingItem(item, NOW, "owner-b")).toBe(true);
    expect(isEligibleForOfflineSync(item, NOW, { currentOwnerId: "owner-b" })).toBe(true);
  });

  it("lease vigente de outro processo não é roubado", () => {
    const lease = createSyncLease("owner-a", NOW);
    const item = queueItem({ status: "syncing", sync_lease: lease });
    expect(canRecoverSyncingItem(item, NOW, "owner-b")).toBe(false);
    expect(isEligibleForOfflineSync(item, NOW, { currentOwnerId: "owner-b" })).toBe(false);
    // Nem a sincronização manual força o roubo na web.
    expect(
      isEligibleForOfflineSync(item, NOW, { forceManual: true, currentOwnerId: "owner-b" }),
    ).toBe(false);
  });

  it("lease do próprio processo é recuperável (rodada anterior terminou)", () => {
    const lease = createSyncLease("owner-a", NOW);
    const item = queueItem({ status: "syncing", sync_lease: lease });
    expect(canRecoverSyncingItem(item, NOW, "owner-a")).toBe(true);
  });

  it("pending/temp_failure respeitam backoff; manual_review só manual; conflito nunca reenvia", () => {
    const future = new Date(NOW + 60_000).toISOString();
    expect(
      isEligibleForOfflineSync(queueItem({ status: "temp_failure", next_retry_at: future }), NOW),
    ).toBe(false);
    expect(
      isEligibleForOfflineSync(queueItem({ status: "temp_failure", next_retry_at: future }), NOW, {
        forceManual: true,
      }),
    ).toBe(true);
    expect(isEligibleForOfflineSync(queueItem({ status: "manual_review" }), NOW)).toBe(false);
    expect(
      isEligibleForOfflineSync(queueItem({ status: "manual_review" }), NOW, { forceManual: true }),
    ).toBe(true);
    expect(
      isEligibleForOfflineSync(queueItem({ status: "conflict" }), NOW, { forceManual: true }),
    ).toBe(false);
    expect(isEligibleForOfflineSync(queueItem({ status: "synced" }), NOW)).toBe(false);
  });
});

describe("Fase 38.18 — política de estoque offline (cache − fila − buffer)", () => {
  const catalog = [
    { id: "p1", name: "Arroz", stock: 10, reserved_stock: 2, damaged_stock: 1, active: true },
    { id: "p2", name: "Feijão", stock: 5, reserved_stock: 0, damaged_stock: 0, active: true },
  ];

  it("limite local = disponível (físico−reservado−avariado) − fila − buffer", () => {
    // Disponível 7, buffer 2 => limite 5 sem fila.
    expect(
      offlineLocalStockLimit({ product: catalog[0], committed: 0, reservedStockBuffer: 2 }),
    ).toEqual({ available: 7, committed: 0, buffer: 2, limit: 5 });
    const ok = evaluateOfflineStock({
      items: [{ product_id: "p1", name: "Arroz", quantity: 5 }],
      catalogProducts: catalog,
      queue: [],
      reservedStockBuffer: 2,
    });
    expect(ok.allowed).toBe(true);
    const over = evaluateOfflineStock({
      items: [{ product_id: "p1", name: "Arroz", quantity: 6 }],
      catalogProducts: catalog,
      queue: [],
      reservedStockBuffer: 2,
    });
    expect(over.allowed).toBe(false);
    expect(over.message).toContain("Arroz");
    expect(over.message).toContain("limite local 5");
    expect(over.message).toContain("margem de segurança 2");
  });

  it("duas vendas offline sequenciais não consomem o mesmo saldo", () => {
    const queue = [
      queueItem({
        status: "pending",
        payload: { total: 40, items: [{ product_id: "p1", quantity: 4 }] },
      }),
    ];
    // Limite restante: 7 − 4 (fila) − 2 (buffer) = 1.
    const second = evaluateOfflineStock({
      items: [{ product_id: "p1", name: "Arroz", quantity: 2 }],
      catalogProducts: catalog,
      queue,
      reservedStockBuffer: 2,
    });
    expect(second.allowed).toBe(false);
    expect(second.violations[0].localLimit).toBe(1);
    expect(second.violations[0].committed).toBe(4);
    const fits = evaluateOfflineStock({
      items: [{ product_id: "p1", name: "Arroz", quantity: 1 }],
      catalogProducts: catalog,
      queue,
      reservedStockBuffer: 2,
    });
    expect(fits.allowed).toBe(true);
  });

  it("itens repetidos e quantidades fracionárias são agregados", () => {
    const over = evaluateOfflineStock({
      items: [
        { product_id: "p2", name: "Feijão", quantity: 1.5 },
        { product_id: "p2", name: "Feijão", quantity: 1.6 },
      ],
      catalogProducts: catalog,
      queue: [],
      reservedStockBuffer: 2,
    });
    // Limite: 5 − 0 − 2 = 3; solicitado 3,1.
    expect(over.allowed).toBe(false);
    expect(over.violations[0].requested).toBe(3.1);
    const ok = evaluateOfflineStock({
      items: [
        { product_id: "p2", name: "Feijão", quantity: 1.5 },
        { product_id: "p2", name: "Feijão", quantity: 1.5 },
      ],
      catalogProducts: catalog,
      queue: [],
      reservedStockBuffer: 2,
    });
    expect(ok.allowed).toBe(true);
  });

  it("variação usa o saldo da variação quando há dado, além do total do produto", () => {
    const variants = [{ id: "v1", product_id: "p1", name: "Arroz 5kg", stock: 3, active: true }];
    const over = evaluateOfflineStock({
      items: [{ product_id: "p1", variant_id: "v1", name: "Arroz — 5kg", quantity: 2 }],
      catalogProducts: catalog,
      catalogVariants: variants,
      queue: [],
      reservedStockBuffer: 2,
    });
    // Variação: 3 − 0 − 2 = 1 < 2, mesmo o produto permitindo 5.
    expect(over.allowed).toBe(false);
    expect(over.violations.some((v) => v.variantId === "v1" && v.localLimit === 1)).toBe(true);

    const queue = [
      queueItem({
        status: "syncing",
        payload: { total: 10, items: [{ product_id: "p1", variant_id: "v1", quantity: 1 }] },
      }),
    ];
    const committed = committedOfflineQuantities(queue);
    expect(committed.byVariant.get("v1")).toBe(1);
    expect(committed.byProduct.get("p1")).toBe(1);
  });

  it("catálogo ausente ou produto fora do cache bloqueia sem inventar saldo", () => {
    const absent = evaluateOfflineStock({
      items: [{ product_id: "p1", name: "Arroz", quantity: 1 }],
      catalogProducts: [],
      queue: [],
      reservedStockBuffer: 2,
    });
    expect(absent.allowed).toBe(false);
    expect(absent.message).toContain("catálogo em cache");
    const missing = evaluateOfflineStock({
      items: [{ product_id: "px", name: "Desconhecido", quantity: 1 }],
      catalogProducts: catalog,
      queue: [],
      reservedStockBuffer: 2,
    });
    expect(missing.allowed).toBe(false);
  });

  it("conflito já registrado no servidor não compromete o saldo local de novo", () => {
    const queue = [
      queueItem({
        status: "conflict",
        payload: { total: 40, items: [{ product_id: "p1", quantity: 4 }] },
      }),
      queueItem({
        status: "manual_review",
        payload: { total: 10, items: [{ product_id: "p1", quantity: 1 }] },
      }),
    ];
    const committed = committedOfflineQuantities(queue);
    expect(committed.byProduct.get("p1")).toBe(1);
  });

  it("buffer inválido cai no padrão 2; buffer zero é respeitado", () => {
    expect(
      offlineLocalStockLimit({ product: catalog[1], committed: 0, reservedStockBuffer: undefined })
        .limit,
    ).toBe(3);
    expect(
      offlineLocalStockLimit({ product: catalog[1], committed: 0, reservedStockBuffer: 0 }).limit,
    ).toBe(5);
  });
});

describe("Fase 38.18 — limites e visibilidade da fila", () => {
  it("syncing/manual_review/conflict contam para quantidade e valor", () => {
    const queue = [
      queueItem({ status: "pending", payload: { total: 10, items: [] } }),
      queueItem({ status: "syncing", payload: { total: 20, items: [] } }),
      queueItem({ status: "manual_review", payload: { total: 30, items: [] } }),
      queueItem({ status: "conflict", payload: { total: 40, items: [] } }),
      queueItem({ status: "conflict_stock", payload: { total: 50, items: [] } }),
      queueItem({ status: "temp_failure", payload: { total: 60, items: [] } }),
      queueItem({ status: "synced", payload: { total: 70, items: [] } }),
      queueItem({ status: "duplicate_ignored", payload: { total: 80, items: [] } }),
    ];
    expect(offlineLimitsUsage(queue)).toEqual({ count: 6, cumulativeAmount: 210 });
    expect(countsTowardOfflineLimits("syncing")).toBe(true);
    expect(countsTowardOfflineLimits("manual_review")).toBe(true);
    expect(countsTowardOfflineLimits("conflict")).toBe(true);
    expect(countsTowardOfflineLimits("synced")).toBe(false);
  });

  it("resumo e rótulos: conflict (gravado pelo sync) e manual_review visíveis", () => {
    const summary = summarizeOfflineQueue([
      queueItem({ status: "conflict" }),
      queueItem({ status: "conflict_stock" }),
      queueItem({ status: "manual_review" }),
      queueItem({ status: "pending" }),
      queueItem({ status: "syncing" }),
      queueItem({ status: "synced" }),
    ]);
    expect(summary.conflicts).toBe(2);
    expect(summary.manualReview).toBe(1);
    expect(summary.attention).toBe(3);
    expect(summary.pending).toBe(1);
    expect(summary.syncing).toBe(1);
    expect(offlineStatusLabel("conflict")).toContain("Conflito de estoque");
    expect(offlineStatusLabel("manual_review")).toContain("Revisão manual");
  });
});

describe("Fase 38.18 — offline nunca confirma pagamento/fiscal externo", () => {
  it("enfileiramento bloqueia pix_auto, auto_confirm_pix e emit_fiscal", () => {
    expect(normalizeOfflinePayment({ paymentMethod: "pix_auto", mode: "enqueue" }).allowed).toBe(
      false,
    );
    expect(
      normalizeOfflinePayment({ paymentMethod: "pix", autoConfirmPix: true, mode: "enqueue" })
        .allowed,
    ).toBe(false);
    expect(
      normalizeOfflinePayment({ paymentMethod: "dinheiro", emitFiscal: true, mode: "enqueue" })
        .allowed,
    ).toBe(false);
    expect(
      normalizeOfflinePayment({
        paymentMethod: "multiplo",
        payments: [{ method: "gateway_card_online", amount: 10 }],
        mode: "enqueue",
      }).allowed,
    ).toBe(false);
  });

  it("pagamento manual vira registro pendente de conferência, fiscal pendente online", () => {
    const result = normalizeOfflinePayment({
      paymentMethod: "pix",
      payments: [{ method: "pix", amount: 50, status: "provider_confirmed" }],
      mode: "enqueue",
    });
    expect(result.allowed).toBe(true);
    expect(result.payments[0].status).toBe("manual_registered");
    expect(result.paymentConfirmation).toBe("manual_pending_review");
    expect(result.fiscalEmission).toBe("pending_online");
  });

  it("fila legada automática é rebaixada na sincronização, nunca confirmada", () => {
    const result = normalizeOfflinePayment({
      paymentMethod: "pix_auto",
      payments: [{ method: "pix_auto", amount: 50, status: "provider_confirmed" }],
      autoConfirmPix: true,
      emitFiscal: true,
      mode: "sync",
    });
    expect(result.allowed).toBe(true);
    expect(result.paymentMethod).toBe("pix");
    expect(result.payments[0].method).toBe("pix");
    expect(result.payments[0].status).toBe("manual_registered");
    expect(result.paymentConfirmation).toBe("manual_pending_review");
    expect(result.fiscalEmission).toBe("pending_online");
  });
});

describe("Fase 38.18 — sessão de caixa em cache", () => {
  const base = {
    id: "session-1",
    company_id: "company-1",
    user_id: "user-1",
    status: "open",
    opened_at: new Date(NOW - 3600_000).toISOString(),
    cached_at: new Date(NOW - 600_000).toISOString(),
  };
  const params = { companyId: "company-1", userId: "user-1", nowMs: NOW };

  it("sessão própria, aberta e recente é reutilizada", () => {
    expect(validateCachedCashSession(base, params)?.id).toBe("session-1");
  });

  it("sessão de outro operador/empresa nunca é emprestada", () => {
    expect(validateCachedCashSession({ ...base, user_id: "user-2" }, params)).toBeNull();
    expect(validateCachedCashSession({ ...base, company_id: "company-2" }, params)).toBeNull();
  });

  it("sessão fechada ou cache velho/sem data bloqueia", () => {
    expect(validateCachedCashSession({ ...base, status: "closed" }, params)).toBeNull();
    expect(
      validateCachedCashSession(
        { ...base, cached_at: new Date(NOW - 25 * 3600_000).toISOString() },
        params,
      ),
    ).toBeNull();
    expect(validateCachedCashSession({ ...base, cached_at: undefined }, params)).toBeNull();
    expect(validateCachedCashSession(null, params)).toBeNull();
  });
});

describe("Fase 38.18 — comprovante offline provisório", () => {
  it("identifica a operação, sem número de venda fictício", () => {
    const html = buildThermalReceiptHtml(
      {
        saleId: "offline-op-123",
        receiptNumber: 0,
        offlineOperationId: "op-123",
        items: [{ name: "Arroz", qty: 1, price: 10 }],
        subtotal: 10,
        total: 10,
        method: "pix",
      },
      { company_id: "company-1", ...DEFAULT_RECEIPT_SETTINGS },
    );
    expect(html).toContain("Comprovante provisório offline");
    expect(html).toContain("Operação op-123");
    expect(html).not.toContain("Venda #000001");
    expect(html).toContain("pendente de conferência");
    expect(html).toContain("Documento fiscal pendente");
  });
});
