import { supabase } from "@/integrations/supabase/client";
import { planCatalogEntry } from "@/lib/commercial-catalog";
import {
  normalizeSubscriptionStatus,
  type CanonicalSubscriptionStatus,
} from "@/lib/subscription-state";

/**
 * Status bruto canônico gravável em saas_subscriptions.status.
 * "trialing" só é preservado quando já é o estado atual da empresa;
 * o formulário não o oferece como troca. Valores fora deste conjunto
 * (legado/desconhecido) chegam como string bruta em SaasCompanyRow e
 * são exibidos como desconhecidos — nunca convertidos em silêncio.
 */
export type SubscriptionStatus = CanonicalSubscriptionStatus;

export interface SaasCompanyRow {
  id: string;
  name: string;
  created_at: string;
  plan_code: string;
  plan_name: string;
  monthly_price: number;
  /** Status bruto do banco; derivar exibição via resolveLicenseState. */
  status: string;
  expires_at: string | null;
  trial_ends_at?: string | null;
  grace_until?: string | null;
  grace_period_days?: number | null;
  notes: string | null;
  owner_name: string | null;
  owner_document: string | null;
  owner_phone: string | null;
  owner_email: string | null;
  contract_address: string | null;
  app_version: string;
  last_seen_at: string | null;
  members_count: number;
  sales_count: number;
}

export interface SaasPlanRow {
  id: string;
  code: string;
  name: string;
  monthly_price: number;
  price_suffix?: string;
  setup_fee?: number;
  setup_fee_label?: string | null;
  badge_label?: string | null;
  ideal_for?: string | null;
  features?: string[];
  sort_order?: number;
  max_registers: number;
  max_users: number;
  fiscal_included: boolean;
  active: boolean;
}

export interface SaasAnnouncementRow {
  id: string;
  title: string;
  message: string;
  severity: "info" | "warning" | "critical";
  target_company_id: string | null;
  active: boolean;
  created_at: string;
}

export interface SaasSystemLogRow {
  id: string;
  company_id: string | null;
  log_type: string;
  app_version: string;
  title: string;
  details: string | null;
  resolved: boolean;
  created_at: string;
}

export interface SuperAdminAuditRow {
  id: string;
  admin_user_id: string;
  admin_email: string;
  target_company_id: string | null;
  action: string;
  justification: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export type PlatformRole = "nexa_admin" | "nexa_support";

export interface SupportAccessSessionRow {
  id: string;
  staff_user_id: string;
  staff_email: string;
  staff_role: PlatformRole;
  company_id: string;
  company_name?: string | null;
  reason: string;
  permissions: string[];
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
}

export interface SuperAdminOverview {
  platform_role: PlatformRole | null;
  companies: SaasCompanyRow[];
  plans: SaasPlanRow[];
  announcements: SaasAnnouncementRow[];
  logs: SaasSystemLogRow[];
  audits: SuperAdminAuditRow[];
  support_sessions: SupportAccessSessionRow[];
}

export async function fetchSuperAdminOverview(): Promise<SuperAdminOverview> {
  const { data, error } = await supabase.rpc("superadmin_get_overview");
  if (error) throw new Error(error.message);
  const payload = (data || {}) as Partial<SuperAdminOverview>;
  return {
    platform_role: payload.platform_role || null,
    companies: payload.companies || [],
    plans: payload.plans || [],
    announcements: payload.announcements || [],
    logs: payload.logs || [],
    audits: payload.audits || [],
    support_sessions: payload.support_sessions || [],
  };
}

export async function updateSaasSubscription(params: {
  companyId: string;
  status: SubscriptionStatus;
  planCode: string;
  expiresAt: string | null;
  notes: string;
  justification: string;
  ownerName?: string;
  ownerDocument?: string;
  ownerPhone?: string;
  ownerEmail?: string;
  contractAddress?: string;
}): Promise<void> {
  if (
    !normalizeSubscriptionStatus(params.status) ||
    params.status !== normalizeSubscriptionStatus(params.status)
  ) {
    throw new Error(
      `Status de licença fora do conjunto canônico: "${params.status}". ` +
        "Escolha Ativo, Aguardando ativação, Inadimplente ou Suspenso.",
    );
  }
  const { error } = await supabase.rpc("superadmin_update_subscription", {
    _company_id: params.companyId,
    _status: params.status,
    _plan_code: params.planCode,
    _expires_at: (params.expiresAt || null) as unknown as string,
    _notes: params.notes || "",
    _justification: params.justification,
    _owner_name: params.ownerName || undefined,
    _owner_document: params.ownerDocument || undefined,
    _owner_phone: params.ownerPhone || undefined,
    _owner_email: params.ownerEmail || undefined,
    _contract_address: params.contractAddress || undefined,
  });
  if (error) throw new Error(error.message);
}

export async function createSaasAnnouncement(params: {
  title: string;
  message: string;
  severity: "info" | "warning" | "critical";
  targetCompanyId?: string | null;
  justification?: string;
}): Promise<void> {
  const { error } = await supabase.rpc("superadmin_create_announcement", {
    _title: params.title,
    _message: params.message,
    _severity: params.severity,
    _target_company_id: params.targetCompanyId || "",
    _justification: params.justification || "Publicação de comunicado operacional",
  });
  if (error) throw new Error(error.message);
}

export async function toggleAnnouncementActive(id: string, active: boolean): Promise<void> {
  const { error } = await supabase.from("saas_announcements").update({ active }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function saveSaasPlan(plan: {
  code: string;
  name: string;
  monthly_price: number;
  price_suffix?: string;
  setup_fee?: number;
  setup_fee_label?: string | null;
  badge_label?: string | null;
  ideal_for?: string | null;
  features?: string[];
  max_registers: number;
  max_users: number;
  fiscal_included: boolean;
  active: boolean;
}): Promise<void> {
  // Plano canônico: módulos liberados vêm do catálogo plano × módulos
  // (cards), nunca do texto livre do card; fiscal segue fora de todos
  // os planos até provedor/certificado homologados.
  const canonical = planCatalogEntry(plan.code);
  const payload = canonical
    ? {
        ...plan,
        fiscal_included: false,
        allowed_modules: canonical.allowedModules,
        integrations_included: canonical.integrationsIncluded,
        max_registers: canonical.maxRegisters,
        max_branches: canonical.maxBranches,
      }
    : { ...plan, fiscal_included: false };
  const { error } = await supabase.from("saas_plans").upsert(payload, { onConflict: "code" });
  if (error) throw new Error(error.message);
}

export async function fetchActiveSaasPlans(): Promise<SaasPlanRow[]> {
  const { data, error } = await supabase
    .from("saas_plans")
    .select("*")
    .eq("active", true)
    .order("sort_order", { ascending: true })
    .order("monthly_price", { ascending: true });

  if (error) throw new Error(error.message);
  return (data || []).map((row) => ({
    ...row,
    features: Array.isArray(row.features) ? (row.features as string[]) : [],
  }));
}

export async function resolveSystemLog(logId: string): Promise<void> {
  const { error } = await supabase
    .from("saas_system_logs")
    .update({ resolved: true })
    .eq("id", logId);
  if (error) throw new Error(error.message);
}

export interface InspectedCompanyData {
  company: { id?: string; created_at?: string; [key: string]: unknown };
  members: Array<{ user_id?: string; role?: string; [key: string]: unknown }>;
}

export interface SuperAdminAccessContext {
  platform_role: PlatformRole;
  aal: string;
  mfa_verified: boolean;
  mfa_enforced: boolean;
  has_tenant_binding: boolean;
}

export async function inspectCompanyWithAudit(params: {
  companyId: string;
  justification: string;
}): Promise<InspectedCompanyData> {
  const { data, error } = await supabase.rpc("superadmin_inspect_company", {
    _company_id: params.companyId,
    _justification: params.justification,
  });
  if (error) throw new Error(error.message);
  return (data || { company: {}, members: [] }) as unknown as InspectedCompanyData;
}

export interface PendingSaasInvoice {
  id: string;
  company_id: string;
  plan_code: string;
  billing_cycle?: "monthly" | "yearly";
  final_amount: number;
  payment_method: string;
  status: string;
  due_date: string;
  created_at: string;
  companies?: {
    name?: string;
    document?: string;
    email?: string;
  } | null;
}

export async function listPendingSaasInvoices(): Promise<PendingSaasInvoice[]> {
  const { data, error } = await supabase
    .from("saas_invoices")
    .select(
      `
      id,
      company_id,
      plan_code,
      billing_cycle,
      final_amount,
      payment_method,
      status,
      due_date,
      created_at,
      companies ( name, document, email )
    `,
    )
    .in("status", ["pending", "overdue", "awaiting_approval"])
    .order("created_at", { ascending: false });

  if (error) throw new Error(error.message);
  return (data || []) as unknown as PendingSaasInvoice[];
}

export async function approveSaasInvoicePayment(invoiceId: string): Promise<void> {
  const { data: inv, error: invErr } = await supabase
    .from("saas_invoices")
    .select("*")
    .eq("id", invoiceId)
    .single();

  if (invErr || !inv) throw new Error(invErr?.message || "Fatura não encontrada.");

  const now = new Date();
  const daysToAdd = (inv as { billing_cycle?: string }).billing_cycle === "yearly" ? 365 : 30;
  const newExpiresAt = new Date(now.getTime() + daysToAdd * 24 * 60 * 60 * 1000).toISOString();

  // 1. Marca a fatura como paga
  const { error: updateInvErr } = await supabase
    .from("saas_invoices")
    .update({
      status: "paid",
      paid_at: now.toISOString(),
    })
    .eq("id", invoiceId);

  if (updateInvErr) throw new Error(updateInvErr.message);

  // 2. Ativa o plano e atualiza o vencimento da assinatura da empresa
  const { error: updateSubErr } = await supabase
    .from("saas_subscriptions")
    .update({
      plan_code: inv.plan_code,
      status: "active",
      expires_at: newExpiresAt,
      updated_at: now.toISOString(),
    })
    .eq("company_id", inv.company_id);

  if (updateSubErr) throw new Error(updateSubErr.message);
}

export async function verifySuperAdminAccess(recordAudit = true): Promise<SuperAdminAccessContext> {
  const { data, error } = await supabase.rpc("superadmin_verify_access", {
    _record_audit: recordAudit,
  });
  if (error) throw new Error(error.message);
  return data as unknown as SuperAdminAccessContext;
}

export async function requestSupportAccessSession(params: {
  companyId: string;
  reason: string;
  permissions: string[];
  durationMinutes: number;
}): Promise<SupportAccessSessionRow> {
  const { data, error } = await supabase.rpc("request_support_access_session", {
    _company_id: params.companyId,
    _reason: params.reason,
    _permissions: params.permissions,
    _duration_minutes: params.durationMinutes,
  });
  if (error) throw new Error(error.message);
  return data as unknown as SupportAccessSessionRow;
}

export async function revokeSupportAccessSession(sessionId: string): Promise<void> {
  const { error } = await supabase.rpc("revoke_support_access_session", {
    _session_id: sessionId,
  });
  if (error) throw new Error(error.message);
}

export async function getAdminMfaStatus(): Promise<{
  currentLevel: string;
  nextLevel: string;
  verifiedTotpFactorId: string | null;
}> {
  const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const { data: factorsData } = await supabase.auth.mfa.listFactors();
  const verifiedTotp = factorsData?.totp?.find((item) => item.status === "verified");
  return {
    currentLevel: aalData?.currentLevel || "aal1",
    nextLevel: aalData?.nextLevel || "aal1",
    verifiedTotpFactorId: verifiedTotp?.id || null,
  };
}

export async function startAdminTotpEnrollment(): Promise<{
  factorId: string;
  qrCode: string;
  secret: string;
}> {
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: "NexaPDV Admin 2FA",
  });
  if (error || !data) throw new Error(error?.message || "Falha ao iniciar configuração 2FA.");
  return {
    factorId: data.id,
    qrCode: data.totp.qr_code,
    secret: data.totp.secret,
  };
}

export async function verifyAdminTotpCode(factorId: string, code: string): Promise<void> {
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId,
    code: code.trim(),
  });
  if (error) throw new Error(error.message);
}
