/**
 * Outbox de webhooks (Fase 38.12) — código compartilhado das edge functions.
 *
 * O claim (SKIP LOCKED + lease), o resultado por destinatário, o backoff e o
 * dead_letter vivem no banco (migration 202612130008: claim_outbox_deliveries
 * / complete_outbox_delivery). Aqui fica só a entrega HTTP autenticada e
 * assinada de entregas já reivindicadas, usada pelo processador automático
 * (nexapdv-outbox-processor) e pelo dispatch manual da API
 * (POST /v1/outbox/dispatch) — um único caminho de entrega, sem divergência.
 * Regras puras espelhadas em src/lib/outbox-rules.ts (a edge não importa src/).
 */
import { hmacSha256Hex } from "./security.ts";

export const OUTBOX_FETCH_TIMEOUT_MS = 8_000;

export interface ClaimedDelivery {
  delivery_id: string;
  outbox_event_id: string;
  company_id: string;
  endpoint_id: string;
  event_type: string;
  aggregate_type: string;
  aggregate_id: string;
  event_sequence: number;
  payload: unknown;
  event_created_at: string;
  attempt_number: number;
  endpoint_url: string;
  endpoint_secret: string;
  endpoint_timeout_ms: number;
  endpoint_max_payload_bytes: number;
  endpoint_allowed_scopes: string[] | null;
  endpoint_events: string[] | null;
}

export interface OutboxRpcClient {
  rpc(
    name: string,
    params: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export interface OutboxDeliverySummary {
  claimed: number;
  delivered: number;
  failed: number;
  dead_letter: number;
  claim_lost: number;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    clean === "::1" ||
    clean === "::" ||
    clean.startsWith("fe80:") ||
    clean.startsWith("fc") ||
    clean.startsWith("fd") ||
    clean.startsWith("::ffff:")
  ) {
    if (clean.startsWith("::ffff:")) {
      const m = clean.replace("::ffff:", "");
      if (m.includes(".")) return isPrivateOrReservedIp(m);
    }
    return true;
  }
  if (clean.includes(":")) return false;
  const p = clean.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19))
  );
}

async function checkHostDnsSafety(host: string): Promise<boolean> {
  const queryType = async (
    type: "A" | "AAAA",
  ): Promise<{ ok: boolean; ips: string[]; nxdomain: boolean }> => {
    try {
      const u = new URL("https://cloudflare-dns.com");
      u.pathname = "/dns-query";
      u.searchParams.set("name", host);
      u.searchParams.set("type", type);
      const res = await fetch(u.toString(), {
        headers: { Accept: "application/dns-json" },
        signal: AbortSignal.timeout(3_000),
      });
      if (!res.ok) return { ok: false, ips: [], nxdomain: false };
      const data = await res.json();
      if (data?.Status === 3) return { ok: true, ips: [], nxdomain: true };
      const answers = Array.isArray(data?.Answer) ? data.Answer : [];
      const ips = answers
        .filter(
          (a: { type?: number; data?: string }) =>
            (type === "A" ? a.type === 1 : a.type === 28) && typeof a.data === "string",
        )
        .map((a: { data: string }) => a.data.trim());
      return { ok: true, ips, nxdomain: false };
    } catch {
      return { ok: false, ips: [], nxdomain: false };
    }
  };

  const [aRes, aaaaRes] = await Promise.all([queryType("A"), queryType("AAAA")]);
  const allIps = [...aRes.ips, ...aaaaRes.ips];
  if (allIps.length > 0) {
    return allIps.every((ip) => !isPrivateOrReservedIp(ip));
  }
  if (aRes.ok && aRes.nxdomain && aaaaRes.ok && aaaaRes.nxdomain) {
    return false;
  }
  return true;
}

/** Anti-SSRF do destino (mesma política da fase 37.10, agora compartilhada). */
export async function isSafeWebhookUrl(rawUrl: string): Promise<boolean> {
  if (!rawUrl || rawUrl.length > 512) return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") {
      const allowHttp = Deno.env.get("ALLOW_INSECURE_WEBHOOK_HTTP") === "true";
      if (!allowHttp || parsed.protocol !== "http:") return false;
    }
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    )
      return false;
    if (/^[\d.]+$/.test(host) || host.includes(":")) return !isPrivateOrReservedIp(host);
    return await checkHostDnsSafety(host);
  } catch {
    return false;
  }
}

const SENSITIVE_OUTBOX_KEYS = new Set([
  "payer_document",
  "customer_cpf",
  "customer_cnpj",
  "customer_document",
  "customer_email",
  "customer_phone",
  "raw_payload",
  "raw_provider_payload",
  "secret",
  "api_key",
  "token",
]);

export function minimizeOutboxPayload(payload: unknown, allowedScopes: string[]): unknown {
  if (
    allowedScopes.includes("*") ||
    allowedScopes.includes("pii:read") ||
    allowedScopes.includes("customers:read")
  )
    return payload;
  if (payload === null || typeof payload !== "object") return payload;
  if (Array.isArray(payload)) return payload.map((i) => minimizeOutboxPayload(i, allowedScopes));
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload as Record<string, unknown>)) {
    if (!SENSITIVE_OUTBOX_KEYS.has(k.toLowerCase())) {
      clean[k] = typeof v === "object" && v !== null ? minimizeOutboxPayload(v, allowedScopes) : v;
    }
  }
  return clean;
}

/**
 * Envelope entregue ao receptor. `id` é a chave de idempotência do evento:
 * retries mantêm o mesmo id (headers X-Nexa-Event-Id / Idempotency-Key) para
 * o receptor deduplicar; `sequence` permite detectar fora de ordem.
 */
export function buildOutboxEnvelope(delivery: ClaimedDelivery, data: unknown): string {
  return JSON.stringify({
    id: delivery.outbox_event_id,
    event: delivery.event_type,
    company_id: delivery.company_id,
    created_at: delivery.event_created_at,
    sequence: delivery.event_sequence,
    aggregate: { type: delivery.aggregate_type, id: delivery.aggregate_id },
    data,
  });
}

async function completeDelivery(
  supabase: OutboxRpcClient,
  workerId: string,
  delivery: ClaimedDelivery,
  result: {
    success: boolean;
    responseStatus: number | null;
    errorCode: string | null;
    snippet: string;
    payload: unknown;
  },
): Promise<string> {
  const { data, error } = await supabase.rpc("complete_outbox_delivery", {
    p_delivery_id: delivery.delivery_id,
    p_worker_id: workerId,
    p_success: result.success,
    p_response_status: result.responseStatus,
    p_error_code: result.errorCode,
    p_response_snippet: result.snippet.slice(0, 500),
    p_payload: result.payload ?? {},
  });
  if (error) return "claim_lost";
  const parsed = data as { ok?: boolean; delivery_status?: string } | null;
  if (!parsed?.ok) return "claim_lost";
  return parsed.delivery_status ?? "failed";
}

/**
 * Entrega um lote já reivindicado, registrando o resultado por destinatário.
 * Sequencial de propósito: preserva a ordem por agregado dentro do lote e
 * evita rajada contra o mesmo receptor.
 */
export async function deliverClaimedDeliveries(
  supabase: OutboxRpcClient,
  workerId: string,
  claimed: ClaimedDelivery[],
): Promise<OutboxDeliverySummary> {
  const summary: OutboxDeliverySummary = {
    claimed: claimed.length,
    delivered: 0,
    failed: 0,
    dead_letter: 0,
    claim_lost: 0,
  };

  for (const delivery of claimed) {
    const scopes = Array.isArray(delivery.endpoint_allowed_scopes)
      ? delivery.endpoint_allowed_scopes
      : [];
    const data = minimizeOutboxPayload(delivery.payload, scopes);
    let status: string;

    if (!(await isSafeWebhookUrl(delivery.endpoint_url))) {
      status = await completeDelivery(supabase, workerId, delivery, {
        success: false,
        responseStatus: 0,
        errorCode: "SSRF_BLOCKED_TARGET",
        snippet: "Destino bloqueado na verificação DNS/SSRF antes do envio.",
        payload: {},
      });
    } else {
      const serialized = buildOutboxEnvelope(delivery, data);
      const maxBytes = Number(delivery.endpoint_max_payload_bytes || 65_536);
      if (new TextEncoder().encode(serialized).length > maxBytes) {
        status = await completeDelivery(supabase, workerId, delivery, {
          success: false,
          responseStatus: 413,
          errorCode: "PAYLOAD_TOO_LARGE",
          snippet: `Payload excedeu limite de ${maxBytes} bytes.`,
          payload: data,
        });
      } else {
        const timestamp = String(Math.floor(Date.now() / 1000));
        const signature = await hmacSha256Hex(
          delivery.endpoint_secret,
          `${timestamp}.${serialized}`,
        );
        const timeoutMs = Math.min(
          10_000,
          Math.max(1_000, Number(delivery.endpoint_timeout_ms) || OUTBOX_FETCH_TIMEOUT_MS),
        );
        try {
          const res = await fetch(delivery.endpoint_url, {
            method: "POST",
            redirect: "error",
            headers: {
              "Content-Type": "application/json",
              "X-Nexa-Event": delivery.event_type,
              "X-Nexa-Event-Id": delivery.outbox_event_id,
              "X-Nexa-Delivery-Id": delivery.delivery_id,
              "Idempotency-Key": delivery.outbox_event_id,
              "X-Nexa-Timestamp": timestamp,
              "X-Nexa-Signature": `sha256=${signature}`,
            },
            body: serialized,
            signal: AbortSignal.timeout(timeoutMs),
          });
          const snippet = await res.text().catch(() => "");
          status = await completeDelivery(supabase, workerId, delivery, {
            success: res.ok,
            responseStatus: res.status,
            errorCode: res.ok ? null : `HTTP_${res.status}`,
            snippet,
            payload: data,
          });
        } catch (err) {
          status = await completeDelivery(supabase, workerId, delivery, {
            success: false,
            responseStatus: 0,
            errorCode: "DELIVERY_FETCH_ERROR",
            snippet: err instanceof Error ? err.message : "Erro de rede/redirect",
            payload: data,
          });
        }
      }
    }

    if (status === "delivered") summary.delivered++;
    else if (status === "dead_letter") summary.dead_letter++;
    else if (status === "claim_lost") summary.claim_lost++;
    else summary.failed++;
  }

  return summary;
}
