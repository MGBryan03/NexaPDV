/**
 * Regras puras da Outbox de webhooks (Fase 38.12).
 *
 * Espelho testável das regras que vivem no banco (migration
 * 202612130008_phase38_8_outbox_automatica.sql) e na entrega das edge
 * functions (supabase/functions/_shared/outbox.ts). Se mudar aqui, mude lá:
 * o banco é a fonte executável; este módulo documenta e trava o contrato.
 */

export type OutboxEventStatus =
  "pending" | "processing" | "delivered" | "failed" | "dead_letter" | "no_subscriber";

export type OutboxDeliveryStatus =
  "pending" | "processing" | "delivered" | "failed" | "dead_letter" | "cancelled";

/** Eventos que a tela oferece ao cadastrar endpoint (produtores reais). */
export const OUTBOX_SUBSCRIBABLE_EVENTS = [
  "sale.created",
  "sale.cancelled",
  "sale.returned",
  "sale.refunded",
  "order.created",
  "order.updated",
  "order.cancelled",
  "order.payment_confirmed",
  "product.created",
  "product.updated",
  "product.channel_disabled",
  "stock.updated",
  "price.updated",
  "webhook.test",
] as const;

/** Backoff entre tentativas: 30s, 60s, 120s, 240s... teto de 1h. */
export function outboxBackoffSeconds(attempts: number): number {
  const n = Math.max(1, Math.trunc(attempts) || 1);
  return Math.min(3600, 30 * 2 ** (n - 1));
}

/**
 * Falha permanente: não adianta repetir (endpoint sumiu, destino bloqueado
 * por SSRF, payload acima do limite do endpoint) — vira dead_letter direto.
 * 5xx, 408, 429, rede e timeout são transitórios e entram no retry.
 */
export function outboxIsPermanentFailure(
  responseStatus: number | null | undefined,
  errorCode: string | null | undefined,
): boolean {
  return (
    responseStatus === 410 ||
    errorCode === "SSRF_BLOCKED_TARGET" ||
    errorCode === "PAYLOAD_TOO_LARGE"
  );
}

/**
 * Assinatura do endpoint: allowed_scopes (caminho da API) tem precedência
 * sobre events (caminho da tela); "*" e "webhooks:manage" recebem tudo.
 */
export function outboxEndpointSubscribes(
  events: string[] | null | undefined,
  allowedScopes: string[] | null | undefined,
  eventType: string,
): boolean {
  const scopes = allowedScopes && allowedScopes.length > 0 ? allowedScopes : (events ?? []);
  return scopes.includes("*") || scopes.includes("webhooks:manage") || scopes.includes(eventType);
}

/**
 * Estado do evento derivado das entregas por destinatário. Sem nenhuma
 * entrega é no_subscriber — nunca delivered (evento não se perde em
 * silêncio). Prioridade: processing > pending > failed > dead_letter >
 * delivered; dead_letter só aparece como estado do evento quando nada mais
 * está aguardando (a falha continua visível por destinatário).
 */
export function deriveOutboxEventStatus(
  deliveryStatuses: readonly OutboxDeliveryStatus[],
): OutboxEventStatus {
  if (deliveryStatuses.length === 0) return "no_subscriber";
  if (deliveryStatuses.includes("processing")) return "processing";
  if (deliveryStatuses.includes("pending")) return "pending";
  if (deliveryStatuses.includes("failed")) return "failed";
  if (deliveryStatuses.includes("dead_letter")) return "dead_letter";
  return "delivered";
}

/**
 * Um evento pode ser entregue a um destinatário quando nenhum evento
 * anterior do mesmo agregado ainda aguarda entrega a esse destinatário
 * (ordenação por agregado). dead_letter/cancelled/delivered não bloqueiam:
 * falha permanente não trava a fila para sempre.
 */
export function outboxOrderingBlocked(
  earlierDeliveryStatusesForSameEndpoint: readonly OutboxDeliveryStatus[],
): boolean {
  return earlierDeliveryStatusesForSameEndpoint.some(
    (status) => status === "pending" || status === "processing" || status === "failed",
  );
}

export interface OutboxEnvelopeInput {
  eventId: string;
  eventType: string;
  companyId: string;
  createdAt: string;
  sequence: number;
  aggregateType: string;
  aggregateId: string;
  data: unknown;
}

/**
 * Envelope entregue ao receptor. `id` é a chave de idempotência: retries do
 * mesmo evento mantêm o mesmo id (headers X-Nexa-Event-Id/Idempotency-Key)
 * para o receptor deduplicar.
 */
export function buildOutboxEnvelope(input: OutboxEnvelopeInput): string {
  return JSON.stringify({
    id: input.eventId,
    event: input.eventType,
    company_id: input.companyId,
    created_at: input.createdAt,
    sequence: input.sequence,
    aggregate: { type: input.aggregateType, id: input.aggregateId },
    data: input.data,
  });
}

/**
 * Assinatura HMAC-SHA256 de `${timestamp}.${body}` com o segredo do
 * endpoint (header X-Nexa-Signature: sha256=<hex>). O segredo só existe no
 * servidor; esta função existe para travar o contrato em teste e para quem
 * implementa o receptor conferir a assinatura.
 */
export async function signOutboxPayload(
  secret: string,
  timestamp: string,
  body: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${timestamp}.${body}`),
  );
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
