/**
 * Regras puras do modo offline consolidado (38.18).
 *
 * O terminal desconectado não conhece o estoque central: ele vende contra
 * uma referência local explícita — catálogo em cache menos o que a própria
 * fila ainda não sincronizada já comprometeu, menos a margem
 * `reserved_stock_buffer` provisionada no token assinado. Sem catálogo em
 * cache não há saldo inventado: a venda offline é bloqueada.
 *
 * A recuperação da fila usa lease com dono e expiração (web/IndexedDB):
 * item `syncing` legado (sem lease) ou com lease expirado volta a ser
 * elegível; lease vigente de outro processo nunca é roubado. A
 * idempotência por `client_operation_id` no servidor protege a duplicidade
 * quando a tentativa anterior na verdade já tinha sido registrada.
 *
 * Offline nunca confirma pagamento nem documento fiscal externo: métodos
 * automáticos são bloqueados no enfileiramento e, numa fila legada, são
 * rebaixados para registro manual pendente de conferência na sincronização.
 */

import { availableStock } from "@/lib/stock-rules";

/** Duração do lease de sincronização de um item da fila. */
export const OFFLINE_SYNC_LEASE_MS = 5 * 60 * 1000;

/** Margem padrão quando o token não traz `reserved_stock_buffer` válido. */
export const DEFAULT_RESERVED_STOCK_BUFFER = 2;

/** Idade máxima da sessão de caixa em cache para uso offline (teto do token). */
export const MAX_CACHED_CASH_SESSION_MS = 24 * 60 * 60 * 1000;

export interface OfflineSyncLease {
  owner_id: string;
  claimed_at: string;
  expires_at: string;
}

export interface OfflineQueueItemLike {
  client_operation_id: string;
  status: string;
  attempts?: number;
  next_retry_at?: string | null;
  sync_lease?: OfflineSyncLease | null;
  payload?: {
    total?: number;
    items?: OfflineStockItemLike[];
  } | null;
}

export interface OfflineStockItemLike {
  product_id: string;
  variant_id?: string | null;
  name?: string;
  quantity?: number;
}

export interface OfflineCatalogProductLike {
  id: string;
  name?: string;
  stock?: number;
  reserved_stock?: number;
  damaged_stock?: number;
  active?: boolean;
}

export interface OfflineCatalogVariantLike {
  id: string;
  product_id: string;
  name?: string;
  stock?: number;
  active?: boolean;
}

function round4(value: number): number {
  return Math.round((Number(value || 0) + Number.EPSILON) * 10000) / 10000;
}

export function sanitizeReservedStockBuffer(value: unknown): number {
  const buffer = Number(value);
  return Number.isFinite(buffer) && buffer >= 0 ? round4(buffer) : DEFAULT_RESERVED_STOCK_BUFFER;
}

/** Cria o lease que marca a posse de um item durante a sincronização. */
export function createSyncLease(ownerId: string, nowMs: number): OfflineSyncLease {
  return {
    owner_id: ownerId,
    claimed_at: new Date(nowMs).toISOString(),
    expires_at: new Date(nowMs + OFFLINE_SYNC_LEASE_MS).toISOString(),
  };
}

export function isSyncLeaseActive(
  lease: OfflineSyncLease | null | undefined,
  nowMs: number,
): boolean {
  if (!lease?.owner_id) return false;
  const expiresMs = Date.parse(lease.expires_at || "");
  return Number.isFinite(expiresMs) && expiresMs > nowMs;
}

/**
 * Item preso em `syncing` pode ser recuperado quando não há lease (legado,
 * gravado antes desta regra), quando o lease expirou (crash/reinício/energia
 * durante a sincronização) ou quando o lease é do próprio processo (a
 * sincronização anterior deste processo já terminou sem liberar). Lease
 * vigente de outro processo não é roubado.
 */
export function canRecoverSyncingItem(
  item: Pick<OfflineQueueItemLike, "status" | "sync_lease">,
  nowMs: number,
  currentOwnerId?: string,
): boolean {
  if (item.status !== "syncing") return false;
  if (!item.sync_lease?.owner_id) return true;
  if (currentOwnerId && item.sync_lease.owner_id === currentOwnerId) return true;
  return !isSyncLeaseActive(item.sync_lease, nowMs);
}

/**
 * Elegibilidade para sincronizar. `manual_review` só volta por ação manual
 * explícita do operador (a idempotência protege a duplicidade); conflito já
 * registrado no servidor nunca é reenviado.
 */
export function isEligibleForOfflineSync(
  item: OfflineQueueItemLike,
  nowMs: number,
  options?: { forceManual?: boolean; currentOwnerId?: string },
): boolean {
  if (item.status === "syncing") {
    return canRecoverSyncingItem(item, nowMs, options?.currentOwnerId);
  }
  if (item.status === "manual_review") return Boolean(options?.forceManual);
  if (!["pending", "temp_failure", "error"].includes(item.status)) return false;
  if (!options?.forceManual && item.next_retry_at) {
    const retryMs = Date.parse(item.next_retry_at);
    if (Number.isFinite(retryMs) && retryMs > nowMs) return false;
  }
  return true;
}

/**
 * Tudo que ainda não foi confirmado como sincronizado conta para os limites
 * offline (quantidade e valor acumulado): pendentes, em sincronização,
 * falhas, revisão manual e conflitos aguardando tratamento autorizado.
 * Só `synced` e `duplicate_ignored` saem da conta. Isso limita novas
 * vendas offline; nunca bloqueia a sincronização/recuperação da fila.
 */
export function countsTowardOfflineLimits(status: string): boolean {
  return status !== "synced" && status !== "duplicate_ignored";
}

export function offlineLimitsUsage(queue: OfflineQueueItemLike[]): {
  count: number;
  cumulativeAmount: number;
} {
  const counted = queue.filter((item) => countsTowardOfflineLimits(item.status));
  return {
    count: counted.length,
    // Total negativo/corrompido não reduz o uso do limite offline.
    cumulativeAmount: round4(
      counted.reduce((acc, item) => acc + Math.max(0, Number(item.payload?.total || 0)), 0),
    ),
  };
}

const OFFLINE_STATUS_LABELS: Record<string, string> = {
  pending: "Aguardando sincronização",
  syncing: "Sincronizando",
  temp_failure: "Falha temporária (tentará novamente)",
  error: "Erro (tentará novamente)",
  manual_review: "Revisão manual necessária",
  conflict: "Conflito de estoque — divergência para tratamento autorizado",
  conflict_stock: "Conflito de estoque — divergência para tratamento autorizado",
  synced: "Sincronizado",
  duplicate_ignored: "Duplicidade evitada",
};

export function offlineStatusLabel(status: string): string {
  return OFFLINE_STATUS_LABELS[status] || status;
}

export interface OfflineQueueSummary {
  pending: number;
  syncing: number;
  conflicts: number;
  manualReview: number;
  /** Conflitos + revisão manual: exigem tratamento autorizado. */
  attention: number;
  synced: number;
  unsyncedCount: number;
  unsyncedAmount: number;
}

export function summarizeOfflineQueue(queue: OfflineQueueItemLike[]): OfflineQueueSummary {
  const usage = offlineLimitsUsage(queue);
  const count = (statuses: string[]) =>
    queue.filter((item) => statuses.includes(item.status)).length;
  const conflicts = count(["conflict", "conflict_stock"]);
  const manualReview = count(["manual_review"]);
  return {
    pending: count(["pending", "temp_failure", "error"]),
    syncing: count(["syncing"]),
    conflicts,
    manualReview,
    attention: conflicts + manualReview,
    synced: count(["synced", "duplicate_ignored"]),
    unsyncedCount: usage.count,
    unsyncedAmount: usage.cumulativeAmount,
  };
}

/**
 * Quantidades já comprometidas pela fila não sincronizada, por produto
 * (todas as variações somadas) e por variação. Conflito já registrado no
 * servidor não compromete o saldo local de novo — a baixa central já
 * aconteceu; os demais estados não sincronizados comprometem.
 */
export function committedOfflineQuantities(
  queue: OfflineQueueItemLike[],
  excludeOperationId?: string,
): { byProduct: Map<string, number>; byVariant: Map<string, number> } {
  const byProduct = new Map<string, number>();
  const byVariant = new Map<string, number>();
  for (const item of queue) {
    if (excludeOperationId && item.client_operation_id === excludeOperationId) continue;
    if (["synced", "duplicate_ignored", "conflict", "conflict_stock"].includes(item.status)) {
      continue;
    }
    for (const line of item.payload?.items || []) {
      const qty = Number(line.quantity || 0);
      if (!line.product_id || !Number.isFinite(qty) || qty <= 0) continue;
      byProduct.set(line.product_id, round4((byProduct.get(line.product_id) || 0) + qty));
      if (line.variant_id) {
        byVariant.set(line.variant_id, round4((byVariant.get(line.variant_id) || 0) + qty));
      }
    }
  }
  return { byProduct, byVariant };
}

/**
 * Limite local de um produto/variação: disponível do catálogo em cache
 * (físico − reservado − avariado; variação pelo saldo da variação quando
 * há dado) menos o comprometido na fila, menos o buffer. Nunca negativo.
 */
export function offlineLocalStockLimit(params: {
  product: OfflineCatalogProductLike;
  variant?: OfflineCatalogVariantLike | null;
  committed: number;
  reservedStockBuffer: unknown;
}): { available: number; committed: number; buffer: number; limit: number } {
  const available = params.variant
    ? round4(Number(params.variant.stock || 0))
    : availableStock({
        physical: Number(params.product.stock || 0),
        reserved: Number(params.product.reserved_stock || 0),
        damaged: Number(params.product.damaged_stock || 0),
      });
  const committed = round4(Math.max(0, Number(params.committed || 0)));
  const buffer = sanitizeReservedStockBuffer(params.reservedStockBuffer);
  return {
    available,
    committed,
    buffer,
    limit: round4(Math.max(0, available - committed - buffer)),
  };
}

export interface OfflineStockViolation {
  productId: string;
  variantId: string | null;
  name: string;
  requested: number;
  localLimit: number;
  buffer: number;
  available: number;
  committed: number;
  reason: string;
}

export interface OfflineStockEvaluation {
  allowed: boolean;
  violations: OfflineStockViolation[];
  /** Primeira violação como mensagem pronta para o operador. */
  message?: string;
}

function formatQty(value: number): string {
  return String(round4(value)).replace(".", ",");
}

/**
 * Política de estoque offline aplicada no enfileiramento: agrega itens
 * repetidos/variações (quantidades fracionárias incluídas), desconta a
 * fila não sincronizada e o buffer por produto/variação, e rejeita acima
 * do limite local. Catálogo ausente ou produto fora do cache bloqueia —
 * saldo nunca é inventado.
 */
export function evaluateOfflineStock(params: {
  items: OfflineStockItemLike[];
  catalogProducts: OfflineCatalogProductLike[] | null | undefined;
  catalogVariants?: OfflineCatalogVariantLike[] | null;
  queue: OfflineQueueItemLike[];
  reservedStockBuffer: unknown;
  excludeOperationId?: string;
}): OfflineStockEvaluation {
  const buffer = sanitizeReservedStockBuffer(params.reservedStockBuffer);
  const products = new Map((params.catalogProducts || []).map((p) => [p.id, p]));
  const variants = new Map((params.catalogVariants || []).map((v) => [v.id, v]));
  const committed = committedOfflineQuantities(params.queue, params.excludeOperationId);

  const requestedByProduct = new Map<string, { qty: number; name: string }>();
  const requestedByVariant = new Map<string, { qty: number; name: string; productId: string }>();
  const violations: OfflineStockViolation[] = [];

  for (const line of params.items || []) {
    const qty = Number(line.quantity);
    const name = line.name || products.get(line.product_id)?.name || line.product_id;
    if (!line.product_id || !Number.isFinite(qty) || qty <= 0) {
      violations.push({
        productId: line.product_id || "",
        variantId: line.variant_id || null,
        name,
        requested: Number.isFinite(qty) ? qty : 0,
        localLimit: 0,
        buffer,
        available: 0,
        committed: 0,
        reason: "quantidade inválida",
      });
      continue;
    }
    const productEntry = requestedByProduct.get(line.product_id) || { qty: 0, name };
    productEntry.qty = round4(productEntry.qty + qty);
    requestedByProduct.set(line.product_id, productEntry);
    if (line.variant_id) {
      const variantEntry = requestedByVariant.get(line.variant_id) || {
        qty: 0,
        name,
        productId: line.product_id,
      };
      variantEntry.qty = round4(variantEntry.qty + qty);
      requestedByVariant.set(line.variant_id, variantEntry);
    }
  }

  const check = (entry: {
    productId: string;
    variantId: string | null;
    name: string;
    requested: number;
  }) => {
    const product = products.get(entry.productId);
    if (!product || product.active === false) {
      violations.push({
        productId: entry.productId,
        variantId: entry.variantId,
        name: entry.name,
        requested: entry.requested,
        localLimit: 0,
        buffer,
        available: 0,
        committed: 0,
        reason: "catálogo offline em cache ausente ou produto fora do cache",
      });
      return;
    }
    const variant = entry.variantId ? variants.get(entry.variantId) : undefined;
    // Variação sem dado no cache: vale o limite do produto (checagem do
    // produto abaixo já cobre o total); com dado, o saldo da variação
    // também limita, além do total do produto.
    if (entry.variantId && !variant) return;
    const committedQty = entry.variantId
      ? committed.byVariant.get(entry.variantId) || 0
      : committed.byProduct.get(entry.productId) || 0;
    const { available, limit } = offlineLocalStockLimit({
      product,
      variant: variant || null,
      committed: committedQty,
      reservedStockBuffer: buffer,
    });
    if (entry.requested > limit + 1e-9) {
      violations.push({
        productId: entry.productId,
        variantId: entry.variantId,
        name: entry.name,
        requested: entry.requested,
        localLimit: limit,
        buffer,
        available,
        committed: committedQty,
        reason: "acima do limite local offline",
      });
    }
  };

  for (const [productId, entry] of requestedByProduct) {
    check({ productId, variantId: null, name: entry.name, requested: entry.qty });
  }
  for (const [variantId, entry] of requestedByVariant) {
    check({
      productId: entry.productId,
      variantId,
      name: entry.name,
      requested: entry.qty,
    });
  }

  if (violations.length === 0) return { allowed: true, violations };
  const first = violations[0];
  const message =
    first.reason === "catálogo offline em cache ausente ou produto fora do cache"
      ? `Venda offline bloqueada: ${first.name} não está no catálogo em cache deste terminal (sem saldo local conhecido). Conecte-se para atualizar o catálogo antes de vender offline.`
      : `Estoque offline insuficiente para ${first.name}: limite local ${formatQty(first.localLimit)} (disponível em cache ${formatQty(first.available)} − comprometido na fila ${formatQty(first.committed)} − margem de segurança ${formatQty(first.buffer)}); solicitado ${formatQty(first.requested)}.`;
  return { allowed: false, violations, message };
}

/** Métodos que dependem de confirmação externa: nunca offline. */
const EXTERNAL_CONFIRMATION_METHODS = new Set([
  "pix_auto",
  "pix_automatico",
  "pix_dynamic",
  "pix_dinamico",
  "gateway_card",
  "gateway_card_online",
  "card_online",
  "cartao_online",
]);

const MANUAL_OFFLINE_METHODS = new Set([
  "dinheiro",
  "pix",
  "debito",
  "credito",
  "vale_presente",
  "credito_cliente",
  "fiado",
  "vale_alimentacao",
  "vale_refeicao",
  "transferencia",
  "multiplo",
]);

export interface OfflinePaymentLike {
  method: string;
  amount: number;
  installments?: number;
  status?: string;
  reference_code?: string;
  brand?: string;
}

export interface OfflinePaymentNormalization {
  allowed: boolean;
  blockedReasons: string[];
  paymentMethod: string;
  payments: OfflinePaymentLike[];
  /** Registro manual do operador, pendente de conferência na sincronização. */
  paymentConfirmation: "manual_pending_review";
  /** Documento fiscal nunca é emitido offline; fica pendente online. */
  fiscalEmission: "pending_online";
}

/**
 * Normaliza pagamento/fiscal para o registro offline honesto.
 *
 * - Enfileiramento (`mode: "enqueue"`): Pix automático, gateway online e
 *   emissão fiscal são bloqueados — o operador registra o recebimento
 *   conferido manualmente (Pix estático/maquininha/dinheiro).
 * - Sincronização de fila legada (`mode: "sync"`): a venda já aconteceu;
 *   em vez de travar para sempre, o método automático é rebaixado para o
 *   equivalente manual e nenhum estado vira confirmação de provedor.
 */
export function normalizeOfflinePayment(params: {
  paymentMethod?: string | null;
  payments?: OfflinePaymentLike[] | null;
  autoConfirmPix?: boolean;
  emitFiscal?: boolean;
  mode: "enqueue" | "sync";
}): OfflinePaymentNormalization {
  const blockedReasons: string[] = [];
  const rawMethod = String(params.paymentMethod || "dinheiro")
    .trim()
    .toLowerCase();
  const rawPayments = Array.isArray(params.payments) ? params.payments : [];

  const downgradeMethod = (method: string): string => {
    if (method.startsWith("pix")) return "pix";
    if (method.includes("card") || method.includes("cartao")) return "credito";
    return "dinheiro";
  };

  const normalizeMethod = (method: string, label: string): string => {
    const normalized = String(method || "")
      .trim()
      .toLowerCase();
    if (EXTERNAL_CONFIRMATION_METHODS.has(normalized)) {
      if (params.mode === "enqueue") {
        blockedReasons.push(
          `${label} depende de confirmação externa e não pode ser registrado offline. Registre apenas o recebimento conferido manualmente.`,
        );
        return normalized;
      }
      return downgradeMethod(normalized);
    }
    if (!MANUAL_OFFLINE_METHODS.has(normalized)) {
      if (params.mode === "enqueue") {
        blockedReasons.push(`Forma de pagamento não permitida offline: ${normalized || "—"}.`);
        return normalized;
      }
      return downgradeMethod(normalized);
    }
    return normalized;
  };

  if (params.autoConfirmPix === true && params.mode === "enqueue") {
    blockedReasons.push(
      "Confirmação automática de Pix exige conexão com o provedor. Registre apenas recebimento conferido manualmente no comprovante bancário.",
    );
  }
  if (params.emitFiscal === true && params.mode === "enqueue") {
    blockedReasons.push(
      "Emissão de NFC-e/NF-e bloqueada sem internet. Emita comprovante não fiscal e transmita o documento fiscal após reconexão.",
    );
  }

  const paymentMethod = normalizeMethod(rawMethod, "Pix automático/gateway");
  const payments = rawPayments.map((payment) => ({
    method: normalizeMethod(String(payment.method || ""), "Pagamento automático"),
    amount: Number(payment.amount || 0),
    installments: Math.max(1, Math.trunc(Number(payment.installments || 1))),
    // Nunca confirmado por provedor nem cobrança gerada externamente:
    // registro manual pendente de conferência.
    status: "manual_registered",
    ...(payment.reference_code ? { reference_code: String(payment.reference_code) } : {}),
    ...(payment.brand ? { brand: String(payment.brand) } : {}),
  }));

  return {
    allowed: blockedReasons.length === 0,
    blockedReasons,
    paymentMethod,
    payments,
    paymentConfirmation: "manual_pending_review",
    fiscalEmission: "pending_online",
  };
}

export interface CachedCashSessionLike {
  id: string;
  company_id?: string | null;
  user_id?: string;
  status?: string;
  opened_at?: string;
  cached_at?: string;
  [key: string]: unknown;
}

/**
 * Sessão de caixa em cache só é reutilizada offline se for do próprio
 * operador, da mesma empresa, estiver aberta no último registro conhecido
 * e o cache for recente. Sessão de outro operador nunca é emprestada e
 * sessão nunca é inventada: sem cache válido, a venda offline bloqueia.
 */
export function validateCachedCashSession<T extends CachedCashSessionLike>(
  cached: T | null | undefined,
  params: { companyId: string | null; userId: string | null; nowMs: number },
): T | null {
  if (!cached?.id || !params.companyId || !params.userId) return null;
  if (cached.company_id !== params.companyId) return null;
  if (cached.user_id !== params.userId) return null;
  if (String(cached.status || "").toLowerCase() !== "open") return null;
  const cachedMs = Date.parse(cached.cached_at || "");
  if (!Number.isFinite(cachedMs)) return null;
  if (params.nowMs - cachedMs > MAX_CACHED_CASH_SESSION_MS) return null;
  if (cachedMs - params.nowMs > 5 * 60 * 1000) return null;
  return cached;
}
