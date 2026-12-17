import { APP_VERSION } from "./app-version";

export const APP_RELEASE_VERSION = APP_VERSION;

const SENSITIVE_KEYS = new Set([
  "password",
  "senha",
  "token",
  "access_token",
  "refresh_token",
  "api_key",
  "apikey",
  "secret",
  "authorization",
  "cpf",
  "cnpj",
  "email",
  "phone",
  "telefone",
  "credit_card",
  "cvv",
]);

export function createTraceId(prefix = "trc"): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function redactSensitiveString(raw: string): string {
  return raw
    .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "[CPF_REDACTED]")
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}\b/g, "[CNPJ_REDACTED]")
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[EMAIL_REDACTED]")
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [TOKEN_REDACTED]");
}

export function sanitizeLogPayload<T>(input: T, depth = 0): T {
  if (depth > 5 || input === null || input === undefined) return input;
  if (typeof input === "string") {
    return redactSensitiveString(input) as unknown as T;
  }
  if (Array.isArray(input)) {
    return input.map((item) => sanitizeLogPayload(item, depth + 1)) as unknown as T;
  }
  if (typeof input === "object") {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        clean[k] = "[REDACTED]";
      } else {
        clean[k] = sanitizeLogPayload(v, depth + 1);
      }
    }
    return clean as T;
  }
  return input;
}

export interface StructuredEvent {
  trace_id: string;
  version: string;
  level: "info" | "warn" | "error" | "critical";
  domain: "pdv" | "stock" | "finance" | "sync" | "edge" | "auth";
  message: string;
  timestamp: string;
  meta?: Record<string, unknown>;
}

const recentEventsBuffer: StructuredEvent[] = [];

export function recordSystemEvent(
  level: StructuredEvent["level"],
  domain: StructuredEvent["domain"],
  message: string,
  meta?: Record<string, unknown>,
  traceId?: string,
): StructuredEvent {
  const event: StructuredEvent = {
    trace_id: traceId || createTraceId(domain),
    version: APP_RELEASE_VERSION,
    level,
    domain,
    message: redactSensitiveString(message),
    timestamp: new Date().toISOString(),
    ...(meta ? { meta: sanitizeLogPayload(meta) } : {}),
  };

  recentEventsBuffer.push(event);
  if (recentEventsBuffer.length > 200) {
    recentEventsBuffer.shift();
  }

  if (level === "critical" || level === "error") {
    console.error(
      `[NexaPDV ${event.version}] [${event.trace_id}] [${domain}] ${event.message}`,
      event.meta || "",
    );
  }
  return event;
}

export function getHealthSnapshot(queuePendingCount = 0) {
  const criticalCount = recentEventsBuffer.filter((e) => e.level === "critical").length;
  const errorCount = recentEventsBuffer.filter((e) => e.level === "error").length;
  return {
    version: APP_RELEASE_VERSION,
    online: typeof navigator !== "undefined" ? navigator.onLine : true,
    queue_pending: queuePendingCount,
    recent_errors: errorCount,
    recent_critical: criticalCount,
    status: criticalCount > 0 ? "degraded" : "healthy",
  };
}
