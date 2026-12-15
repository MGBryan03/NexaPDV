const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

/**
 * Resolve cabeçalhos CORS estritos com base em ALLOWED_ORIGINS.
 * Nunca utiliza wildcard "*" em produção quando há Origin de navegador.
 * IMPORTANTE: CORS não substitui autenticação JWT / HMAC / x-api-key.
 */
export function buildCorsHeaders(
  req: Request,
  allowedMethods: string,
  allowedHeaders: string,
): { headers: Record<string, string>; originAllowed: boolean } {
  const origin = (req.headers.get("origin") || "").trim();
  const configured = (Deno.env.get("ALLOWED_ORIGINS") || "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

  const isLocalDevOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);

  const baseHeaders: Record<string, string> = {
    "Access-Control-Allow-Methods": allowedMethods,
    "Access-Control-Allow-Headers": allowedHeaders,
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Cache-Control": "no-store",
  };

  if (!origin) {
    // Chamada server-to-server / webhook / CLI sem header Origin
    return { headers: baseHeaders, originAllowed: true };
  }

  const allowed = configured.includes(origin) || (configured.length === 0 && isLocalDevOrigin);

  if (allowed) {
    baseHeaders["Access-Control-Allow-Origin"] = origin;
  }

  return { headers: baseHeaders, originAllowed: allowed };
}

/**
 * Lê o corpo da requisição com limite máximo de bytes para mitigar DoS por payload gigante.
 */
export async function readBoundedText(
  req: Request,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false; status: number; error: string }> {
  const contentLength = Number(req.headers.get("content-length") || "0");
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return {
      ok: false,
      status: 413,
      error: `Payload excede o limite máximo permitido (${maxBytes} bytes).`,
    };
  }

  if (!req.body) {
    return { ok: true, text: "" };
  }

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return {
          ok: false,
          status: 413,
          error: `Payload excede o limite máximo permitido (${maxBytes} bytes).`,
        };
      }
      chunks.push(value);
    }
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { ok: true, text: new TextDecoder().decode(merged) };
}

/**
 * Comparação em tempo constante para evitar timing attacks em HMAC / tokens.
 */
export function timingSafeEqualHex(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (normA.length === 0 || normA.length !== normB.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < normA.length; i++) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
  }
  return diff === 0;
}

export async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Rate limiter em memória por janela deslizante de 60s + bloqueio temporário por abuso.
 */
interface BucketEntry {
  count: number;
  resetAt: number;
  blockedUntil?: number;
}

const rateBuckets = new Map<string, BucketEntry>();

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim().slice(0, 64);
  }
  return (req.headers.get("x-real-ip") || "unknown").trim().slice(0, 64);
}

export function checkRateLimit(
  bucketKey: string,
  limitPerMinute: number,
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  if (rateBuckets.size > 5000) {
    for (const [k, v] of rateBuckets.entries()) {
      if ((v.blockedUntil ?? v.resetAt) <= now) {
        rateBuckets.delete(k);
      }
    }
  }

  const entry = rateBuckets.get(bucketKey);
  if (entry?.blockedUntil && entry.blockedUntil > now) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.blockedUntil - now) / 1000)),
    };
  }

  if (!entry || entry.resetAt <= now) {
    rateBuckets.set(bucketKey, { count: 1, resetAt: now + 60_000 });
    return { allowed: true, retryAfterSec: 0 };
  }

  entry.count += 1;
  if (entry.count > limitPerMinute) {
    // Bloqueio progressivo de 60s se exceder o limite
    entry.blockedUntil = now + 60_000;
    return { allowed: false, retryAfterSec: 60 };
  }

  return { allowed: true, retryAfterSec: 0 };
}

export function registerFailedAttempt(
  key: string,
  maxFailures = 10,
  lockoutMs = 300_000,
): { locked: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (entry?.blockedUntil && entry.blockedUntil > now) {
    return {
      locked: true,
      retryAfterSec: Math.max(1, Math.ceil((entry.blockedUntil - now) / 1000)),
    };
  }

  if (!entry || entry.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + lockoutMs });
    return { locked: false, retryAfterSec: 0 };
  }

  entry.count += 1;
  if (entry.count >= maxFailures) {
    entry.blockedUntil = now + lockoutMs;
    return { locked: true, retryAfterSec: Math.ceil(lockoutMs / 1000) };
  }

  return { locked: false, retryAfterSec: 0 };
}

interface SuperadminLookupClient {
  from(table: string): unknown;
}

interface SuperadminLookupQuery {
  select(columns: string): SuperadminLookupQuery;
  eq(column: string, value: unknown): SuperadminLookupQuery;
  maybeSingle(): PromiseLike<{ data: { platform_role?: unknown } | null }>;
}

/**
 * Superadmin Nexa legítimo (Administrador Nexa), espelhando
 * public.get_platform_role()/is_nexa_admin() do banco: platform_staff
 * ativo decide primeiro (nexa_admin sim, nexa_support não); sem registro
 * ativo, vale user_profiles.is_superadmin. A consulta usa o cliente
 * service_role da própria Edge, mas a identidade é a do ator humano já
 * autenticado por JWT — nunca uma flag enviada pelo cliente. Chamadas
 * sem ator humano (API key, cron, service_role puro) não passam por
 * aqui e continuam sujeitas à política comercial da empresa.
 */
export async function isNexaSuperadminActor(
  serviceClient: SuperadminLookupClient,
  actorUserId: string,
  profileIsSuperadmin: unknown,
): Promise<boolean> {
  if (!actorUserId) return false;
  const query = serviceClient.from("platform_staff") as SuperadminLookupQuery;
  const { data } = await query
    .select("platform_role")
    .eq("user_id", actorUserId)
    .eq("active", true)
    .maybeSingle();
  if (data) return data.platform_role === "nexa_admin";
  return profileIsSuperadmin === true;
}

/**
 * Logger seguro que nunca imprime tokens, chaves de API, senhas ou payloads sensíveis.
 */
export function logSecurityEvent(
  scope: string,
  event: string,
  meta: Record<string, string | number | boolean | null | undefined>,
): void {
  const safeMeta: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (/token|secret|password|key|authorization|signature|xml/i.test(k)) {
      safeMeta[k] = "[REDACTED]";
    } else {
      safeMeta[k] = v;
    }
  }
  console.warn(
    JSON.stringify({
      ts: new Date().toISOString(),
      scope,
      event,
      ...safeMeta,
    }),
  );
}
