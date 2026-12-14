import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import type { Json, Tables } from "@/integrations/supabase/types";
import type { AdvancedPaymentMethod, PaymentSplitItem } from "@/repositories/payments.repository";
import { checkoutSaleV2 } from "@/services/payments.service";
import {
  canRecoverSyncingItem,
  createSyncLease,
  evaluateOfflineStock,
  isEligibleForOfflineSync,
  normalizeOfflinePayment,
  offlineLimitsUsage,
  validateCachedCashSession,
  type OfflineSyncLease,
} from "@/lib/offline-rules";

export type { OfflineSyncLease };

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
  /**
   * Estado honesto do pagamento offline (38.18): registro manual do
   * operador, pendente de conferência — nunca confirmação de provedor.
   */
  payment_confirmation?: "manual_pending_review";
  /** Documento fiscal não é emitido offline; fica pendente para online. */
  fiscal_emission?: "pending_online";
  items?: OfflineSaleItemPayload[];
}

export interface OfflineCachedCatalog {
  products: Tables<"products">[];
  customers: Tables<"customers">[];
  /** Variações/códigos extras quando o cache os conhece (web e meta Electron). */
  variants?: Tables<"product_variants">[];
  barcodes?: Tables<"product_barcodes">[];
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
  /**
   * Lease de sincronização (38.18), persistido na fila web/IndexedDB.
   * A ponte Electron atual (`updateQueueStatus`) não aceita metadados,
   * então no desktop o lease NÃO é persistido — ver `claimQueueItem`.
   */
  sync_lease?: OfflineSyncLease | null;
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

/**
 * Identidade deste processo/aba para o lease de sincronização. Outra aba
 * ou janela tem outro dono: lease vigente dela nunca é roubado.
 */
const SYNC_OWNER_ID =
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `owner-${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Metadados locais (licença, variações, sessão em cache) nos dois motores. */
async function setOfflineMeta(key: string, value: unknown): Promise<void> {
  if (window.nexaOffline?.isElectron) {
    await window.nexaOffline.setMeta(key, value);
  } else {
    await idbSet(key, value);
  }
}

async function getOfflineMeta<T>(key: string, fallback: T): Promise<T> {
  if (window.nexaOffline?.isElectron) {
    const value = await window.nexaOffline.getMeta<T | null>(key);
    return value ?? fallback;
  }
  return idbGet<T>(key, fallback);
}

/**
 * Serializa mutações da fila web entre abas do mesmo navegador (Web Locks),
 * para claim/enfileiramento não se sobrescreverem no read-modify-write do
 * array em IndexedDB. Sem Web Locks, executa direto — o lease com dono e a
 * idempotência no servidor continuam protegendo a duplicidade. No Electron
 * a ponte não expõe trava nem metadados de lease (limitação documentada em
 * `claimQueueItem`); presume-se um único processo desktop por terminal.
 */
async function withWebQueueLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  if (!window.nexaOffline?.isElectron && locks?.request) {
    return locks.request("nexapdv-offline-queue", fn);
  }
  return fn();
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
  const [
    { data: authResp, error: authErr },
    { data: prods, error: prodsError },
    { data: custs, error: custsError },
    { data: variants, error: variantsError },
    { data: barcodes, error: barcodesError },
  ] = await Promise.all([
    supabase.functions.invoke("nexapdv-offline-auth", {
      body: { terminal_id: info.terminalId },
    }),
    supabase.from("products").select("*").eq("company_id", companyId).eq("active", true),
    supabase.from("customers").select("*").eq("company_id", companyId),
    supabase.from("product_variants").select("*").eq("company_id", companyId).eq("active", true),
    supabase.from("product_barcodes").select("*").eq("company_id", companyId),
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
      await setOfflineMeta(`license_${companyId}`, policy);
    }
  }

  // Catálogo em cache só é sobrescrito com leitura online confirmada:
  // erro de rede nunca apaga a referência offline anterior com lista vazia.
  if (!prodsError && !custsError) {
    if (window.nexaOffline?.isElectron) {
      await window.nexaOffline.cacheCatalog(companyId, prods || [], custs || []);
    } else {
      await idbSet(`catalog_${companyId}`, {
        products: prods || [],
        customers: custs || [],
        variants: variantsError ? undefined : variants || [],
        barcodes: barcodesError ? undefined : barcodes || [],
        lastSyncAt: nowIso,
      } satisfies OfflineCachedCatalog);
    }
    // A ponte Electron só recebe produtos/clientes em `cacheCatalog`;
    // variações/códigos vão pela meta genérica nos dois motores.
    if (!variantsError) {
      await setOfflineMeta(`catalog_variants_${companyId}`, variants || []);
    }
    if (!barcodesError) {
      await setOfflineMeta(`catalog_barcodes_${companyId}`, barcodes || []);
    }
    await setOfflineMeta(`catalog_last_sync_${companyId}`, nowIso);
  }
}

/**
 * Atualiza o catálogo em cache a partir de dados online já carregados
 * (ex.: produtos do PDV), mantendo a referência offline fresca sem nova
 * consulta. Nunca grava lista vazia por cima de um cache existente.
 */
export async function updateOfflineCatalogCache(catalog: {
  products: Tables<"products">[];
  variants?: Tables<"product_variants">[];
  barcodes?: Tables<"product_barcodes">[];
}): Promise<void> {
  const companyId = await resolveOfflineCompanyId();
  if (!companyId || !catalog.products.length) return;
  const nowIso = new Date().toISOString();
  if (window.nexaOffline?.isElectron) {
    const current = await window.nexaOffline.getCachedCatalog(companyId);
    await window.nexaOffline.cacheCatalog(companyId, catalog.products, current?.customers || []);
  } else {
    const current = await idbGet<OfflineCachedCatalog>(`catalog_${companyId}`, {
      products: [],
      customers: [],
      lastSyncAt: null,
    });
    await idbSet(`catalog_${companyId}`, {
      ...current,
      products: catalog.products,
      variants: catalog.variants ?? current.variants,
      barcodes: catalog.barcodes ?? current.barcodes,
      lastSyncAt: nowIso,
    } satisfies OfflineCachedCatalog);
  }
  if (catalog.variants) {
    await setOfflineMeta(`catalog_variants_${companyId}`, catalog.variants);
  }
  if (catalog.barcodes) {
    await setOfflineMeta(`catalog_barcodes_${companyId}`, catalog.barcodes);
  }
  await setOfflineMeta(`catalog_last_sync_${companyId}`, nowIso);
}

export async function getCachedOfflineCatalog(): Promise<OfflineCachedCatalog> {
  const companyId = await resolveOfflineCompanyId();
  if (!companyId) return { products: [], customers: [], lastSyncAt: null };

  const base: OfflineCachedCatalog = window.nexaOffline?.isElectron
    ? await window.nexaOffline.getCachedCatalog(companyId)
    : await idbGet<OfflineCachedCatalog>(`catalog_${companyId}`, {
        products: [],
        customers: [],
        lastSyncAt: null,
      });
  const [variants, barcodes, lastSyncAt] = await Promise.all([
    base.variants
      ? Promise.resolve(base.variants)
      : getOfflineMeta<Tables<"product_variants">[]>(`catalog_variants_${companyId}`, []),
    base.barcodes
      ? Promise.resolve(base.barcodes)
      : getOfflineMeta<Tables<"product_barcodes">[]>(`catalog_barcodes_${companyId}`, []),
    base.lastSyncAt
      ? Promise.resolve(base.lastSyncAt)
      : getOfflineMeta<string | null>(`catalog_last_sync_${companyId}`, null),
  ]);
  return {
    products: base.products || [],
    customers: base.customers || [],
    variants,
    barcodes,
    lastSyncAt,
  };
}

export type CachedCashSession = Tables<"cash_sessions"> & { cached_at: string };

/**
 * Guarda a sessão de caixa aberta do próprio operador, confirmada online,
 * para o PDV continuar offline. `null` (caixa fechado confirmado online)
 * apaga o cache — sessão fechada nunca é ressuscitada.
 */
export async function cacheOwnCashSession(session: Tables<"cash_sessions"> | null): Promise<void> {
  const companyId = await resolveOfflineCompanyId();
  const userId = await resolveOfflineUserId();
  if (!companyId || !userId) return;
  const key = `cash_session_${companyId}_${userId}`;
  if (!session || session.company_id !== companyId || session.user_id !== userId) {
    await setOfflineMeta(key, null);
    return;
  }
  await setOfflineMeta(key, { ...session, cached_at: new Date().toISOString() });
}

/**
 * Sessão em cache válida para uso offline (mesma empresa/operador, aberta
 * no último registro, recente). Sem cache válido retorna `null`: o PDV
 * bloqueia com mensagem clara em vez de inventar ou emprestar sessão.
 */
export async function getCachedOwnCashSession(): Promise<CachedCashSession | null> {
  const companyId = await resolveOfflineCompanyId();
  const userId = await resolveOfflineUserId();
  if (!companyId || !userId) return null;
  const cached = await getOfflineMeta<CachedCashSession | null>(
    `cash_session_${companyId}_${userId}`,
    null,
  );
  return validateCachedCashSession(cached, { companyId, userId, nowMs: Date.now() });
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
  // 38.18: syncing/manual_review/conflict e demais não sincronizados
  // contam para os limites — exposição offline não some por mudar de
  // estado. Isso limita vendas novas, nunca a recuperação da fila.
  const usage = offlineLimitsUsage(queue);
  if (usage.count >= payload.limits.max_offline_sales) {
    return {
      allowed: false,
      reason: `Limite de ${payload.limits.max_offline_sales} operações offline pendentes atingido.`,
      policy,
    };
  }

  if (operationContext?.discountPercent !== undefined && operationContext.discountPercent > 0) {
    if (!payload.permissions.can_apply_discount) {
      return {
        allowed: false,
        reason: "Seu perfil não possui permissão offline para aplicar descontos.",
        policy,
      };
    }
    if (operationContext.discountPercent > payload.permissions.max_discount_percent) {
      return {
        allowed: false,
        reason: `Desconto de ${operationContext.discountPercent}% excede o limite offline autorizado (${payload.permissions.max_discount_percent}%).`,
        policy,
      };
    }
  }

  if (operationContext?.saleAmount !== undefined) {
    if (operationContext.saleAmount > payload.limits.max_single_sale_amount) {
      return {
        allowed: false,
        reason: `Valor da venda excede o limite unitário offline autorizado (R$ ${payload.limits.max_single_sale_amount.toFixed(2)}).`,
        policy,
      };
    }
    const currentCumulative = usage.cumulativeAmount;
    if (
      currentCumulative + operationContext.saleAmount >
      payload.limits.max_cumulative_offline_amount
    ) {
      return {
        allowed: false,
        reason: `Volume acumulado offline excede o limite autorizado (R$ ${payload.limits.max_cumulative_offline_amount.toFixed(2)}). Conecte-se para sincronizar.`,
        policy,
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

  // Retry do enfileiramento da mesma operação: já está na fila, retorna
  // sem contar a própria operação de novo nos limites/estoque.
  if (salePayload.client_operation_id) {
    const existing = (await listOfflineQueue()).find(
      (q) => q.client_operation_id === salePayload.client_operation_id,
    );
    if (existing) {
      return { clientOperationId: existing.client_operation_id, terminalId: existing.terminal_id };
    }
  }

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

  // 38.18: offline nunca confirma pagamento/fiscal externo. Pix
  // automático, gateway online e emissão fiscal são bloqueados; o que
  // entra na fila é registro manual pendente de conferência.
  const normalizedPayment = normalizeOfflinePayment({
    paymentMethod: salePayload.payment_method,
    payments: salePayload.payments,
    autoConfirmPix: salePayload.auto_confirm_pix,
    emitFiscal: salePayload.emit_fiscal,
    mode: "enqueue",
  });
  if (!normalizedPayment.allowed) {
    throw new Error(normalizedPayment.blockedReasons[0]);
  }

  const clientOperationId = salePayload.client_operation_id || crypto.randomUUID();
  const info = await getOfflineEngineInfo();
  const authJti = allowance.policy.signed_token.payload.jti;
  const reservedStockBuffer = allowance.policy.signed_token.payload.limits.reserved_stock_buffer;
  const operatorId = allowance.policy.user_id;
  const enrichedPayload: OfflineSalePayload = {
    ...salePayload,
    payment_method: normalizedPayment.paymentMethod,
    payments: normalizedPayment.payments as PaymentSplitItem[],
    auto_confirm_pix: false,
    emit_fiscal: false,
    payment_confirmation: normalizedPayment.paymentConfirmation,
    fiscal_emission: normalizedPayment.fiscalEmission,
    company_id: companyId,
    terminal_id: info.terminalId,
    operator_id: allowance.policy.user_id,
    offline_auth_jti: authJti,
    client_operation_id: clientOperationId,
    offline_created_at: salePayload.offline_created_at || new Date().toISOString(),
  };

  // Política de estoque offline (38.18): saldo local = disponível do
  // catálogo em cache − comprometido na fila não sincronizada − buffer.
  // Reavaliada com a fila relida no momento da gravação para duas vendas
  // sequenciais não consumirem o mesmo saldo.
  const assertLocalStock = async (queue: OfflineQueueItem[]) => {
    if (queue.some((q) => q.client_operation_id === clientOperationId)) return;
    const catalog = await getCachedOfflineCatalog();
    const evaluation = evaluateOfflineStock({
      items: enrichedPayload.items || [],
      catalogProducts: catalog.products,
      catalogVariants: catalog.variants,
      queue,
      reservedStockBuffer,
      excludeOperationId: clientOperationId,
    });
    if (!evaluation.allowed) {
      throw new Error(evaluation.message || "Estoque offline insuficiente.");
    }
  };

  if (window.nexaOffline?.isElectron) {
    // A ponte Electron não expõe trava: a rechecagem usa a fila relida
    // imediatamente antes de enfileirar (processo desktop único por
    // terminal é a premissa; duplicidade é protegida no servidor).
    await assertLocalStock(await listOfflineQueue());
    const res = await window.nexaOffline.enqueueOperation({
      client_operation_id: clientOperationId,
      company_id: companyId,
      operation_type: "sale",
      payload: enrichedPayload,
    });
    return { clientOperationId, terminalId: res.terminalId };
  }

  await withWebQueueLock(async () => {
    const queue = await listOfflineQueue();
    await assertLocalStock(queue);
    if (!queue.some((q) => q.client_operation_id === clientOperationId)) {
      queue.push({
        client_operation_id: clientOperationId,
        company_id: companyId,
        terminal_id: info.terminalId,
        operator_id: operatorId,
        offline_auth_jti: authJti,
        operation_type: "sale",
        payload: enrichedPayload,
        status: "pending",
        attempts: 0,
        next_retry_at: null,
        last_error: null,
        created_at: new Date().toISOString(),
        synced_at: null,
        sync_lease: null,
      });
      await idbSet(`queue_${companyId}`, queue);
    }
  });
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
  await withWebQueueLock(async () => {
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
        // Sair de `syncing` libera o lease; o próximo claim grava um novo.
        sync_lease: status === "syncing" ? item.sync_lease : null,
        synced_at:
          status === "synced" || status === "duplicate_ignored"
            ? new Date().toISOString()
            : item.synced_at,
      };
    });
    await idbSet(`queue_${companyId}`, updated);
  });
}

/**
 * Claim de um item antes da chamada ao servidor (38.18).
 *
 * Web/IndexedDB: relê a fila sob trava entre abas, confere o lease e grava
 * `syncing` + lease (dono deste processo, expiração) atomicamente em
 * relação às outras abas. Lease vigente de outro processo => claim negado
 * (retorna `false`, item não é roubado). Item legado `syncing` sem lease
 * ou com lease expirado é recuperado aqui.
 *
 * Electron: a ponte `window.nexaOffline` só expõe
 * `updateQueueStatus(id, status, lastError)` — não há como persistir
 * dono/expiração do lease no desktop com a ponte atual, e este código não
 * finge que há. Por isso, item desktop já em `syncing` só é recuperado em
 * sincronização manual explícita (`forceManual`, decisão do operador);
 * na automática ele é preservado, pois pode pertencer a outro processo.
 * A idempotência por `client_operation_id` protege a duplicidade quando a
 * recuperação reenvia uma venda que o servidor já registrou.
 */
async function claimQueueItem(
  companyId: string,
  op: OfflineQueueItem,
  forceManual: boolean,
): Promise<boolean> {
  if (window.nexaOffline?.isElectron) {
    if (op.status === "syncing" && !forceManual) return false;
    await window.nexaOffline.updateQueueStatus(op.client_operation_id, "syncing", null);
    return true;
  }
  return withWebQueueLock(async () => {
    const queue = await listOfflineQueue();
    const current = queue.find((q) => q.client_operation_id === op.client_operation_id);
    if (!current) return false;
    const nowMs = Date.now();
    const claimable =
      ["pending", "temp_failure", "error"].includes(current.status) ||
      (current.status === "manual_review" && forceManual) ||
      canRecoverSyncingItem(current, nowMs, SYNC_OWNER_ID);
    if (!claimable) return false;
    const updated = queue.map((item) =>
      item.client_operation_id === op.client_operation_id
        ? {
            ...item,
            status: "syncing" as OfflineQueueStatus,
            last_error: null,
            next_retry_at: null,
            sync_lease: createSyncLease(SYNC_OWNER_ID, nowMs),
          }
        : item,
    );
    await idbSet(`queue_${companyId}`, updated);
    return true;
  });
}

let syncInProgress = false;

export async function syncPendingOfflineOperations(forceManual = false): Promise<{
  synced: number;
  duplicates: number;
  conflicts: number;
  failed: number;
  /** Itens presos em `syncing` recuperados nesta rodada (38.18). */
  recovered: number;
  manualReview: number;
}> {
  const empty = {
    synced: 0,
    duplicates: 0,
    conflicts: 0,
    failed: 0,
    recovered: 0,
    manualReview: 0,
  };
  if (!navigator.onLine || syncInProgress) return empty;

  const companyId = await resolveOfflineCompanyId();
  if (!companyId) return empty;

  syncInProgress = true;
  let synced = 0;
  let duplicates = 0;
  let conflicts = 0;
  let failed = 0;
  let recovered = 0;
  let manualReview = 0;

  try {
    const queue = await listOfflineQueue();
    const nowMs = Date.now();
    // Elegíveis incluem `syncing` recuperável (legado sem lease ou lease
    // expirado) e, só na ação manual, `manual_review`. No Electron, item
    // `syncing` sem lease persistível só entra na rodada manual — o claim
    // abaixo aplica essa regra; aqui ele é pré-selecionado para isso.
    const eligible = queue.filter((q) => {
      if (window.nexaOffline?.isElectron && q.status === "syncing") return forceManual;
      return isEligibleForOfflineSync(q, nowMs, {
        forceManual,
        currentOwnerId: SYNC_OWNER_ID,
      });
    });

    for (const op of eligible) {
      // Claim antes de qualquer chamada ao servidor: grava dono/expiração
      // (web) ou marca `syncing` (Electron). Lease vigente de outro
      // processo => item preservado, sem roubo e sem contar como falha.
      let claimed = false;
      try {
        claimed = await claimQueueItem(companyId, op, forceManual);
      } catch {
        failed++;
        continue;
      }
      if (!claimed) continue;
      if (op.status === "syncing") recovered++;

      try {
        // Fecha a reconciliação conferindo divergência e log antes de
        // marcar o item: erro em qualquer leitura/gravação mantém o item
        // para retry idempotente, nunca esconde conflito como `synced`.
        const finalizeReconciliation = async (replay: boolean) => {
          const { data: divergences, error: divergenceError } = await supabase
            .from("offline_stock_divergences")
            .select("product_name, central_stock_at_sync, sold_offline_qty")
            .eq("company_id", companyId)
            .eq("client_operation_id", op.client_operation_id)
            .eq("resolution_status", "pending_review");
          if (divergenceError) throw divergenceError;

          const conflictItems = divergences || [];
          const hasConflict = conflictItems.length > 0;
          const conflictSummary = hasConflict
            ? conflictItems
                .map(
                  (c) =>
                    `${c.product_name}: central (${c.central_stock_at_sync}) < vendido offline (${c.sold_offline_qty})`,
                )
                .join(" | ")
            : null;

          // Log idempotente: retry após falha de marcação local não
          // duplica o registro de sincronização.
          const { data: existingLog, error: existingLogError } = await supabase
            .from("offline_sync_logs")
            .select("id")
            .eq("company_id", companyId)
            .eq("client_operation_id", op.client_operation_id)
            .limit(1)
            .maybeSingle();
          if (existingLogError) throw existingLogError;
          if (!existingLog) {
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
          }

          // Conflito prevalece sobre replay: venda já registrada com
          // divergência pendente continua visível para tratamento
          // autorizado, nunca vira `duplicate_ignored` silencioso.
          const finalStatus: OfflineQueueStatus = hasConflict
            ? "conflict"
            : replay
              ? "duplicate_ignored"
              : "synced";
          await markQueueItem(companyId, op.client_operation_id, finalStatus, conflictSummary);
          if (hasConflict) conflicts++;
          else if (replay) duplicates++;
          else synced++;
        };

        // 1. Prevenção de duplicidade pelo mesmo identificador permanente
        const { data: existingSale, error: existingError } = await supabase
          .from("sales")
          .select("id")
          .eq("company_id", companyId)
          .eq("client_operation_id", op.client_operation_id)
          .maybeSingle();
        if (existingError) throw existingError;

        if (existingSale) {
          await finalizeReconciliation(true);
          continue;
        }

        // 2. Registra a venda no servidor com o mesmo client_operation_id.
        // A baixa passa pelo núcleo na mesma transação (38.2/38.4): como a
        // venda já aconteceu fisicamente, acima do disponível ela não é
        // rejeitada nem truncada — a divergência quantificada é gravada no
        // ledger e em offline_stock_divergences pelo próprio checkout.
        // Sessão/terminal/operador originais do payload são preservados.
        const items: OfflineSaleItemPayload[] = op.payload?.items || [];
        const rawPayments =
          Array.isArray(op.payload.payments) && op.payload.payments.length > 0
            ? op.payload.payments
            : [
                {
                  method: (op.payload.payment_method || "dinheiro") as AdvancedPaymentMethod,
                  amount: Number(op.payload.total || 0),
                },
              ];
        // Fila legada com método automático/confirmação de provedor é
        // rebaixada para registro manual pendente de conferência: a
        // sincronização nunca grava confirmação externa que não houve.
        const normalizedPayment = normalizeOfflinePayment({
          paymentMethod: op.payload.payment_method,
          payments: rawPayments,
          autoConfirmPix: op.payload.auto_confirm_pix,
          emitFiscal: op.payload.emit_fiscal,
          mode: "sync",
        });

        const checkoutResult = await checkoutSaleV2({
          items: items.map((it) => ({
            id: it.product_id,
            variant_id: it.variant_id || null,
            qty: Number(it.quantity || 1),
            price: Number(it.unit_price || 0),
          })),
          payments: normalizedPayment.payments as PaymentSplitItem[],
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

        // 3. Divergências registradas na transação definem o conflito,
        // inclusive no replay idempotente.
        await finalizeReconciliation(Boolean(checkoutResult.idempotent_replay));
      } catch (err) {
        const nextAttempts = op.attempts + 1;
        const status: OfflineQueueStatus = nextAttempts >= 8 ? "manual_review" : "temp_failure";
        try {
          await markQueueItem(
            companyId,
            op.client_operation_id,
            status,
            (err as { message?: string } | null)?.message || "Falha temporária de rede",
          );
        } catch {
          // Marcação local falhou: o item fica em `syncing` com lease e é
          // recuperado após a expiração; a idempotência protege o retry.
        }
        if (status === "manual_review") manualReview++;
        failed++;
      }
    }

    // Atualizar licença/catálogo é best-effort: falha aqui não invalida a
    // sincronização já confirmada item a item.
    await refreshOfflineLicenseAndCatalog().catch(() => {});
  } finally {
    syncInProgress = false;
  }

  return { synced, duplicates, conflicts, failed, recovered, manualReview };
}
