import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { checkoutSaleV2 } from "@/services/payments.service";

const CACHED_COMPANY_KEY = "nexapdv_cached_company_id";
const MONOTONIC_CLOCK_KEY = "nexapdv_last_known_epoch_ms";

/**
 * Resolve o ID da empresa atual sem recursão infinita:
 * 1. Tenta ler a sessão/empresa ativa via getCurrentCompanyId()
 * 2. Em modo offline, utiliza apenas o cache vinculado à última sessão provisionada
 */
export async function resolveOfflineCompanyId(): Promise<string | null> {
  try {
    const id = await getCurrentCompanyId();
    if (id && typeof id === "string" && id.trim().length > 0) {
      localStorage.setItem(CACHED_COMPANY_KEY, id);
      return id;
    }
  } catch {
    // Sem rede ou sessão remota indisponível: utiliza o ID provisionado localmente
  }
  const cached = localStorage.getItem(CACHED_COMPANY_KEY);
  return cached && cached.trim().length > 0 ? cached : null;
}

export function clearOfflineCompanyCache(): void {
  localStorage.removeItem(CACHED_COMPANY_KEY);
}

export interface OfflineLicensePolicy {
  company_id: string;
  offline_enabled: boolean;
  offline_max_hours: number;
  offline_max_sales: number;
  reserved_stock_buffer: number;
  last_online_at: string;
  policy_signature: string;
}

export type OfflineQueueStatus =
  | "pending"
  | "syncing"
  | "synced"
  | "temp_failure"
  | "conflict"
  | "manual_review"
  | "duplicate_ignored"
  | "conflict_stock"
  | "error";

export interface OfflineQueueItem {
  client_operation_id: string;
  company_id: string;
  terminal_id: string;
  operator_id?: string | null;
  operation_type: "sale";
  payload: any;
  status: OfflineQueueStatus;
  attempts: number;
  next_retry_at?: string | null;
  last_error: string | null;
  created_at: string;
  synced_at: string | null;
}

export type OfflineRestrictedOperation =
  | "pix_auto_confirm"
  | "gateway_card_online"
  | "fiscal_emission_no_contingency"
  | "admin_sensitive_change"
  | "license_activation"
  | "external_integration";

export function assertOperationAllowedOffline(op: OfflineRestrictedOperation): void {
  const messages: Record<OfflineRestrictedOperation, string> = {
    pix_auto_confirm:
      "Confirmação automática de Pix exige conexão com o provedor. Registre apenas recebimento conferido manualmente no comprovante bancário.",
    gateway_card_online:
      "Pagamento online integrado exige internet. Utilize maquininha POS independente e registre como venda offline.",
    fiscal_emission_no_contingency:
      "Emissão de NFC-e/NF-e bloqueada sem internet. Emita comprovante não fiscal e transmita o documento fiscal após reconexão.",
    admin_sensitive_change:
      "Alterações administrativas e fiscais exigem conexão autenticada com o servidor.",
    license_activation:
      "Ativação ou renovação de licença exige conexão online.",
    external_integration:
      "Integrações externas estão suspensas durante o modo offline.",
  };
  throw new Error(messages[op] || "Operação não permitida em modo offline.");
}

async function computePolicyIntegrityHash(
  companyId: string,
  enabled: boolean,
  maxHours: number,
  maxSales: number,
  lastOnlineAt: string,
): Promise<string> {
  const raw = `${companyId}|${enabled}|${maxHours}|${maxSales}|${lastOnlineAt}|NEXAPDV_OFFLINE_V31`;
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function assertClockNotRolledBack(): void {
  const now = Date.now();
  const prev = Number(localStorage.getItem(MONOTONIC_CLOCK_KEY) || 0);
  // Tolera até 5 minutos de ajuste NTP; bloqueia retrocesso manual abusivo do relógio
  if (prev > 0 && now + 5 * 60 * 1000 < prev) {
    throw new Error(
      "Relógio do sistema retrocedido detectado. Conecte-se à internet para revalidar a autorização offline.",
    );
  }
  if (now > prev) {
    localStorage.setItem(MONOTONIC_CLOCK_KEY, String(now));
  }
}

declare global {
  interface Window {
    nexaOffline?: {
      isElectron: boolean;
      getStatus: () => Promise<{ engine: string; terminalId: string; schemaVersion?: number }>;
      setMeta: (key: string, value: any) => Promise<void>;
      getMeta: (key: string) => Promise<any>;
      cacheCatalog: (companyId: string, products: any[], customers: any[]) => Promise<any>;
      getCachedCatalog: (companyId: string) => Promise<{
        products: any[];
        customers: any[];
        lastSyncAt: string | null;
      }>;
      enqueueOperation: (operation: any) => Promise<{ ok: boolean; terminalId: string }>;
      listQueue: (companyId: string) => Promise<OfflineQueueItem[]>;
      updateQueueStatus: (
        clientOperationId: string,
        status: string,
        lastError?: string | null,
      ) => Promise<void>;
    };
  }
}

const IDB_NAME = "nexapdv_offline_idb";
const IDB_STORE = "kv_store";

function openWebIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 2);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(IDB_STORE)) {
        req.result.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGet<T>(key: string, fallback: T): Promise<T> {
  const db = await openWebIdb();
  return new Promise((resolve) => {
    const tx = db.transaction(IDB_STORE, "readonly");
    const req = tx.objectStore(IDB_STORE).get(key);
    req.onsuccess = () => resolve(req.result !== undefined ? req.result : fallback);
    req.onerror = () => resolve(fallback);
  });
}

async function idbSet(key: string, val: any): Promise<void> {
  const db = await openWebIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, "readwrite");
    tx.objectStore(IDB_STORE).put(val, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getOfflineEngineInfo(): Promise<{
  engine: string;
  terminalId: string;
  schemaVersion?: number;
}> {
  if (window.nexaOffline?.isElectron) {
    return window.nexaOffline.getStatus();
  }
  let termId = await idbGet<string>("terminal_id", "");
  if (!termId) {
    termId = `WEB-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    await idbSet("terminal_id", termId);
  }
  return { engine: "indexeddb-web", terminalId: termId, schemaVersion: 2 };
}

export async function refreshOfflineLicenseAndCatalog(): Promise<void> {
  const companyId = await resolveOfflineCompanyId();
  if (!companyId || !navigator.onLine) return;

  const info = await getOfflineEngineInfo();
  const [{ data: comp }, { data: prods }, { data: custs }] = await Promise.all([
    supabase
      .from("companies")
      .select("offline_enabled, offline_max_hours, offline_max_sales")
      .eq("id", companyId)
      .maybeSingle(),
    supabase.from("products").select("*").eq("company_id", companyId).eq("active", true),
    supabase.from("customers").select("*").eq("company_id", companyId),
  ]);

  const nowIso = new Date().toISOString();
  localStorage.setItem(MONOTONIC_CLOCK_KEY, String(Date.now()));

  const enabled = (comp as any)?.offline_enabled ?? true;
  const maxHours = Number((comp as any)?.offline_max_hours ?? 72);
  const maxSales = Number((comp as any)?.offline_max_sales ?? 500);
  const sig = await computePolicyIntegrityHash(companyId, enabled, maxHours, maxSales, nowIso);

  const policy: OfflineLicensePolicy = {
    company_id: companyId,
    offline_enabled: enabled,
    offline_max_hours: maxHours,
    offline_max_sales: maxSales,
    reserved_stock_buffer: 2,
    last_online_at: nowIso,
    policy_signature: sig,
  };

  if (window.nexaOffline?.isElectron) {
    await window.nexaOffline.setMeta(`license_${companyId}`, policy);
    await window.nexaOffline.cacheCatalog(companyId, prods || [], custs || []);
  } else {
    await idbSet(`license_${companyId}`, policy);
    await idbSet(`catalog_${companyId}`, {
      products: prods || [],
      customers: custs || [],
      lastSyncAt: nowIso,
    });
  }

  try {
    await supabase.from("offline_terminals" as any).upsert(
      {
        company_id: companyId,
        terminal_id: info.terminalId,
        local_schema_version: info.schemaVersion || 2,
        last_online_at: nowIso,
        status: "active",
      },
      { onConflict: "company_id,terminal_id" },
    );
  } catch {
    // Ignora falha não bloqueante ao registrar heartbeat do terminal
  }
}

export async function getCachedOfflineCatalog() {
  const companyId = await resolveOfflineCompanyId();
  if (!companyId) return { products: [], customers: [], lastSyncAt: null };

  if (window.nexaOffline?.isElectron) {
    return window.nexaOffline.getCachedCatalog(companyId);
  }
  return idbGet(`catalog_${companyId}`, { products: [], customers: [], lastSyncAt: null });
}

export async function listOfflineQueue(): Promise<OfflineQueueItem[]> {
  const companyId = await resolveOfflineCompanyId();
  if (!companyId) return [];

  if (window.nexaOffline?.isElectron) {
    return window.nexaOffline.listQueue(companyId);
  }
  return idbGet<OfflineQueueItem[]>(`queue_${companyId}`, []);
}

export async function validateOfflineAllowance(): Promise<{
  allowed: boolean;
  reason?: string;
  policy?: OfflineLicensePolicy;
}> {
  const companyId = await resolveOfflineCompanyId();
  if (!companyId) return { allowed: false, reason: "Empresa não identificada." };

  try {
    assertClockNotRolledBack();
  } catch (err: any) {
    return { allowed: false, reason: err.message };
  }

  const policy: OfflineLicensePolicy | null = window.nexaOffline?.isElectron
    ? await window.nexaOffline.getMeta(`license_${companyId}`)
    : await idbGet<OfflineLicensePolicy | null>(`license_${companyId}`, null);

  if (!policy || policy.company_id !== companyId) {
    return {
      allowed: false,
      reason: "Provisionamento inicial online obrigatório. Conecte-se à internet ao menos uma vez.",
    };
  }

  const expectedSig = await computePolicyIntegrityHash(
    policy.company_id,
    policy.offline_enabled,
    policy.offline_max_hours,
    policy.offline_max_sales,
    policy.last_online_at,
  );
  if (policy.policy_signature && policy.policy_signature !== expectedSig) {
    return {
      allowed: false,
      reason: "Assinatura da licença offline inválida ou adulterada. Revalide online.",
    };
  }

  if (!policy.offline_enabled) {
    return {
      allowed: false,
      reason: "O modo offline não está habilitado no plano desta empresa.",
    };
  }

  const hoursOffline = (Date.now() - new Date(policy.last_online_at).getTime()) / (1000 * 60 * 60);
  if (hoursOffline > policy.offline_max_hours) {
    return {
      allowed: false,
      reason: `Prazo máximo de ${policy.offline_max_hours}h offline expirado. Vendas já registradas permanecem preservadas; conecte-se para renovar.`,
    };
  }

  const queue = await listOfflineQueue();
  const pendingCount = queue.filter((q) =>
    ["pending", "temp_failure", "error"].includes(q.status),
  ).length;
  if (pendingCount >= policy.offline_max_sales) {
    return {
      allowed: false,
      reason: `Limite de ${policy.offline_max_sales} operações offline pendentes atingido.`,
    };
  }

  return { allowed: true, policy };
}

export async function enqueueOfflineSale(salePayload: any): Promise<{
  clientOperationId: string;
  terminalId: string;
}> {
  const companyId = await resolveOfflineCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const allowance = await validateOfflineAllowance();
  if (!allowance.allowed) {
    throw new Error(allowance.reason || "Operação offline bloqueada pela política da empresa.");
  }

  // Bloqueia confirmação automática de Pix ou emissão fiscal sem contingência no modo offline
  const rawMethod = String(salePayload.payment_method || "").toLowerCase();
  if (rawMethod === "pix_auto" || salePayload.auto_confirm_pix === true) {
    assertOperationAllowedOffline("pix_auto_confirm");
  }
  if (salePayload.emit_fiscal === true) {
    assertOperationAllowedOffline("fiscal_emission_no_contingency");
  }

  // Identificador permanente gerado antes da primeira tentativa
  const clientOperationId = salePayload.client_operation_id || crypto.randomUUID();
  const info = await getOfflineEngineInfo();
  const enrichedPayload = {
    ...salePayload,
    company_id: companyId,
    terminal_id: info.terminalId,
    client_operation_id: clientOperationId,
    offline_created_at: salePayload.offline_created_at || new Date().toISOString(),
  };

  if (window.nexaOffline?.isElectron) {
    const res = await window.nexaOffline.enqueueOperation({
      client_operation_id: clientOperationId,
      company_id: companyId,
      operation_type: "sale",
      payload: enrichedPayload,
    });
    return { clientOperationId, terminalId: res.terminalId };
  }

  const queue = await listOfflineQueue();
  if (!queue.some((q) => q.client_operation_id === clientOperationId)) {
    queue.push({
      client_operation_id: clientOperationId,
      company_id: companyId,
      terminal_id: info.terminalId,
      operation_type: "sale",
      payload: enrichedPayload,
      status: "pending",
      attempts: 0,
      next_retry_at: null,
      last_error: null,
      created_at: new Date().toISOString(),
      synced_at: null,
    });
    await idbSet(`queue_${companyId}`, queue);
  }
  return { clientOperationId, terminalId: info.terminalId };
}
async function markQueueItem(
  companyId: string,
  clientOperationId: string,
  status: OfflineQueueStatus,
  lastError: string | null = null,
  incrementAttempt = true,
) {
  if (window.nexaOffline?.isElectron) {
    await window.nexaOffline.updateQueueStatus(clientOperationId, status, lastError);
    return;
  }
  const queue = await listOfflineQueue();
  const updated = queue.map((item) => {
    if (item.client_operation_id !== clientOperationId) return item;
    const nextAttempts = incrementAttempt ? item.attempts + 1 : item.attempts;
    const backoffMs = Math.min(30 * 60 * 1000, Math.pow(2, nextAttempts) * 5000);
    return {
      ...item,
      status,
      attempts: nextAttempts,
      next_retry_at:
        status === "temp_failure" ? new Date(Date.now() + backoffMs).toISOString() : null,
      last_error: lastError,
      synced_at:
        status === "synced" || status === "duplicate_ignored"
          ? new Date().toISOString()
          : item.synced_at,
    };
  });
  await idbSet(`queue_${companyId}`, updated);
}

let syncInProgress = false;

export async function syncPendingOfflineOperations(forceManual = false): Promise<{
  synced: number;
  duplicates: number;
  conflicts: number;
  failed: number;
}> {
  if (!navigator.onLine || syncInProgress) {
    return { synced: 0, duplicates: 0, conflicts: 0, failed: 0 };
  }

  const companyId = await resolveOfflineCompanyId();
  if (!companyId) return { synced: 0, duplicates: 0, conflicts: 0, failed: 0 };

  syncInProgress = true;
  let synced = 0;
  let duplicates = 0;
  let conflicts = 0;
  let failed = 0;

  try {
    const queue = await listOfflineQueue();
    const nowMs = Date.now();
    const eligible = queue.filter((q) => {
      if (!["pending", "temp_failure", "error"].includes(q.status)) return false;
      if (!forceManual && q.next_retry_at && new Date(q.next_retry_at).getTime() > nowMs) {
        return false;
      }
      return true;
    });

    for (const op of eligible) {
      await markQueueItem(companyId, op.client_operation_id, "syncing", null, false);

      try {
        // 1. Prevenção de duplicidade pelo mesmo identificador permanente
        const { data: existingSale } = await supabase
          .from("sales")
          .select("id")
          .eq("company_id", companyId)
          .eq("client_operation_id" as any, op.client_operation_id)
          .maybeSingle();

        if (existingSale) {
          await markQueueItem(companyId, op.client_operation_id, "duplicate_ignored");
          duplicates++;
          continue;
        }

        // 2. Avalia divergência de estoque sem sobrescrever o estoque central com dado antigo
        const items: any[] = op.payload?.items || [];
        const conflictItems: Array<{
          product_id: string;
          product_name: string;
          central_stock: number;
          sold_qty: number;
        }> = [];

        for (const item of items) {
          if (!item.product_id) continue;
          const { data: prod } = await supabase
            .from("products")
            .select("id, name, stock")
            .eq("id", item.product_id)
            .maybeSingle();

          const centralStock = Number((prod as any)?.stock ?? 0);
          const soldQty = Number(item.quantity || 1);
          if (prod && centralStock < soldQty) {
            conflictItems.push({
              product_id: prod.id,
              product_name: prod.name,
              central_stock: centralStock,
              sold_qty: soldQty,
            });
          }
        }

        // 3. Registra venda no servidor com o mesmo client_operation_id (idempotência transacional)
        const paymentsList =
          Array.isArray(op.payload.payments) && op.payload.payments.length > 0
            ? op.payload.payments
            : [
                {
                  method: op.payload.payment_method || "dinheiro",
                  amount: Number(op.payload.total || 0),
                },
              ];

        const checkoutRes = await checkoutSaleV2({
          items: items.map((it) => ({
            id: it.product_id,
            qty: Number(it.quantity || 1),
            price: Number(it.unit_price || 0),
          })),
          payments: paymentsList,
          discount: Number(op.payload.discount || 0),
          surcharge: Number(op.payload.surcharge || 0),
          delivery_fee: Number(op.payload.delivery_fee || 0),
          service_fee: Number(op.payload.service_fee || 0),
          idempotency_key: op.client_operation_id,
          customer_name: op.payload.customer_name || "",
          customer_address: op.payload.customer_address || "",
          customer_phone: op.payload.customer_phone || "",
        });

        const saleId = checkoutRes?.sale_id || null;
        if (saleId) {
          await supabase
            .from("sales")
            .update({
              client_operation_id: op.client_operation_id,
              synced_from_offline: true,
              offline_terminal_id: op.terminal_id,
              offline_created_at: op.payload.offline_created_at || op.created_at,
            } as any)
            .eq("id", saleId);
        }

        // Registra divergências de estoque para reconciliação auditada
        for (const cItem of conflictItems) {
          await supabase.rpc("record_offline_stock_divergence" as any, {
            p_company_id: companyId,
            p_terminal_id: op.terminal_id,
            p_client_operation_id: op.client_operation_id,
            p_sale_id: saleId,
            p_product_id: cItem.product_id,
            p_product_name: cItem.product_name,
            p_expected_local_stock: null,
            p_central_stock: cItem.central_stock,
            p_sold_qty: cItem.sold_qty,
          });
        }

        const hasConflict = conflictItems.length > 0;
        const finalStatus: OfflineQueueStatus = hasConflict ? "conflict" : "synced";
        const conflictSummary = hasConflict
          ? conflictItems
              .map((c) => `${c.product_name}: central (${c.central_stock}) < vendido (${c.sold_qty})`)
              .join(" | ")
          : null;

        await supabase.from("offline_sync_logs" as any).insert({
          company_id: companyId,
          terminal_id: op.terminal_id,
          client_operation_id: op.client_operation_id,
          operation_type: "sale",
          status: hasConflict ? "conflict_stock" : "synced",
          payload: op.payload,
          conflict_details: conflictSummary,
          resolution_status: hasConflict ? "pending_review" : "resolved",
        });

        // Somente marca como sincronizado após confirmação persistente no servidor
        await markQueueItem(companyId, op.client_operation_id, finalStatus, conflictSummary);
        if (hasConflict) conflicts++;
        else synced++;
      } catch (err: any) {
        const nextAttempts = op.attempts + 1;
        const status: OfflineQueueStatus = nextAttempts >= 8 ? "manual_review" : "temp_failure";
        await markQueueItem(
          companyId,
          op.client_operation_id,
          status,
          err?.message || "Falha temporária de rede",
        );
        failed++;
      }
    }

    await refreshOfflineLicenseAndCatalog();
  } finally {
    syncInProgress = false;
  }

  return { synced, duplicates, conflicts, failed };
}