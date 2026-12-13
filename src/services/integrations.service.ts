import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

export interface ApiKeyRecord {
  id: string;
  company_id: string;
  /** Identidade estável da integração (38.10): sobrevive à rotação da chave. */
  integration_id: string;
  name: string;
  key_prefix: string;
  scopes: string[];
  active: boolean;
  last_used_at: string | null;
  created_at: string;
}

export interface WebhookEndpointRecord {
  id: string;
  company_id: string;
  name: string;
  url: string;
  secret: string;
  events: string[];
  active: boolean;
  failure_count: number;
  last_triggered_at: string | null;
  created_at: string;
}

export type IntegrationConnectionConfig = {
  store_url?: string;
  webhook_secret?: string;
  erp_name?: string;
  api_token?: string;
  phone?: string;
  webhook_url?: string;
};

export interface IntegrationConnectionRecord {
  id?: string;
  company_id: string;
  provider:
    | "mercado_matos"
    | "ecommerce_generic"
    | "erp_bling_tiny"
    | "pix_gateway"
    | "whatsapp_business"
    | "delivery_hub";
  category: "ecommerce" | "erp" | "payment" | "messaging" | "delivery";
  display_name: string;
  config: IntegrationConnectionConfig;
  active: boolean;
  last_sync_at?: string | null;
  last_sync_status?: string | null;
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function randomToken(bytes = 24): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function listApiKeys(companyId: string): Promise<ApiKeyRecord[]> {
  const { data, error } = await supabase
    .from("api_keys")
    .select(
      "id, company_id, integration_id, name, key_prefix, scopes, active, last_used_at, created_at",
    )
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function createApiKey(
  companyId: string,
  name: string,
  scopes: string[],
): Promise<{ rawKey: string; record: ApiKeyRecord }> {
  const rawKey = `nxp_live_${randomToken(20)}`;
  const keyPrefix = rawKey.slice(0, 16) + "...";
  const keyHash = await sha256Hex(rawKey);

  const { data, error } = await supabase
    .from("api_keys")
    .insert({
      company_id: companyId,
      name: name.trim() || "Integração Externa",
      key_prefix: keyPrefix,
      key_hash: keyHash,
      scopes,
      active: true,
    })
    .select(
      "id, company_id, integration_id, name, key_prefix, scopes, active, last_used_at, created_at",
    )
    .single();

  if (error) throw error;
  return { rawKey, record: data };
}

export async function revokeApiKey(id: string): Promise<void> {
  const { error } = await supabase.from("api_keys").update({ active: false }).eq("id", id);
  if (error) throw error;
}

export async function listWebhookEndpoints(companyId: string): Promise<WebhookEndpointRecord[]> {
  const { data, error } = await supabase
    .from("webhook_endpoints")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function createWebhookEndpoint(
  companyId: string,
  input: { name: string; url: string; events: string[] },
): Promise<WebhookEndpointRecord> {
  const secret = `whsec_${randomToken(18)}`;
  const { data, error } = await supabase
    .from("webhook_endpoints")
    .insert({
      company_id: companyId,
      name: input.name.trim(),
      url: input.url.trim(),
      secret,
      events: input.events,
      active: true,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function toggleWebhookEndpoint(id: string, active: boolean): Promise<void> {
  const { error } = await supabase.from("webhook_endpoints").update({ active }).eq("id", id);
  if (error) throw error;
}

export async function dispatchOutgoingWebhook(
  companyId: string,
  eventType: string,
  payload: Record<string, unknown>,
): Promise<void> {
  const { data: endpoints } = await supabase
    .from("webhook_endpoints")
    .select("*")
    .eq("company_id", companyId)
    .eq("active", true);

  if (!Array.isArray(endpoints) || endpoints.length === 0) return;

  for (const ep of endpoints) {
    if (!Array.isArray(ep.events) || !ep.events.includes(eventType)) continue;
    const bodyStr = JSON.stringify({
      event: eventType,
      timestamp: new Date().toISOString(),
      company_id: companyId,
      data: payload,
    });
    const signature = await sha256Hex(`${ep.secret}.${bodyStr}`);

    let status = 0;
    let success = false;
    let respText = "";
    try {
      const res = await fetch(ep.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-NexaPDV-Event": eventType,
          "X-NexaPDV-Signature": signature,
        },
        body: bodyStr,
      });
      status = res.status;
      success = res.ok;
      respText = (await res.text()).slice(0, 400);
    } catch (err) {
      respText = err instanceof Error ? err.message : "Erro de rede";
    }

    await supabase.from("webhook_deliveries").insert({
      company_id: companyId,
      endpoint_id: ep.id,
      event_type: eventType,
      payload: payload as unknown as NonNullable<Json>,
      response_status: status || null,
      response_body: respText,
      success,
    });

    await supabase
      .from("webhook_endpoints")
      .update({
        last_triggered_at: new Date().toISOString(),
        failure_count: success ? 0 : (ep.failure_count || 0) + 1,
      })
      .eq("id", ep.id);
  }
}

export async function listIntegrationConnections(
  companyId: string,
): Promise<IntegrationConnectionRecord[]> {
  const { data, error } = await supabase
    .from("integration_connections")
    .select("*")
    .eq("company_id", companyId);
  if (error) throw error;
  return (data || []) as unknown as IntegrationConnectionRecord[];
}

export async function saveIntegrationConnection(conn: IntegrationConnectionRecord): Promise<void> {
  const { error } = await supabase.from("integration_connections").upsert(
    {
      company_id: conn.company_id,
      provider: conn.provider,
      category: conn.category,
      display_name: conn.display_name,
      config: conn.config,
      active: conn.active,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "company_id,provider" },
  );
  if (error) throw error;
}
