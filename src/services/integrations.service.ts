import { supabase } from "@/integrations/supabase/client";
import { assertFeatureAccess } from "@/lib/feature-guard";
import type { OutboxDeliveryStatus, OutboxEventStatus } from "@/lib/outbox-rules";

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

/**
 * Endpoint de webhook como o frontend pode ver (38.12): SEM o segredo.
 * A coluna secret é revogada para authenticated no banco; o segredo é
 * gerado no servidor e exibido uma única vez na criação.
 */
export interface WebhookEndpointRecord {
  id: string;
  company_id: string;
  name: string;
  url: string;
  events: string[];
  active: boolean;
  failure_count: number;
  last_triggered_at: string | null;
  created_at: string;
}

export interface CreatedWebhookEndpoint extends WebhookEndpointRecord {
  /** Segredo HMAC exibido uma única vez, na resposta da criação. */
  secret: string;
}

export interface OutboxQueueHealth {
  company_id: string | null;
  events_by_status: Partial<Record<OutboxEventStatus, number>>;
  deliveries_by_status: Partial<Record<OutboxDeliveryStatus, number>>;
  oldest_pending_at: string | null;
  oldest_pending_age_seconds: number | null;
  dead_letter_events: number;
  no_subscriber_events: number;
  active_endpoints: number;
  last_delivered_at: string | null;
  checked_at: string;
}

export interface OutboxDeliveryRecord {
  delivery_id: string;
  endpoint_id: string;
  endpoint_name: string;
  status: OutboxDeliveryStatus;
  attempts: number;
  max_attempts: number;
  next_retry_at: string;
  last_error: string | null;
  last_error_code: string | null;
  last_response_status: number | null;
  delivered_at: string | null;
}

export interface OutboxEventRecord {
  id: string;
  event_type: string;
  aggregate_type: string;
  aggregate_id: string;
  event_sequence: number;
  status: OutboxEventStatus;
  attempts: number;
  last_error: string | null;
  created_at: string;
  delivered_at: string | null;
  no_subscriber_since: string | null;
  deliveries: OutboxDeliveryRecord[];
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
  await assertFeatureAccess("nexa_connect");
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

const WEBHOOK_ENDPOINT_COLUMNS =
  "id, company_id, name, url, events, active, failure_count, last_triggered_at, created_at";

export async function listWebhookEndpoints(companyId: string): Promise<WebhookEndpointRecord[]> {
  const { data, error } = await supabase
    .from("webhook_endpoints")
    .select(WEBHOOK_ENDPOINT_COLUMNS)
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function createWebhookEndpoint(input: {
  name: string;
  url: string;
  events: string[];
}): Promise<CreatedWebhookEndpoint> {
  await assertFeatureAccess("nexa_connect");
  // Segredo gerado no servidor (RPC) e devolvido uma única vez.
  const { data, error } = await supabase.rpc("create_webhook_endpoint", {
    p_name: input.name.trim(),
    p_url: input.url.trim(),
    p_events: input.events,
  });
  if (error) throw error;
  return data as unknown as CreatedWebhookEndpoint;
}

export async function toggleWebhookEndpoint(id: string, active: boolean): Promise<void> {
  // Desativar é sempre permitido (segurança); reativar exige o módulo.
  if (active) await assertFeatureAccess("nexa_connect");
  const { error } = await supabase.from("webhook_endpoints").update({ active }).eq("id", id);
  if (error) throw error;
}

/**
 * Teste de webhook pela fila Outbox (38.12): enfileira webhook.test e o
 * processador automático entrega assinado, com retry e resultado por
 * destinatário. Não há mais POST direto do navegador com o segredo.
 */
export async function enqueueOutboxTestEvent(): Promise<{ event_id: string; status: string }> {
  await assertFeatureAccess("nexa_connect");
  const { data, error } = await supabase.rpc("enqueue_outbox_test_event");
  if (error) throw error;
  return data as unknown as { event_id: string; status: string };
}

export async function getOutboxQueueHealth(): Promise<OutboxQueueHealth> {
  const { data, error } = await supabase.rpc("outbox_queue_health", { p_company_id: undefined });
  if (error) throw error;
  return data as unknown as OutboxQueueHealth;
}

export async function listOutboxRecentEvents(limit = 30): Promise<OutboxEventRecord[]> {
  const { data, error } = await supabase.rpc("outbox_recent_events", { p_limit: limit });
  if (error) throw error;
  return (data as unknown as OutboxEventRecord[]) || [];
}

export async function reprocessOutboxEvent(
  eventId: string,
): Promise<{ ok: boolean; status: string; deliveries_reset: number }> {
  await assertFeatureAccess("nexa_connect");
  const { data, error } = await supabase.rpc("reprocess_outbox_event", {
    p_event_id: eventId,
  });
  if (error) throw error;
  return data as unknown as { ok: boolean; status: string; deliveries_reset: number };
}

export async function listIntegrationConnections(
  _companyId: string,
): Promise<IntegrationConnectionRecord[]> {
  // Migration 71: config é server-only (webhook_secret/api_token nunca
  // voltam); a RPC devolve a conexão com config sem segredos.
  const { data, error } = await supabase.rpc("list_integration_connections_tx");
  if (error) throw error;
  return (data || []) as unknown as IntegrationConnectionRecord[];
}

export async function saveIntegrationConnection(conn: IntegrationConnectionRecord): Promise<void> {
  await assertFeatureAccess("nexa_connect");
  // Segredo omitido/vazio preserva o gravado no servidor.
  const { error } = await supabase.rpc("save_integration_connection_tx", {
    _provider: conn.provider,
    _category: conn.category,
    _display_name: conn.display_name,
    _config: conn.config as Record<string, string | undefined>,
    _active: conn.active,
  });
  if (error) throw error;
}
