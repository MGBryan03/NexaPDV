import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { getOfflineEngineInfo } from "@/services/offline-sync.service";

export type AuditOutcome = "success" | "rejected" | "failure";

export interface AuditEventInput {
  action: string;
  entityType: string;
  entityId?: string | null;
  oldData?: Record<string, unknown> | null;
  newData?: Record<string, unknown> | null;
  reason?: string | null;
  sourceOrigin?: "web_app" | "desktop_electron" | "edge_function" | "integration";
  outcome?: AuditOutcome;
  details?: string | null;
}

const SENSITIVE_KEY_PATTERN =
  /(password|senha|pin|token|secret|api_key|private_jwk|private_key|cvv|cvc|card_number|numero_cartao|authorization|hash_senha)/i;

export function sanitizeAuditPayload<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") {
    return value
      .replace(/Bearer\s+[A-Za-z0-9\-_.=]+/gi, "Bearer [REDACTED]")
      .replace(
        /eyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/g,
        "[REDACTED_JWT]",
      ) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditPayload(item)) as unknown as T;
  }
  if (typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        clean[k] = "[REDACTED]";
      } else {
        clean[k] = sanitizeAuditPayload(v);
      }
    }
    return clean as T;
  }
  return value;
}

export async function recordAuditEvent(input: AuditEventInput): Promise<string | null> {
  try {
    const engineInfo = await getOfflineEngineInfo();
    const detectedOrigin =
      input.sourceOrigin || (window.nexaOffline?.isElectron ? "desktop_electron" : "web_app");

    // Os Args gerados tipam os opcionais como string | undefined, mas o
    // payload enviado sempre usou null explícito; o cast preserva os dados.
    const args = {
      p_action: input.action,
      p_entity_type: input.entityType,
      p_entity_id: input.entityId || null,
      p_old_data: sanitizeAuditPayload(input.oldData ?? null),
      p_new_data: sanitizeAuditPayload(input.newData ?? null),
      p_reason: input.reason ?? null,
      p_source_origin: detectedOrigin,
      p_terminal_id: engineInfo.terminalId || null,
      p_outcome: input.outcome || "success",
      p_details: input.details ? sanitizeAuditPayload(input.details) : null,
    } as unknown as Database["public"]["Functions"]["record_audit_event"]["Args"];
    const { data, error } = await supabase.rpc("record_audit_event", args);

    if (error) return null;
    return data || null;
  } catch {
    return null;
  }
}
