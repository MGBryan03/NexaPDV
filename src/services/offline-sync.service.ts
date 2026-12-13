import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import type { AdvancedPaymentMethod, PaymentSplitItem } from "@/repositories/payments.repository";
import { checkoutSaleV2 } from "@/services/payments.service";

const CACHED_COMPANY_KEY = "nexapdv_cached_company_id";
const CACHED_USER_KEY = "nexapdv_cached_user_id";
const MONOTONIC_CLOCK_KEY = "nexapdv_last_known_epoch_ms";

// Teto máximo aceitável de exposição a revogação não propagada enquanto offline: 24 horas
export const HARD_MAX_OFFLINE_RISK_HOURS = 24;

export async function resolveOfflineCompanyId(): Promise<string | null> {
  try {
    const id = await getCurrentCompanyId();
    if (id && typeof id === "string" && id.trim().length > 0) {
      localStorage.setItem(CACHED_COMPANY_KEY, id);
      return id;
    }
  } catch {
    // Sem rede: utiliza o ID provisionado localmente
  }
  const cached = localStorage.getItem(CACHED_COMPANY_KEY);
  return cached && cached.trim().length > 0 ? cached : null;
}

export async function resolveOfflineUserId(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    const uid = data?.session?.user?.id;
    if (uid) {
      localStorage.setItem(CACHED_USER_KEY, uid);
      return uid;
    }
  } catch {
    // Sem rede: utiliza o usuário vinculado localmente
  }
  const cached = localStorage.getItem(CACHED_USER_KEY);
  return cached && cached.trim().length > 0 ? cached : null;
}

export function clearOfflineCompanyCache(): void {
  localStorage.removeItem(CACHED_COMPANY_KEY);
  localStorage.removeItem(CACHED_USER_KEY);
}

export interface SignedOfflinePermissions {
  can_sell: boolean;
  can_apply_discount: boolean;
  max_discount_percent: number;
  can_view_costs: boolean;
  fiscal_contingency_allowed: boolean;
}

export interface SignedOfflineLimits {
  max_offline_hours: number;
  hard_risk_cap_hours: number;
  max_offline_sales: number;
  max_single_sale_amount: number;
  max_cumulative_offline_amount: number;
  reserved_stock_buffer: number;
}

export interface SignedOfflineTokenPayload {
  v: number;
  kid: string;
  jti: string;
  company_id: string;
  user_id: string;
  role_slug: string;
  terminal_id: string;
  offline_enabled: boolean;
  permissions: SignedOfflinePermissions;
  limits: SignedOfflineLimits;
  issued_at: string;
  expires_at: string;
}

export interface OfflineLicensePolicy {
  company_id: string;
  user_id: string;
  terminal_id: string;
  offline_enabled: boolean;
  offline_max_hours: number;
  offline_max_sales: number;
  reserved_stock_buffer: number;
  last_online_at: string;
  expires_at: string;
  signed_token: {
    payload: SignedOfflineTokenPayload;
    signature: string;
  };
  public_key: {
    kid: string;
    jwk: JsonWebKey;
  };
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

export interface OfflineSaleItemPayload {
  product_id: string;
  variant_id?: string | null;
  name?: string;
  quantity?: number;
  unit_price?: number;
  subtotal?: number;
}

export interface OfflineSalePayload {
  client_operation_id?: string;
  company_id?: string;
  terminal_id?: string;
  operator_id?: string;
  offline_auth_jti?: string;
  offline_created_at?: string;
  total?: number;
  subtotal?: number;
  discount?: number;
  surcharge?: number;
  delivery_fee?: number;
  service_fee?: number;
  split_people?: number;
  allow_partial?: boolean;
  /** Sessão de caixa original da venda offline (38.5/38.18). */
  cash_session_id?: string | null;
  payment_method?: string;
  payments?: PaymentSplitItem[];
  customer_name?: string | null;
  customer_address?: string | null;
  customer_phone?: string | null;
  notes?: string;
  auto_confirm_pix?: boolean;
  emit_fiscal?: boolean;
  items?: OfflineSaleItemPayload[];
}

export interface OfflineCachedCatalog {
  products: Tables<"products">[];
  customers: Tables<"customers">[];
  lastSyncAt: string | null;
}

export interface OfflineEnqueueOperation {
  client_operation_id: string;
  company_id: string;
  operation_type: "sale";
  payload: OfflineSalePayload;
}

export interface OfflineQueueItem {
  client_operation_id: string;
  company_id: string;
  terminal_id: string;
  operator_id?: string | null;
  offline_auth_jti?: string | null;
  operation_type: "sale";
  payload: OfflineSalePayload;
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
    license_activation: "Ativação ou renovação de licença exige conexão online.",
    external_integration: "Integrações externas estão suspensas durante o modo offline.",
  };
  throw new Error(messages[op] || "Operação não permitida em modo offline.");
}

function fromBase64Url(b64url: string): Uint8Array<ArrayBuffer> {
  const b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function canonicalPayloadString(payload: Record<string, unknown>): string {
  const sortValue = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sortValue);
    if (v && typeof v === "object") {
      const sorted: Record<string, unknown> = {};
      for (const k of Object.keys(v as Record<string, unknown>).sort()) {
        sorted[k] = sortValue((v as Record<string, unknown>)[k]);
      }
      return sorted;
    }
    return v;
  };
  return JSON.stringify(sortValue(payload));
}

export async function verifySignedOfflineToken(
  token: { payload: SignedOfflineTokenPayload; signature: string },
  publicKeyJwk: JsonWebKey,
): Promise<boolean> {
  try {
    if (!token?.payload || !token?.signature || !publicKeyJwk) return false;
    if (publicKeyJwk.kty !== "EC" || publicKeyJwk.crv !== "P-256" || publicKeyJwk.d) {
      return false;
    }
    const cryptoKey = await crypto.subtle.importKey(
      "jwk",
      publicKeyJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    const data = new TextEncoder().encode(
      canonicalPayloadString(token.payload as unknown as Record<string, unknown>),
    );
    const sigBytes = fromBase64Url(token.signature);
    return await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      cryptoKey,
      sigBytes,
      data,
    );
  } catch {
    return false;
  }
}

function assertClockNotRolledBack(): void {
  const now = Date.now();
  const prev = Number(localStorage.getItem(MONOTONIC_CLOCK_KEY) || 0);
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
      setMeta: (key: string, value: unknown) => Promise<void>;
      getMeta: <T = unknown>(key: string) => Promise<T>;
      cacheCatalog: (
        companyId: string,
        products: Tables<"products">[],
        customers: Tables<"customers">[],
      ) => Promise<unknown>;
      getCachedCatalog: (companyId: string) => Promise<OfflineCachedCatalog>;
      enqueueOperation: (
        operation: OfflineEnqueueOperation,
      ) => Promise<{ ok: boolean; terminalId: string }>;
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

async function idbSet(key: string, val: unknown): Promise<void> {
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
  const userId = await resolveOfflineUserId();
  if (!companyId || !userId || !navigator.onLine) return;

  const info = await getOfflineEngineInfo();
  const [{ data: authResp, error: authErr }, { data: prods }, { data: custs }] = await Promise.all([
    supabase.functions.invoke("nexapdv-offline-auth", {
      body: { terminal_id: info.terminalId },
    }),
    supabase.from("products").select("*").eq("company_id", companyId).eq("active", true),
    supabase.from("customers").select("*").eq("company_id", companyId),
  ]);

  const nowIso = new Date().toISOString();
  localStorage.setItem(MONOTONIC_CLOCK_KEY, String(Date.now()));

  if (!authErr && authResp?.ok && authResp?.token && authResp?.public_key?.jwk) {
    const isValid = await verifySignedOfflineToken(authResp.token, authResp.public_key.jwk);
    if (isValid) {
      const payload = authResp.token.payload as SignedOfflineTokenPayload;
      const policy: OfflineLicensePolicy = {
        company_id: payload.company_id,
        user_id: payload.user_id,
        terminal_id: payload.terminal_id,
        offline_enabled: payload.offline_enabled,
        offline_max_hours: payload.limits.max_offline_hours,
        offline_max_sales: payload.limits.max_offline_sales,
        reserved_stock_buffer: payload.limits.reserved_stock_buffer,
        last_online_at: payload.issued_at,
        expires_at: payload.expires_at,
        signed_token: authResp.token,
        public_key: authResp.public_key,
      };
      if (window.nexaOffline?.isElectron) {
        await window.nexaOffline.setMeta(`license_${companyId}`, policy);
      } else {
        await idbSet(`license_${companyId}`, policy);
      }
    }
  }

  if (window.nexaOffline?.isElectron) {
    await window.nexaOffline.cacheCatalog(companyId, prods || [], custs || []);
  } else {
    await idbSet(`catalog_${companyId}`, {
      products: prods || [],
      customers: custs || [],
      lastSyncAt: nowIso,
    });
  }
}

export async function getCachedOfflineCatalog() {
  const companyId = await resolveOfflineCompanyId();
  if (!companyId) return { products: [], customers: [], lastSyncAt: null };

  if (window.nexaOffline?.isElectron) {
    return window.nexaOffline.getCachedCatalog(companyId);
  }
  return idbGet<OfflineCachedCatalog>(`catalog_${companyId}`, {
    products: [],
    customers: [],
    lastSyncAt: null,
  });
}

export async function listOfflineQueue(): Promise<OfflineQueueItem[]> {
  const companyId = await resolveOfflineCompanyId();
  if (!companyId) return [];

  if (window.nexaOffline?.isElectron) {
    return window.nexaOffline.listQueue(companyId);
  }
  return idbGet<OfflineQueueItem[]>(`queue_${companyId}`, []);
}

export async function validateOfflineAllowance(operationContext?: {
  saleAmount?: number;
  discountPercent?: number;
}): Promise<{
  allowed: boolean;
  reason?: string;
  policy?: OfflineLicensePolicy;
}> {
  const companyId = await resolveOfflineCompanyId();
  if (!companyId) return { allowed: false, reason: "Empresa não identificada." };

  const activeUserId = await resolveOfflineUserId();
  if (!activeUserId) {
    return {
      allowed: false,
      reason: "Operador não identificado. Autentique-se online antes de operar offline.",
    };
  }

  try {
    assertClockNotRolledBack();
  } catch (err) {
    return { allowed: false, reason: (err as { message?: string }).message };
  }

  const info = await getOfflineEngineInfo();
  const policy: OfflineLicensePolicy | null = window.nexaOffline?.isElectron
    ? await window.nexaOffline.getMeta<OfflineLicensePolicy | null>(`license_${companyId}`)
    : await idbGet<OfflineLicensePolicy | null>(`license_${companyId}`, null);

  if (!policy?.signed_token || !policy?.public_key?.jwk) {
    return {
      allowed: false,
      reason:
        "Autorização offline assinada pelo servidor ausente. Conecte-se à internet para provisionar este terminal.",
    };
  }

  const validSig = await verifySignedOfflineToken(policy.signed_token, policy.public_key.jwk);
  if (!validSig) {
    return {
      allowed: false,
      reason:
        "Assinatura criptográfica da autorização offline inválida ou adulterada. Revalide online.",
    };
  }

  const payload = policy.signed_token.payload;

  if (payload.company_id !== companyId) {
    return { allowed: false, reason: "Autorização offline pertence a outra empresa." };
  }
  if (payload.user_id !== activeUserId) {
    return {
      allowed: false,
      reason:
        "Autorização offline emitida para outro operador. Conecte-se à internet para emitir autorização para seu usuário.",
    };
  }
  if (payload.terminal_id !== info.terminalId) {
    return {
      allowed: false,
      reason: "Autorização offline vinculada a outro terminal. Revalide este equipamento online.",
    };
  }

  if (!payload.offline_enabled || !payload.permissions?.can_sell) {
    return {
      allowed: false,
      reason: "Seu usuário ou plano não possui permissão para operar vendas offline.",
    };
  }

  const nowMs = Date.now();
  const issuedMs = Date.parse(payload.issued_at);
  const expiresMs = Date.parse(payload.expires_at);
  if (!Number.isFinite(issuedMs) || !Number.isFinite(expiresMs) || expiresMs <= issuedMs) {
    return { allowed: false, reason: "Janela temporal da autorização offline inválida." };
  }
  const tokenSpanHours = (expiresMs - issuedMs) / 3600_000;
  const elapsedHours = (nowMs - issuedMs) / 3600_000;
  if (
    nowMs > expiresMs ||
    tokenSpanHours > HARD_MAX_OFFLINE_RISK_HOURS + 0.05 ||
    elapsedHours > HARD_MAX_OFFLINE_RISK_HOURS
  ) {
    return {
      allowed: false,
      reason: `Prazo máximo de autorização offline (${HARD_MAX_OFFLINE_RISK_HOURS}h) expirado. Conecte-se à internet para renovar a autorização.`,
    };
  }

  const queue = await listOfflineQueue();
  const pendingItems = queue.filter((q) => ["pending", "temp_failure", "error"].includes(q.status));
  if (pendingItems.length >= payload.limits.max_offline_sales) {
    return {
      allowed: false,
      reason: `Limite de ${payload.limits.max_offline_sales} operações offline pendentes atingido.`,
    };
  }

  if (operationContext?.discountPercent !== undefined && operationContext.discountPercent > 0) {
    if (!payload.permissions.can_apply_discount) {
      return {
        allowed: false,
        reason: "Seu perfil não possui permissão offline para aplicar descontos.",
      };
    }
    if (operationContext.discountPercent > payload.permissions.max_discount_percent) {
      return {
        allowed: false,
        reason: `Desconto de ${operationContext.discountPercent}% excede o limite offline autorizado (${payload.permissions.max_discount_percent}%).`,
      };
    }
  }

  if (operationContext?.saleAmount !== undefined) {
    if (operationContext.saleAmount > payload.limits.max_single_sale_amount) {
      return {
        allowed: false,
        reason: `Valor da venda excede o limite unitário offline autorizado (R$ ${payload.limits.max_single_sale_amount.toFixed(2)}).`,
      };
    }
    const currentCumulative = pendingItems.reduce(
      (acc, item) => acc + Number(item.payload?.total || 0),
      0,
    );
    if (
      currentCumulative + operationContext.saleAmount >
      payload.limits.max_cumulative_offline_amount
    ) {
      return {
        allowed: false,
        reason: `Volume acumulado offline excede o limite autorizado (R$ ${payload.limits.max_cumulative_offline_amount.toFixed(2)}). Conecte-se para sincronizar.`,
      };
    }
  }

  return { allowed: true, policy };
}

export async function enqueueOfflineSale(salePayload: OfflineSalePayload): Promise<{
  clientOperationId: string;
  terminalId: string;
}> {
  const companyId = await resolveOfflineCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const saleTotal = Number(salePayload.total || 0);
  const subtotal = Number(salePayload.subtotal || saleTotal + Number(salePayload.discount || 0));
  const discountPct =
    subtotal > 0 && Number(salePayload.discount || 0) > 0
      ? (Number(salePayload.discount) / subtotal) * 100
      : 0;

  const allowance = await validateOfflineAllowance({
    saleAmount: saleTotal,
    discountPercent: discountPct,
  });
  if (!allowance.allowed || !allowance.policy) {
    throw new Error(allowance.reason || "Operação offline bloqueada pela política da empresa.");
  }

  const rawMethod = String(salePayload.payment_method || "").toLowerCase();
  if (rawMethod === "pix_auto" || salePayload.auto_confirm_pix === true) {
    assertOperationAllowedOffline("pix_auto_confirm");
  }
  if (salePayload.emit_fiscal === true) {
    assertOperationAllowedOffline("fiscal_emission_no_contingency");
  }

  const clientOperationId = salePayload.client_operation_id || crypto.randomUUID();
  const info = await getOfflineEngineInfo();
  const authJti = allowance.policy.signed_token.payload.jti;
  const enrichedPayload = {
    ...salePayload,
    company_id: companyId,
    terminal_id: info.terminalId,
    operator_id: allowance.policy.user_id,
    offline_auth_jti: authJti,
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
      operator_id: allowance.policy.user_id,
      offline_auth_jti: authJti,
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
        const { data: existingSale, error: existingError } = await supabase
          .from("sales")
          .select("id")
          .eq("company_id", companyId)
          .eq("client_operation_id", op.client_operation_id)
          .maybeSingle();
        if (existingError) throw existingError;

        if (existingSale) {
          await markQueueItem(companyId, op.client_operation_id, "duplicate_ignored");
          duplicates++;
          continue;
        }

        // 2. Registra a venda no servidor com o mesmo client_operation_id.
        // A baixa passa pelo núcleo na mesma transação (38.2/38.4): como a
        // venda já aconteceu fisicamente, acima do disponível ela não é
        // rejeitada nem truncada — a divergência quantificada é gravada no
        // ledger e em offline_stock_divergences pelo próprio checkout.
        const items: OfflineSaleItemPayload[] = op.payload?.items || [];
        const paymentsList =
          Array.isArray(op.payload.payments) && op.payload.payments.length > 0
            ? op.payload.payments
            : [
                {
                  method: (op.payload.payment_method || "dinheiro") as AdvancedPaymentMethod,
                  amount: Number(op.payload.total || 0),
                },
              ];

        const checkoutResult = await checkoutSaleV2({
          items: items.map((it) => ({
            id: it.product_id,
            variant_id: it.variant_id || null,
            qty: Number(it.quantity || 1),
            price: Number(it.unit_price || 0),
          })),
          payments: paymentsList,
          discount: Number(op.payload.discount || 0),
          surcharge: Number(op.payload.surcharge || 0),
          delivery_fee: Number(op.payload.delivery_fee || 0),
          service_fee: Number(op.payload.service_fee || 0),
          split_people: Number(op.payload.split_people || 1),
          allow_partial: Boolean(op.payload.allow_partial),
          customer_name: op.payload.customer_name || "",
          customer_address: op.payload.customer_address || "",
          customer_phone: op.payload.customer_phone || "",
          // Mesmo identificador permanente da tentativa online (38.6): se a
          // venda já foi registrada, o servidor devolve o replay.
          client_operation_id: op.client_operation_id,
          cash_session_id: op.payload.cash_session_id || null,
          terminal_id: op.terminal_id,
          offline_terminal_id: op.terminal_id,
          offline_created_at: op.payload.offline_created_at || op.created_at,
          offline_auth_jti: op.offline_auth_jti || op.payload.offline_auth_jti || null,
        });
        if (checkoutResult.idempotent_replay) {
          await markQueueItem(companyId, op.client_operation_id, "duplicate_ignored");
          duplicates++;
          continue;
        }

        // 3. Divergências registradas na transação definem o conflito.
        const { data: divergences, error: divergenceError } = await supabase
          .from("offline_stock_divergences")
          .select("product_name, central_stock_at_sync, sold_offline_qty")
          .eq("company_id", companyId)
          .eq("client_operation_id", op.client_operation_id)
          .eq("resolution_status", "pending_review");
        if (divergenceError) throw divergenceError;

        const conflictItems = divergences || [];
        const hasConflict = conflictItems.length > 0;
        const finalStatus: OfflineQueueStatus = hasConflict ? "conflict" : "synced";
        const conflictSummary = hasConflict
          ? conflictItems
              .map(
                (c) =>
                  `${c.product_name}: central (${c.central_stock_at_sync}) < vendido offline (${c.sold_offline_qty})`,
              )
              .join(" | ")
          : null;

        const { error: logError } = await supabase.from("offline_sync_logs").insert({
          company_id: companyId,
          terminal_id: op.terminal_id,
          client_operation_id: op.client_operation_id,
          operation_type: "sale",
          status: hasConflict ? "conflict_stock" : "synced",
          payload: op.payload as unknown as NonNullable<Json>,
          conflict_details: conflictSummary,
          resolution_status: hasConflict ? "pending_review" : "resolved",
        });
        if (logError) throw logError;

        // Somente marca como sincronizado após confirmação persistente no servidor
        await markQueueItem(companyId, op.client_operation_id, finalStatus, conflictSummary);
        if (hasConflict) conflicts++;
        else synced++;
      } catch (err) {
        const nextAttempts = op.attempts + 1;
        const status: OfflineQueueStatus = nextAttempts >= 8 ? "manual_review" : "temp_failure";
        await markQueueItem(
          companyId,
          op.client_operation_id,
          status,
          (err as { message?: string } | null)?.message || "Falha temporária de rede",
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
