import { createClient } from "npm:@supabase/supabase-js@2";
import {
  buildCorsHeaders,
  checkRateLimit,
  getClientIp,
  hmacSha256Hex,
  isFiniteNumber,
  isValidUuid,
  logSecurityEvent,
  readBoundedText,
  registerFailedAttempt,
  sanitizeString,
  sha256Hex,
  timingSafeEqualHex,
} from "../_shared/security.ts";

const MAX_API_BODY_BYTES = 262_144; // 256 KB
const MAX_BATCH_ITEMS = 200;
const OUTBOX_FETCH_TIMEOUT_MS = 8_000;
const ALLOWED_METHODS = "GET, POST, OPTIONS";
const ALLOWED_HEADERS =
  "authorization, x-client-info, apikey, content-type, x-api-key, x-idempotency-key, x-payment-provider, x-webhook-signature, x-webhook-timestamp, x-event-id";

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

async function isSafeWebhookUrl(rawUrl: string): Promise<boolean> {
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

function validateWebhookTimestamp(req: Request): { valid: boolean; normalizedTs: string } {
  const ts = (req.headers.get("x-webhook-timestamp") || "").trim();
  if (!ts || !/^\d+$/.test(ts)) return { valid: false, normalizedTs: "" };
  const n = Number(ts);
  if (!Number.isFinite(n)) return { valid: false, normalizedTs: "" };
  const ms = n < 1e12 ? n * 1000 : n;
  return { valid: Math.abs(Date.now() - ms) <= 5 * 60_000, normalizedTs: ts };
}

async function verifyPixStatusIndependently(providerCode: string, txid: string) {
  const norm = providerCode.toUpperCase().replace(/[^A-Z0-9_]/g, "_");
  const tpl = Deno.env.get(`PIX_VERIFY_URL_${norm}`);
  const tok = Deno.env.get(`PIX_VERIFY_TOKEN_${norm}`);
  if (!tpl) return { verified: false, reason: `PIX_VERIFY_URL_${norm}_NOT_CONFIGURED` };
  const target = tpl.replace("{txid}", encodeURIComponent(txid));
  if (!(await isSafeWebhookUrl(target)))
    return { verified: false, reason: "SSRF_BLOCKED_VERIFY_URL" };
  try {
    const res = await fetch(target, {
      method: "GET",
      redirect: "error",
      headers: { Accept: "application/json", ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return { verified: false, reason: `HTTP_${res.status}` };
    const data = await res.json();
    const st = String(data?.status ?? "").toUpperCase();
    const ok = ["CONCLUIDA", "PAID", "SETTLED", "CONFIRMED", "APPROVED"].includes(st);
    return {
      verified: ok,
      status: st,
      reason: ok ? undefined : `PROVIDER_STATUS_${st || "UNKNOWN"}`,
    };
  } catch (err) {
    return {
      verified: false,
      reason: err instanceof Error ? err.message.slice(0, 80) : "VERIFY_FETCH_ERROR",
    };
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

function minimizeOutboxPayload(payload: unknown, allowedScopes: string[]): unknown {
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
 * JSON canônico (chaves ordenadas) para o hash de idempotência (38.10):
 * o mesmo payload com ordem/espaçamento diferente não gera falso conflito.
 * Espelhado em src/lib/omnichannel-rules.ts (a edge não importa src/).
 */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

/**
 * Erros tipados das RPCs (prefixo CODIGO: mensagem) viram HTTP consistente:
 * conflito de idempotência/pedido/pagamento = 409, validação de negócio =
 * 422 com code + mensagem, nunca 422 genérico sem o motivo.
 */
const RPC_ERROR_STATUS: Record<string, number> = {
  IDEMPOTENCY_CONFLICT: 409,
  EXTERNAL_ORDER_CONFLICT: 409,
  PAYMENT_ALREADY_CONFIRMED: 409,
  STALE_REVISION: 409,
  ORDER_NOT_FOUND: 404,
  PRODUCT_NOT_FOUND: 404,
};

function rpcError(error: { message?: string } | null): {
  status: number;
  body: Record<string, unknown>;
} {
  const message = String(error?.message || "Erro ao processar a operação.");
  const match = message.match(/^([A-Z][A-Z0-9_]+):\s*(.*)$/s);
  if (match) {
    const code = match[1];
    return {
      status: RPC_ERROR_STATUS[code] ?? 422,
      body: { error: match[2] || message, code },
    };
  }
  return { status: 422, body: { error: message, code: "BUSINESS_RULE_REJECTED" } };
}

Deno.serve(async (req) => {
  const { headers: corsHeaders, originAllowed } = buildCorsHeaders(
    req,
    ALLOWED_METHODS,
    ALLOWED_HEADERS,
  );

  const json = (data: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { ...corsHeaders, ...extraHeaders, "Content-Type": "application/json" },
    });

  if (req.method === "OPTIONS") {
    if (!originAllowed) return new Response(null, { status: 403, headers: corsHeaders });
    return new Response("ok", { headers: corsHeaders });
  }

  if (!originAllowed) {
    return json({ error: "Origem não autorizada." }, 403);
  }

  const clientIp = getClientIp(req);
  const ipRate = checkRateLimit(`api:ip:${clientIp}`, 180);
  if (!ipRate.allowed) {
    logSecurityEvent("nexapdv-api", "ip_rate_limited", { ip: clientIp });
    return json({ error: "Limite de requisições excedido. Tente novamente em instantes." }, 429, {
      "Retry-After": String(ipRate.retryAfterSec),
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: "Configuração do servidor indisponível." }, 503);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/nexapdv-api/, "");

  const auditReject = async (params: {
    companyId?: string | null;
    apiKeyId?: string | null;
    status: number;
    code: string;
    meta?: Record<string, unknown>;
  }) => {
    try {
      await supabase.from("api_audit_logs").insert({
        company_id: params.companyId && isValidUuid(params.companyId) ? params.companyId : null,
        api_key_id: params.apiKeyId && isValidUuid(params.apiKeyId) ? params.apiKeyId : null,
        endpoint: path.slice(0, 160),
        method: req.method,
        status_code: params.status,
        rejection_code: params.code,
        client_ip: clientIp,
        metadata: params.meta ?? {},
      });
    } catch {
      // Falha de auditoria não interrompe resposta HTTP
    }
  };

  // 1A. Webhook Autenticado de Confirmação PIX
  if (req.method === "POST" && path === "/v1/webhooks/pix-confirm") {
    const failBucket = `webhook:pix:fail:${clientIp}`;
    const providerCode = sanitizeString(req.headers.get("x-payment-provider"), 32)
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "");
    const signatureHeader = sanitizeString(req.headers.get("x-webhook-signature"), 256);

    if (!providerCode || !signatureHeader) {
      const lock = registerFailedAttempt(failBucket);
      await auditReject({ status: lock.locked ? 429 : 401, code: "PIX_WEBHOOK_MISSING_AUTH" });
      return json(
        { error: "Autenticação do provedor ausente." },
        lock.locked ? 429 : 401,
        lock.locked ? { "Retry-After": String(lock.retryAfterSec) } : {},
      );
    }

    const tsCheck = validateWebhookTimestamp(req);
    if (!tsCheck.valid) {
      await auditReject({
        status: 401,
        code: "PIX_WEBHOOK_STALE_OR_MISSING_TIMESTAMP",
        meta: { providerCode },
      });
      return json({ error: "Header x-webhook-timestamp ausente, expirado ou inválido." }, 401);
    }
    const bounded = await readBoundedText(req, MAX_API_BODY_BYTES);
    if (!bounded.ok) return json({ error: bounded.error }, bounded.status);
    const envSecret = Deno.env.get(`PIX_WEBHOOK_SECRET_${providerCode.toUpperCase()}`);
    if (!envSecret)
      return json(
        { error: "Provedor Pix sem credenciais homologadas.", code: "PROVIDER_NOT_CONFIGURED" },
        503,
      );
    const expectedSig = await hmacSha256Hex(envSecret, `${tsCheck.normalizedTs}.${bounded.text}`);
    const receivedSig = signatureHeader.replace(/^sha256=/i, "");
    if (!timingSafeEqualHex(receivedSig, expectedSig)) {
      const lock = registerFailedAttempt(failBucket);
      await auditReject({
        status: lock.locked ? 429 : 401,
        code: "PIX_WEBHOOK_BAD_SIG",
        meta: { providerCode },
      });
      await supabase.from("payment_webhook_events").insert({
        scope: "tenant_payment",
        provider_code: providerCode,
        provider_event_id: `invalid_${crypto.randomUUID()}`,
        event_type: "pix.invalid_signature",
        signature_valid: false,
        processing_status: "rejected",
        rejection_reason: "Assinatura HMAC inválida",
      });
      return json(
        { error: "Assinatura de webhook inválida." },
        lock.locked ? 429 : 401,
        lock.locked ? { "Retry-After": String(lock.retryAfterSec) } : {},
      );
    }

    let body: Record<string, unknown>;
    try {
      body = bounded.text ? (JSON.parse(bounded.text) as Record<string, unknown>) : {};
    } catch {
      return json({ error: "JSON inválido no corpo da requisição." }, 400);
    }

    const dataObj = (
      typeof body.data === "object" && body.data !== null ? body.data : {}
    ) as Record<string, unknown>;
    const payerObj = (
      typeof body.pagador === "object" && body.pagador !== null ? body.pagador : {}
    ) as Record<string, unknown>;
    const txid = sanitizeString(body.txid ?? dataObj.txid, 128);
    const eventId = sanitizeString(body.event_id ?? req.headers.get("x-event-id"), 128);
    const paidAmount = Number(body.amount ?? dataObj.amount ?? NaN);
    const currency = sanitizeString(body.currency || "BRL", 8).toUpperCase();
    const newStatus = sanitizeString(body.status || "paid", 32).toLowerCase();

    if (!txid || !eventId) return json({ error: "txid e event_id são obrigatórios." }, 400);
    if (!isFiniteNumber(paidAmount) || paidAmount <= 0 || paidAmount > 10_000_000) {
      return json({ error: "Valor de pagamento inválido." }, 400);
    }
    if (!["paid", "confirmed", "approved", "refunded", "cancelled"].includes(newStatus)) {
      return json({ error: "Status de pagamento não suportado." }, 400);
    }

    const rpcParams = {
      p_provider_code: providerCode,
      p_provider_event_id: eventId,
      p_txid: txid,
      p_paid_amount: paidAmount,
      p_currency: currency,
      p_new_status: newStatus,
      p_payer_name: sanitizeString(body.payer_name ?? payerObj.nome, 160) || null,
      p_payer_document: sanitizeString(body.payer_document ?? payerObj.cpf, 32) || null,
      p_raw_payload: body,
      p_provider_verified: false,
    };
    let { data: result, error } = await supabase.rpc("process_verified_pix_webhook_tx", rpcParams);
    let verifiedIndependently = false;

    if (
      !error &&
      result &&
      result.ok === false &&
      result.code === "AMBIGUOUS_REQUIRES_VERIFICATION"
    ) {
      const ver = await verifyPixStatusIndependently(providerCode, txid);
      if (!ver.verified) {
        await auditReject({
          status: 409,
          code: "PIX_AMBIGUOUS_UNVERIFIED",
          meta: { providerCode, txid, reason: ver.reason },
        });
        return json(
          {
            ok: false,
            code: "AMBIGUOUS_UNVERIFIED",
            error: "Confirmação ambígua não validada junto ao provedor PIX.",
            reason: ver.reason,
          },
          409,
        );
      }
      verifiedIndependently = true;
      const retry = await supabase.rpc("process_verified_pix_webhook_tx", {
        ...rpcParams,
        p_provider_verified: true,
      });
      result = retry.data;
      error = retry.error;
    }

    if (error) return json({ error: "Não foi possível processar a confirmação PIX." }, 422);
    if (result && result.ok === false) {
      const statusMap: Record<string, number> = {
        CHARGE_NOT_FOUND: 404,
        PROVIDER_DISABLED: 403,
        COMPANY_MISMATCH: 403,
        PROVIDER_MISMATCH: 403,
        CURRENCY_MISMATCH: 422,
        AMOUNT_MISMATCH: 422,
        AMBIGUOUS_REQUIRES_VERIFICATION: 409,
      };
      return json(result, statusMap[result.code] || 422);
    }
    if (verifiedIndependently) {
      await supabase
        .from("payment_webhook_events")
        .update({ verified_independently: true })
        .eq("provider_code", providerCode)
        .eq("provider_event_id", eventId);
    }
    return json({ ...result, verified_independently: verifiedIndependently }, 200);
  }

  // 1B. Webhook Autenticado de Cobranças SaaS
  if (req.method === "POST" && path === "/v1/webhooks/saas-billing") {
    const failBucket = `webhook:saas:fail:${clientIp}`;
    const signatureHeader = sanitizeString(req.headers.get("x-webhook-signature"), 256);
    const saasSecret = Deno.env.get("SAAS_BILLING_WEBHOOK_SECRET");

    if (!saasSecret || !signatureHeader) {
      const lock = registerFailedAttempt(failBucket);
      await auditReject({ status: lock.locked ? 429 : 401, code: "SAAS_WEBHOOK_MISSING_AUTH" });
      return json(
        { error: "Webhook de cobrança SaaS não autenticado." },
        lock.locked ? 429 : 401,
        lock.locked ? { "Retry-After": String(lock.retryAfterSec) } : {},
      );
    }

    const tsCheck = validateWebhookTimestamp(req);
    if (!tsCheck.valid) {
      await auditReject({ status: 401, code: "SAAS_WEBHOOK_STALE_OR_MISSING_TIMESTAMP" });
      return json({ error: "Header x-webhook-timestamp ausente, expirado ou inválido." }, 401);
    }
    const bounded = await readBoundedText(req, MAX_API_BODY_BYTES);
    if (!bounded.ok) return json({ error: bounded.error }, bounded.status);
    const expectedSig = await hmacSha256Hex(saasSecret, `${tsCheck.normalizedTs}.${bounded.text}`);
    const receivedSig = signatureHeader.replace(/^sha256=/i, "");
    if (!timingSafeEqualHex(receivedSig, expectedSig)) {
      const lock = registerFailedAttempt(failBucket);
      await auditReject({ status: lock.locked ? 429 : 401, code: "SAAS_WEBHOOK_BAD_SIG" });
      return json(
        { error: "Assinatura inválida no webhook de cobrança SaaS." },
        lock.locked ? 429 : 401,
        lock.locked ? { "Retry-After": String(lock.retryAfterSec) } : {},
      );
    }

    let body: Record<string, unknown>;
    try {
      body = bounded.text ? (JSON.parse(bounded.text) as Record<string, unknown>) : {};
    } catch {
      return json({ error: "JSON inválido no corpo da requisição." }, 400);
    }

    const eventId = sanitizeString(body.event_id, 128);
    const companyId = sanitizeString(body.company_id, 64);
    const eventType = sanitizeString(body.event_type, 64);
    if (!eventId || !isValidUuid(companyId) || !eventType) {
      return json(
        { error: "event_id, company_id (UUID válido) e event_type são obrigatórios." },
        400,
      );
    }

    if (
      !["subscription.paid", "subscription.past_due", "subscription.canceled"].includes(eventType)
    ) {
      return json({ error: "Tipo de evento de assinatura não suportado." }, 400);
    }

    const { error: dupErr } = await supabase.from("payment_webhook_events").insert({
      scope: "saas_billing",
      company_id: companyId,
      provider_code: sanitizeString(body.provider || "saas_gateway", 48),
      provider_event_id: eventId,
      event_type: eventType,
      signature_valid: true,
      processing_status: "processed",
      raw_payload: body,
      processed_at: new Date().toISOString(),
    });
    if (dupErr) return json({ ok: true, idempotent_replay: true }, 200);

    let nextPeriodEnd = new Date(Date.now() + 30 * 86400_000).toISOString();
    if (typeof body.next_due_date === "string" && !Number.isNaN(Date.parse(body.next_due_date))) {
      nextPeriodEnd = new Date(body.next_due_date).toISOString();
    }

    if (eventType === "subscription.paid") {
      await supabase
        .from("saas_subscriptions")
        .update({
          status: "active",
          current_period_end: nextPeriodEnd,
          updated_at: new Date().toISOString(),
        })
        .eq("company_id", companyId);
    } else if (eventType === "subscription.past_due") {
      await supabase
        .from("saas_subscriptions")
        .update({ status: "past_due", updated_at: new Date().toISOString() })
        .eq("company_id", companyId);
    } else if (eventType === "subscription.canceled") {
      await supabase
        .from("saas_subscriptions")
        .update({ status: "canceled", updated_at: new Date().toISOString() })
        .eq("company_id", companyId);
    }

    return json({ ok: true, scope: "saas_billing", event_type: eventType }, 200);
  }

  // 2. Autenticação via x-api-key + Identificador Imutável + Rate Limit Efetivo
  const authFailBucket = `api:auth:fail:${clientIp}`;
  const rawKey = sanitizeString(req.headers.get("x-api-key"), 160);
  if (!rawKey.startsWith("nxp_") || rawKey.length < 24) {
    const lock = registerFailedAttempt(authFailBucket);
    await auditReject({ status: lock.locked ? 429 : 401, code: "MALFORMED_API_KEY" });
    return json(
      { error: "Cabeçalho x-api-key ausente ou inválido." },
      lock.locked ? 429 : 401,
      lock.locked ? { "Retry-After": String(lock.retryAfterSec) } : {},
    );
  }

  const keyHash = await sha256Hex(rawKey);
  const { data: apiKey } = await supabase
    .from("api_keys")
    .select(
      "id, company_id, integration_id, integration_connection_id, name, scopes, active, revoked_at, expires_at, rate_limit_per_min",
    )
    .eq("key_hash", keyHash)
    .maybeSingle();

  if (!apiKey || !apiKey.active || apiKey.revoked_at || !isValidUuid(apiKey.company_id)) {
    const lock = registerFailedAttempt(authFailBucket);
    await auditReject({
      companyId: apiKey?.company_id ?? null,
      apiKeyId: apiKey?.id ?? null,
      status: lock.locked ? 429 : 401,
      code: "INVALID_OR_REVOKED_KEY",
      meta: { keyPrefix: rawKey.slice(0, 8) },
    });
    return json(
      { error: "Chave de API inválida ou revogada." },
      lock.locked ? 429 : 401,
      lock.locked ? { "Retry-After": String(lock.retryAfterSec) } : {},
    );
  }

  if (apiKey.expires_at && new Date(apiKey.expires_at) <= new Date()) {
    await auditReject({
      companyId: apiKey.company_id,
      apiKeyId: apiKey.id,
      status: 401,
      code: "EXPIRED_API_KEY",
    });
    return json({ error: "Chave de API expirada. Realize a rotação da credencial." }, 401);
  }

  // Aplicação efetiva e distribuída do rate_limit_per_min configurado na chave
  const configuredLimit = Math.min(5000, Math.max(1, Number(apiKey.rate_limit_per_min || 120)));
  const { data: rlData, error: rlError } = await supabase.rpc("consume_api_rate_limit_tx", {
    p_api_key_id: apiKey.id,
    p_limit_per_min: configuredLimit,
  });

  const rlAllowed = rlError
    ? checkRateLimit(`api:key:${apiKey.id}`, configuredLimit).allowed
    : Boolean(rlData?.allowed);
  const rlRemaining = rlError ? 0 : Number(rlData?.remaining ?? 0);
  const rlRetryAfter = rlError ? 60 : Number(rlData?.retry_after_sec ?? 60);

  const rateHeaders: Record<string, string> = {
    "X-RateLimit-Limit": String(configuredLimit),
    "X-RateLimit-Remaining": String(rlRemaining),
  };

  if (!rlAllowed) {
    await auditReject({
      companyId: apiKey.company_id,
      apiKeyId: apiKey.id,
      status: 429,
      code: "RATE_LIMIT_EXCEEDED",
      meta: { limit: configuredLimit },
    });
    return json({ error: "Limite de requisições por minuto da API Key excedido." }, 429, {
      ...rateHeaders,
      "Retry-After": String(rlRetryAfter),
    });
  }

  await supabase
    .from("api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", apiKey.id);

  const companyId: string = apiKey.company_id;

  const { data: licCheck, error: licErr } = await supabase.rpc("validate_integration_license", {
    _company_id: companyId,
    _required_scope: "integrations",
  });
  if (licErr || !licCheck?.allowed) {
    await auditReject({
      companyId,
      apiKeyId: apiKey.id,
      status: 403,
      code: "LICENSE_INTEGRATION_DENIED",
      meta: { reason: licCheck?.reason || licErr?.message || "LICENCA_INVALIDA" },
    });
    return json(
      { error: licCheck?.reason || "Assinatura sem permissão ativa para integrações/API." },
      403,
      rateHeaders,
    );
  }
  // Identidade estável da integração (38.10): integration_id sobrevive à
  // rotação da chave; rotacionar a credencial não duplica pedidos nem
  // perde a chave de idempotência anterior.
  const integrationId = `key:${apiKey.integration_id || apiKey.id}`;
  const integrationLabel = sanitizeString(apiKey.name || "ecommerce_whitelabel", 64);
  const scopes: string[] = Array.isArray(apiKey.scopes) ? apiKey.scopes : [];
  const hasScope = (required: string) => scopes.includes(required);

  // Conexão desativada na UI desativa a API de verdade (38.9): vínculo
  // explícito da chave ou, no legado, a conexão ecommerce_generic da
  // empresa. Sem linha de conexão, a chave sozinha continua valendo.
  const isEcommerceRoute =
    path === "/v1/products" ||
    path === "/v1/stock/sync" ||
    path === "/v1/orders" ||
    path.startsWith("/v1/orders/");
  if (isEcommerceRoute) {
    let connectionQuery = supabase
      .from("integration_connections")
      .select("id, provider, active")
      .eq("company_id", companyId);
    connectionQuery = apiKey.integration_connection_id
      ? connectionQuery.eq("id", apiKey.integration_connection_id)
      : connectionQuery.eq("provider", "ecommerce_generic");
    const { data: connection } = await connectionQuery.maybeSingle();
    if (connection && !connection.active) {
      await auditReject({
        companyId,
        apiKeyId: apiKey.id,
        status: 403,
        code: "INTEGRATION_DISABLED",
        meta: { provider: connection.provider },
      });
      return json(
        {
          error:
            "Integração desativada no ERP. Reative a conexão em Integrações & API para voltar a sincronizar.",
          code: "INTEGRATION_DISABLED",
        },
        403,
        rateHeaders,
      );
    }
  }

  const denyScope = async (requiredScope: string) => {
    await auditReject({
      companyId,
      apiKeyId: apiKey.id,
      status: 403,
      code: "MISSING_SCOPE",
      meta: { requiredScope },
    });
    return json({ error: `Escopo ${requiredScope} necessário.` }, 403, rateHeaders);
  };

  // GET /v1/products
  if (req.method === "GET" && path === "/v1/products") {
    if (!hasScope("products:read")) return denyScope("products:read");

    const page = Math.min(
      10_000,
      Math.max(1, Math.floor(Number(url.searchParams.get("page") || 1))),
    );
    const limit = Math.min(
      200,
      Math.max(1, Math.floor(Number(url.searchParams.get("limit") || 50))),
    );
    const updatedSince = url.searchParams.get("updated_since");
    if (updatedSince && Number.isNaN(Date.parse(updatedSince))) {
      return json(
        { error: "Parâmetro updated_since deve ser uma data ISO-8601 válida." },
        400,
        rateHeaders,
      );
    }

    const offset = (page - 1) * limit;
    let query = supabase
      .from("products")
      .select(
        "id, name, sku, barcode, price, online_price, stock, reserved_stock, damaged_stock, stock_revision, category, unit, active, sync_online, updated_at",
        { count: "exact" },
      )
      .eq("company_id", companyId)
      // sync_online=false não vai para a vitrine (38.9).
      .eq("sync_online", true)
      .order("updated_at", { ascending: true })
      .range(offset, offset + limit - 1);

    if (updatedSince) query = query.gte("updated_at", new Date(updatedSince).toISOString());

    const { data, count, error } = await query;
    if (error) return json({ error: "Erro ao consultar catálogo de produtos." }, 500, rateHeaders);

    const rows = Array.isArray(data) ? data : [];

    // Preço do canal definido no ERP (38.9): channel_price do mapping
    // desta integração tem prioridade sobre online_price/price.
    const channelPrices = new Map<string, number>();
    if (rows.length > 0) {
      const { data: mappings } = await supabase
        .from("product_external_mappings")
        .select("product_id, external_product_id, channel_price")
        .eq("company_id", companyId)
        .eq("integration_provider", integrationId)
        .in(
          "product_id",
          rows.map((p) => p.id),
        );
      for (const m of Array.isArray(mappings) ? mappings : []) {
        if (m.channel_price !== null && m.channel_price !== undefined) {
          channelPrices.set(m.product_id, Number(m.channel_price));
        }
      }
    }

    const products = rows.map((p) => ({
      ...p,
      pos_price: Number(p.price ?? 0),
      channel_price: channelPrices.get(p.id) ?? null,
      effective_online_price: Number(channelPrices.get(p.id) ?? p.online_price ?? p.price ?? 0),
      physical_stock: Number(p.stock ?? 0),
      reserved_stock: Number(p.reserved_stock ?? 0),
      damaged_stock: Number(p.damaged_stock ?? 0),
      // Disponível oficial (38.3), sem truncar: divergência fica visível.
      available_stock:
        Number(p.stock ?? 0) - Number(p.reserved_stock ?? 0) - Number(p.damaged_stock ?? 0),
    }));

    return json(
      {
        company_id: companyId,
        page,
        limit,
        total: count ?? products.length,
        count: products.length,
        products,
      },
      200,
      rateHeaders,
    );
  }

  // POST /v1/stock/sync — ajuste externo auditado com CAS (38.9).
  // O ERP é a fonte oficial de estoque: a integração não sobrescreve o
  // físico em silêncio. Cada item exige expected_revision (a revisão que o
  // canal leu no catálogo) e motivo; a diferença vira movimentação
  // `adjustment` no ledger. Revisão defasada/forjada volta como conflito
  // stale_revision com a revisão atual para o canal reler o catálogo.
  if (req.method === "POST" && path === "/v1/stock/sync") {
    if (!hasScope("stock:write")) return denyScope("stock:write");

    const bounded = await readBoundedText(req, MAX_API_BODY_BYTES);
    if (!bounded.ok) {
      await auditReject({
        companyId,
        apiKeyId: apiKey.id,
        status: bounded.status,
        code: "PAYLOAD_TOO_LARGE",
      });
      return json({ error: bounded.error }, bounded.status, rateHeaders);
    }

    let body: Record<string, unknown>;
    try {
      body = bounded.text ? (JSON.parse(bounded.text) as Record<string, unknown>) : {};
    } catch {
      return json({ error: "JSON inválido." }, 400, rateHeaders);
    }

    if (!Array.isArray(body.items) || body.items.length === 0) {
      return json({ error: "Informe um array não vazio em items." }, 400, rateHeaders);
    }
    if (body.items.length > MAX_BATCH_ITEMS) {
      return json({ error: `Máximo de ${MAX_BATCH_ITEMS} itens por lote.` }, 400, rateHeaders);
    }

    const results: Array<Record<string, unknown>> = [];
    for (const rawItem of body.items) {
      if (typeof rawItem !== "object" || rawItem === null) continue;
      const item = rawItem as Record<string, unknown>;
      const nextStock = Number(item.stock);
      const productId = sanitizeString(item.product_id, 64);
      const sku = sanitizeString(item.sku, 80);
      const reason = sanitizeString(item.reason ?? body.reason, 300);
      const expectedRevision =
        item.expected_revision === undefined || item.expected_revision === null
          ? null
          : Number(item.expected_revision);

      if (!isFiniteNumber(nextStock) || nextStock < 0 || nextStock > 10_000_000) {
        results.push({
          sku,
          product_id: productId || undefined,
          updated: false,
          conflict: "invalid_stock",
        });
        continue;
      }
      if (productId && !isValidUuid(productId)) {
        results.push({
          sku,
          product_id: productId,
          updated: false,
          conflict: "invalid_product_id",
        });
        continue;
      }
      if (!productId && !sku) {
        results.push({ updated: false, conflict: "missing_identifier" });
        continue;
      }
      if (expectedRevision === null || !Number.isInteger(expectedRevision)) {
        results.push({
          sku,
          product_id: productId || undefined,
          updated: false,
          conflict: "expected_revision_required",
          error: "expected_revision obrigatório (CAS): releia o catálogo e informe a revisão lida.",
        });
        continue;
      }
      if (!reason) {
        results.push({
          sku,
          product_id: productId || undefined,
          updated: false,
          conflict: "reason_required",
          error: "reason obrigatório: ajuste externo de estoque é auditado.",
        });
        continue;
      }

      const { data: adjusted, error: adjustError } = await supabase.rpc(
        "adjust_stock_external_tx",
        {
          p_company_id: companyId,
          p_product_id: productId || null,
          p_sku: sku || null,
          p_target_stock: nextStock,
          p_expected_revision: expectedRevision,
          p_integration_provider: integrationId,
          p_reason: reason,
          p_idempotency_key: sanitizeString(item.idempotency_key, 128) || null,
        },
      );

      if (adjustError) {
        const { body: errBody } = rpcError(adjustError);
        const code = String(errBody.code || "");
        results.push({
          sku,
          product_id: productId || undefined,
          updated: false,
          conflict:
            code === "STALE_REVISION"
              ? "stale_revision"
              : code === "PRODUCT_NOT_SYNCED"
                ? "not_synced"
                : code === "PRODUCT_NOT_FOUND"
                  ? "not_found"
                  : "stock_tx_failed",
          code,
          error: errBody.error,
        });
        continue;
      }

      results.push({
        sku: adjusted?.sku ?? sku,
        product_id: adjusted?.product_id ?? productId,
        updated: Boolean(adjusted?.updated),
        conflict: null,
        data: adjusted,
      });
    }

    return json(
      { ok: true, synced: results.filter((r) => r.updated).length, results },
      200,
      rateHeaders,
    );
  }

  // POST /v1/orders — idempotência dentro da transação (38.10).
  // A edge só autentica, valida o formato e calcula o hash canônico; a
  // chave + hash + resultado são gravados pela RPC na mesma transação do
  // pedido. Reenvio (ex.: pedido registrado e e-commerce sem resposta)
  // retorna o resultado anterior; mesma chave com payload diferente = 409.
  if (req.method === "POST" && path === "/v1/orders") {
    if (!hasScope("orders:write")) return denyScope("orders:write");

    const bounded = await readBoundedText(req, MAX_API_BODY_BYTES);
    if (!bounded.ok) {
      await auditReject({
        companyId,
        apiKeyId: apiKey.id,
        status: bounded.status,
        code: "PAYLOAD_TOO_LARGE",
      });
      return json({ error: bounded.error }, bounded.status, rateHeaders);
    }

    let body: Record<string, unknown>;
    try {
      body = bounded.text ? (JSON.parse(bounded.text) as Record<string, unknown>) : {};
    } catch {
      return json({ error: "JSON inválido." }, 400, rateHeaders);
    }

    const externalOrderId = sanitizeString(body.external_order_id, 128);
    if (!externalOrderId)
      return json({ error: "external_order_id obrigatório." }, 400, rateHeaders);

    if (
      !Array.isArray(body.items) ||
      body.items.length === 0 ||
      body.items.length > MAX_BATCH_ITEMS
    ) {
      return json(
        { error: `items deve conter entre 1 e ${MAX_BATCH_ITEMS} itens.` },
        400,
        rateHeaders,
      );
    }

    const discount = Number(body.discount ?? 0);
    const shipping = Number(body.shipping ?? 0);
    const reserveMinutes = Math.min(
      1440,
      Math.max(1, Math.floor(Number(body.reserve_minutes ?? 30))),
    );
    if (!isFiniteNumber(discount) || discount < 0 || !isFiniteNumber(shipping) || shipping < 0) {
      return json({ error: "Valores de desconto ou frete inválidos." }, 400, rateHeaders);
    }

    const idempotencyKey =
      sanitizeString(req.headers.get("x-idempotency-key"), 128) || `order:${externalOrderId}`;
    const requestHash = await sha256Hex(canonicalJson(body));

    const { data: txResult, error: txError } = await supabase.rpc("create_omnichannel_order_tx", {
      p_company_id: companyId,
      p_provider: integrationId,
      p_channel: sanitizeString(body.channel || body.source || "ecommerce", 48),
      p_external_order_id: externalOrderId,
      p_customer:
        typeof body.customer === "object" && body.customer !== null
          ? body.customer
          : { name: sanitizeString(body.customer_name || "Cliente Online", 160) },
      p_items: body.items,
      p_discount: discount,
      p_shipping: shipping,
      p_payment_method: sanitizeString(body.payment_method || "online", 48),
      p_payment_status: sanitizeString(body.payment_status || "pending", 32),
      p_reserve_minutes: reserveMinutes,
      p_notes: sanitizeString(body.notes, 500) || null,
      p_metadata: {
        ...(typeof body.metadata === "object" && body.metadata !== null ? body.metadata : {}),
        integration_key_id: apiKey.id,
        integration_label: integrationLabel,
      },
      p_idempotency_key: idempotencyKey,
      p_request_hash: requestHash,
      // Pago só com evidência do provedor (38.11): payment_status=paid
      // declaratório sem payment_evidence é rejeitado pela RPC.
      p_payment_evidence:
        typeof body.payment_evidence === "object" && body.payment_evidence !== null
          ? body.payment_evidence
          : null,
    });

    if (txError) {
      const { status, body: errBody } = rpcError(txError);
      await auditReject({
        companyId,
        apiKeyId: apiKey.id,
        status,
        code: String(errBody.code || "ORDER_TX_FAILED"),
        meta: { externalOrderId },
      });
      return json(errBody, status, rateHeaders);
    }

    return json(txResult, txResult?.idempotent_replay ? 200 : 201, rateHeaders);
  }

  // GET /v1/orders
  if (req.method === "GET" && path === "/v1/orders") {
    if (!hasScope("orders:read")) return denyScope("orders:read");

    const status = sanitizeString(url.searchParams.get("status"), 32);
    let query = supabase
      .from("omnichannel_orders")
      .select("*, items:omnichannel_order_items(*)")
      .eq("company_id", companyId)
      .eq("integration_provider", integrationId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (status) query = query.eq("order_status", status);
    const { data, error } = await query;
    if (error) return json({ error: "Erro ao listar pedidos." }, 500, rateHeaders);
    const ordersList = Array.isArray(data) ? data : [];
    return json(
      { company_id: companyId, count: ordersList.length, orders: ordersList },
      200,
      rateHeaders,
    );
  }

  // POST /v1/orders/:id/status
  const statusMatch = path.match(/^\/v1\/orders\/([0-9a-f-]{36})\/status$/i);
  if (req.method === "POST" && statusMatch && isValidUuid(statusMatch.at(1) ?? "")) {
    if (!hasScope("orders:write")) return denyScope("orders:write");

    const orderId = statusMatch.at(1)!;
    const bounded = await readBoundedText(req, MAX_API_BODY_BYTES);
    if (!bounded.ok) return json({ error: bounded.error }, bounded.status, rateHeaders);

    let body: Record<string, unknown>;
    try {
      body = bounded.text ? (JSON.parse(bounded.text) as Record<string, unknown>) : {};
    } catch {
      return json({ error: "JSON inválido." }, 400, rateHeaders);
    }

    const newStatus = sanitizeString(body.status, 32);
    const allowedStatuses = [
      "confirmed",
      "preparing",
      "ready",
      "out_for_delivery",
      "completed",
      "cancelled",
      "refunded",
    ];
    if (!allowedStatuses.includes(newStatus)) {
      return json({ error: "Status inválido.", allowed: allowedStatuses }, 400, rateHeaders);
    }

    const idempotencyKey = sanitizeString(req.headers.get("x-idempotency-key"), 128) || null;
    const requestHash = await sha256Hex(
      canonicalJson({ order_id: orderId, status: newStatus, body }),
    );
    const { data, error } = await supabase.rpc("transition_omnichannel_order_tx", {
      p_company_id: companyId,
      p_order_id: orderId,
      p_new_status: newStatus,
      p_reason: sanitizeString(body.reason, 300) || null,
      p_cancel_items: Array.isArray(body.cancel_items) ? body.cancel_items : null,
      p_actor: "api",
      p_idempotency_key: idempotencyKey,
      p_request_hash: idempotencyKey ? requestHash : null,
    });

    if (error) {
      const { status, body: errBody } = rpcError(error);
      return json(errBody, status, rateHeaders);
    }
    return json(data, 200, rateHeaders);
  }

  // POST /v1/orders/:id/cancel
  const cancelMatch = path.match(/^\/v1\/orders\/([0-9a-f-]{36})\/cancel$/i);
  if (req.method === "POST" && cancelMatch && isValidUuid(cancelMatch.at(1) ?? "")) {
    if (!hasScope("orders:cancel")) return denyScope("orders:cancel");

    const orderId = cancelMatch.at(1)!;
    const bounded = await readBoundedText(req, MAX_API_BODY_BYTES);
    if (!bounded.ok) return json({ error: bounded.error }, bounded.status, rateHeaders);

    let body: Record<string, unknown>;
    try {
      body = bounded.text ? (JSON.parse(bounded.text) as Record<string, unknown>) : {};
    } catch {
      return json({ error: "JSON inválido." }, 400, rateHeaders);
    }

    const idempotencyKey = sanitizeString(req.headers.get("x-idempotency-key"), 128) || null;
    const requestHash = await sha256Hex(canonicalJson({ order_id: orderId, cancel: true, body }));
    const { data, error } = await supabase.rpc("transition_omnichannel_order_tx", {
      p_company_id: companyId,
      p_order_id: orderId,
      p_new_status: body.refund === true ? "refunded" : "cancelled",
      p_reason: sanitizeString(body.reason, 300) || "Cancelado via API",
      p_cancel_items: Array.isArray(body.items) ? body.items : null,
      p_actor: "api",
      p_idempotency_key: idempotencyKey,
      p_request_hash: idempotencyKey ? requestHash : null,
    });

    if (error) {
      const { status, body: errBody } = rpcError(error);
      return json(errBody, status, rateHeaders);
    }
    return json(data, 200, rateHeaders);
  }

  // POST /v1/orders/:id/payment-confirm — pagamento com evidência (38.11).
  // A integração envia a evidência do provedor (provider, reference,
  // amount); declaração sem evidência é rejeitada pela RPC. A baixa de
  // estoque e o recebimento do canal online acontecem uma única vez.
  const paymentMatch = path.match(/^\/v1\/orders\/([0-9a-f-]{36})\/payment-confirm$/i);
  if (req.method === "POST" && paymentMatch && isValidUuid(paymentMatch.at(1) ?? "")) {
    if (!hasScope("orders:write")) return denyScope("orders:write");

    const orderId = paymentMatch.at(1)!;
    const bounded = await readBoundedText(req, MAX_API_BODY_BYTES);
    if (!bounded.ok) return json({ error: bounded.error }, bounded.status, rateHeaders);

    let body: Record<string, unknown>;
    try {
      body = bounded.text ? (JSON.parse(bounded.text) as Record<string, unknown>) : {};
    } catch {
      return json({ error: "JSON inválido." }, 400, rateHeaders);
    }

    const evidence =
      typeof body.payment_evidence === "object" && body.payment_evidence !== null
        ? (body.payment_evidence as Record<string, unknown>)
        : body;
    const idempotencyKey = sanitizeString(req.headers.get("x-idempotency-key"), 128) || null;
    const requestHash = await sha256Hex(
      canonicalJson({ order_id: orderId, payment_evidence: evidence }),
    );

    const { data, error } = await supabase.rpc("confirm_omnichannel_payment_tx", {
      p_company_id: companyId,
      p_order_id: orderId,
      p_evidence: evidence,
      p_actor: "api",
      p_idempotency_key: idempotencyKey,
      p_request_hash: idempotencyKey ? requestHash : null,
    });

    if (error) {
      const { status, body: errBody } = rpcError(error);
      await auditReject({
        companyId,
        apiKeyId: apiKey.id,
        status,
        code: String(errBody.code || "PAYMENT_CONFIRM_FAILED"),
        meta: { orderId },
      });
      return json(errBody, status, rateHeaders);
    }
    return json(data, 200, rateHeaders);
  }

  // POST /v1/webhooks
  if (req.method === "POST" && path === "/v1/webhooks") {
    if (!hasScope("webhooks:manage")) return denyScope("webhooks:manage");
    const bounded = await readBoundedText(req, MAX_API_BODY_BYTES);
    if (!bounded.ok) return json({ error: bounded.error }, bounded.status, rateHeaders);

    let body: Record<string, unknown>;
    try {
      body = bounded.text ? (JSON.parse(bounded.text) as Record<string, unknown>) : {};
    } catch {
      return json({ error: "JSON inválido." }, 400, rateHeaders);
    }

    const targetUrl = sanitizeString(body.url, 512);
    if (!(await isSafeWebhookUrl(targetUrl))) {
      await auditReject({ companyId, apiKeyId: apiKey.id, status: 400, code: "SSRF_BLOCKED_URL" });
      return json(
        { error: "URL de webhook inválida ou bloqueada por política anti-SSRF." },
        400,
        rateHeaders,
      );
    }

    const reqEvents = Array.isArray(body.events)
      ? body.events
          .map((ev) => sanitizeString(ev, 64))
          .filter(Boolean)
          .slice(0, 30)
      : ["*"];
    const keyScopes: string[] = Array.isArray(apiKey.scopes) ? apiKey.scopes : [];
    const allowedScopes = keyScopes.includes("*")
      ? reqEvents
      : reqEvents.filter((ev) => keyScopes.includes(ev) || keyScopes.includes("webhooks:manage"));

    const timeoutMs = Math.min(
      10_000,
      Math.max(1_000, Number(body.timeout_ms) || OUTBOX_FETCH_TIMEOUT_MS),
    );
    const maxPayloadBytes = Math.min(
      262_144,
      Math.max(1_024, Number(body.max_payload_bytes) || 65_536),
    );
    const secret = `whsec_${crypto.randomUUID().replace(/-/g, "")}`;

    const { data, error } = await supabase
      .from("webhook_endpoints")
      .insert({
        company_id: companyId,
        api_key_id: apiKey.id,
        name: sanitizeString(body.name || integrationLabel, 80),
        url: targetUrl,
        secret,
        events: allowedScopes.length > 0 ? allowedScopes : reqEvents,
        allowed_scopes: allowedScopes.length > 0 ? allowedScopes : keyScopes,
        timeout_ms: timeoutMs,
        max_payload_bytes: maxPayloadBytes,
        active: true,
      })
      .select(
        "id, name, url, events, allowed_scopes, timeout_ms, max_payload_bytes, active, created_at",
      )
      .single();

    if (error) return json({ error: "Erro ao registrar endpoint de webhook." }, 500, rateHeaders);
    return json({ ok: true, webhook: data, secret }, 201, rateHeaders);
  }

  // POST /v1/outbox/dispatch
  if (req.method === "POST" && path === "/v1/outbox/dispatch") {
    if (!hasScope("webhooks:manage")) return denyScope("webhooks:manage");
    await supabase.rpc("release_expired_stock_reservations");

    const { data: events } = await supabase
      .from("integration_outbox_events")
      .select("*")
      .eq("company_id", companyId)
      .in("status", ["pending", "failed"])
      .lte("next_retry_at", new Date().toISOString())
      .order("created_at", { ascending: true })
      .limit(25);
    const { data: endpoints } = await supabase
      .from("webhook_endpoints")
      .select("*")
      .eq("company_id", companyId)
      .eq("active", true);

    const eventList = Array.isArray(events) ? events : [];
    const endpointList = Array.isArray(endpoints) ? endpoints : [];
    let deliveredCount = 0;

    for (const ev of eventList) {
      const targets = endpointList.filter((ep) => {
        const scopes: string[] =
          Array.isArray(ep.allowed_scopes) && ep.allowed_scopes.length > 0
            ? ep.allowed_scopes
            : Array.isArray(ep.events)
              ? ep.events
              : [];
        return (
          scopes.includes("*") ||
          scopes.includes("webhooks:manage") ||
          scopes.includes(ev.event_type)
        );
      });

      if (targets.length === 0) {
        await supabase
          .from("integration_outbox_events")
          .update({ status: "delivered", delivered_at: new Date().toISOString() })
          .eq("id", ev.id);
        deliveredCount++;
        continue;
      }

      let allOk = true;
      for (const ep of targets) {
        if (!(await isSafeWebhookUrl(ep.url))) {
          allOk = false;
          await supabase.from("webhook_deliveries").insert({
            company_id: companyId,
            endpoint_id: ep.id,
            event_type: ev.event_type,
            payload: {},
            response_status: 0,
            success: false,
            error_code: "SSRF_BLOCKED_TARGET",
            response_snippet: "Destino bloqueado na verificação DNS/SSRF antes do envio.",
          });
          continue;
        }

        const epScopes: string[] = Array.isArray(ep.allowed_scopes) ? ep.allowed_scopes : [];
        const sanitizedData = minimizeOutboxPayload(ev.payload, epScopes);
        const serialized = JSON.stringify({
          id: ev.id,
          event: ev.event_type,
          company_id: companyId,
          created_at: ev.created_at,
          data: sanitizedData,
        });

        const maxBytes = Number(ep.max_payload_bytes || 65_536);
        if (new TextEncoder().encode(serialized).length > maxBytes) {
          allOk = false;
          await supabase.from("webhook_deliveries").insert({
            company_id: companyId,
            endpoint_id: ep.id,
            event_type: ev.event_type,
            payload: sanitizedData,
            response_status: 413,
            success: false,
            error_code: "PAYLOAD_TOO_LARGE",
            response_snippet: `Payload excedeu limite de ${maxBytes} bytes.`,
          });
          continue;
        }

        const outboxTs = String(Math.floor(Date.now() / 1000));
        const signature = await hmacSha256Hex(ep.secret, `${outboxTs}.${serialized}`);
        const timeoutMs = Math.min(
          10_000,
          Math.max(1_000, Number(ep.timeout_ms) || OUTBOX_FETCH_TIMEOUT_MS),
        );

        try {
          const res = await fetch(ep.url, {
            method: "POST",
            redirect: "error",
            headers: {
              "Content-Type": "application/json",
              "X-Nexa-Event": ev.event_type,
              "X-Nexa-Timestamp": outboxTs,
              "X-Nexa-Signature": `sha256=${signature}`,
            },
            body: serialized,
            signal: AbortSignal.timeout(timeoutMs),
          });
          const snippet = await res.text().catch(() => "");
          await supabase.from("webhook_deliveries").insert({
            company_id: companyId,
            endpoint_id: ep.id,
            event_type: ev.event_type,
            payload: sanitizedData,
            response_status: res.status,
            success: res.ok,
            error_code: res.ok ? null : `HTTP_${res.status}`,
            response_snippet: snippet.slice(0, 500),
          });
          if (!res.ok) allOk = false;
        } catch (err) {
          allOk = false;
          await supabase.from("webhook_deliveries").insert({
            company_id: companyId,
            endpoint_id: ep.id,
            event_type: ev.event_type,
            payload: sanitizedData,
            response_status: 0,
            success: false,
            error_code: "DELIVERY_FETCH_ERROR",
            response_snippet:
              err instanceof Error ? err.message.slice(0, 500) : "Erro de rede/redirect",
          });
        }
      }

      const nextAttempts = Number(ev.attempts || 0) + 1;
      if (allOk) {
        await supabase
          .from("integration_outbox_events")
          .update({
            status: "delivered",
            attempts: nextAttempts,
            delivered_at: new Date().toISOString(),
          })
          .eq("id", ev.id);
        deliveredCount++;
      } else {
        const backoffMinutes = Math.min(60, Math.pow(2, nextAttempts));
        await supabase
          .from("integration_outbox_events")
          .update({
            status: nextAttempts >= Number(ev.max_attempts || 5) ? "dead_letter" : "failed",
            attempts: nextAttempts,
            next_retry_at: new Date(Date.now() + backoffMinutes * 60_000).toISOString(),
            last_error: "Falha ou timeout na entrega HTTP ao endpoint de destino",
          })
          .eq("id", ev.id);
      }
    }

    return json(
      { ok: true, processed: eventList.length, delivered: deliveredCount },
      200,
      rateHeaders,
    );
  }

  // GET /v1/sales
  if (req.method === "GET" && path === "/v1/sales") {
    if (!hasScope("sales:read")) return denyScope("sales:read");
    const since = url.searchParams.get("since");
    if (since && Number.isNaN(Date.parse(since))) {
      return json(
        { error: "Parâmetro since deve ser uma data ISO-8601 válida." },
        400,
        rateHeaders,
      );
    }

    let query = supabase
      .from("sales")
      .select(
        "id, receipt_number, total, discount, payment_method, status, customer_name, created_at",
      )
      .eq("company_id", companyId)
      .order("created_at", { ascending: false })
      .limit(200);

    if (since) query = query.gte("created_at", new Date(since).toISOString());
    const { data, error } = await query;
    if (error) return json({ error: "Erro ao consultar vendas." }, 500, rateHeaders);
    const salesList = Array.isArray(data) ? data : [];
    return json(
      { company_id: companyId, count: salesList.length, sales: salesList },
      200,
      rateHeaders,
    );
  }

  await auditReject({ companyId, apiKeyId: apiKey.id, status: 404, code: "ROUTE_NOT_FOUND" });
  return json({ error: "Rota não encontrada na Nexa Connect API v1." }, 404, rateHeaders);
});
