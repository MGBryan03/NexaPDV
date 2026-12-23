import { supabase } from "@/integrations/supabase/client";
import { planCatalogEntry } from "@/lib/commercial-catalog";
import { isMeaningfulJustification, JUSTIFICATION_HINT } from "@/lib/justification";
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
  is_demo?: boolean;
  registration_status?: string;
  signup_source?: string | null;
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
  company_name: string;
  current_plan_code: string | null;
  plan_code: string;
  kind: string | null;
  billing_cycle: "monthly" | "yearly";
  amount: number;
  discount_amount: number;
  final_amount: number;
  coupon_code: string | null;
  payment_method: string;
  status: string;
  due_date: string;
  created_at: string;
  customer_note: string | null;
  subscription_expires_at: string | null;
  scheduled_plan_code: string | null;
}

/**
 * Fila de pedidos de troca/pagamentos PIX: RPC só para platform_staff
 * nexa_admin refletindo as faturas abertas reais (uma por empresa).
 * Antes a query selecionava billing_cycle inexistente, errava e a
 * fila exibia 0 com faturas pendentes.
 */
export async function listPendingSaasInvoices(): Promise<PendingSaasInvoice[]> {
  const { data, error } = await supabase.rpc("superadmin_list_pending_invoices");
  if (error) throw new Error(error.message);
  return (data || []) as unknown as PendingSaasInvoice[];
}

export type InvoiceReviewDecision = "approve" | "reject" | "cancel";

/**
 * Aprovar baixa a fatura e ativa o upgrade/renovação (downgrade é
 * agendado p/ fim do ciclo pago); recusar/cancelar libera o cupom.
 * Justificativa obrigatória e auditoria no banco, inclusive na
 * própria empresa do administrador. Aprovação é idempotente.
 */
export async function reviewSaasInvoice(params: {
  invoiceId: string;
  decision: InvoiceReviewDecision;
  justification: string;
  observation?: string;
}): Promise<{ already_paid: boolean }> {
  if (!isMeaningfulJustification(params.justification, 10)) {
    throw new Error(JUSTIFICATION_HINT);
  }
  const { data, error } = await supabase.rpc("superadmin_review_invoice", {
    _invoice_id: params.invoiceId,
    _decision: params.decision,
    _justification: params.justification.trim(),
    _observation: params.observation?.trim() || undefined,
  });
  if (error) throw new Error(error.message);
  return data as unknown as { already_paid: boolean };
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

export interface RegistrationQueueRow {
  company_id: string;
  name: string;
  created_at: string;
  business_segment: string;
  signup_source: string | null;
  desired_plan_code: string | null;
  plan_code: string | null;
  subscription_status: string | null;
  owner_name: string | null;
  owner_phone: string | null;
  owner_email: string | null;
  owner_login_email: string | null;
  owner_status: string | null;
  setup_fee: number;
  monthly_price: number;
  setup_paid: boolean;
  monthly_paid: boolean;
  payment_state?: string;
  invoices: Array<{
    id: string;
    kind: string;
    final_amount: number;
    status: string;
    due_date: string;
    paid_at: string | null;
    customer_note: string | null;
    proof_storage_path?: string | null;
    proof_file_name?: string | null;
    proof_submitted_at?: string | null;
  }> | null;
}

export async function listRegistrationQueue(): Promise<RegistrationQueueRow[]> {
  const { data, error } = await supabase.rpc("superadmin_list_registration_queue");
  if (error) throw new Error(error.message);
  return (data as unknown as RegistrationQueueRow[]) || [];
}

export async function reviewRegistration(params: {
  companyId: string;
  decision: "approve" | "reject";
  justification: string;
  paymentChecked?: boolean;
}): Promise<void> {
  const { error } = await supabase.rpc("superadmin_review_registration", {
    _company_id: params.companyId,
    _decision: params.decision,
    _justification: params.justification.trim(),
    _payment_checked: params.paymentChecked || false,
  });
  if (error) throw new Error(error.message);
}

export async function ensureDemoCompany(): Promise<{ company_id: string }> {
  const { data, error } = await supabase.rpc("superadmin_ensure_demo_company");
  if (error) throw new Error(error.message);
  return data as unknown as { company_id: string };
}

export async function resetDemoData(): Promise<void> {
  const { error } = await supabase.rpc("superadmin_reset_demo_data");
  if (error) throw new Error(error.message);
}

export async function viewCompanySnapshot(companyId: string, justification: string) {
  const { data, error } = await supabase.rpc("superadmin_view_company_snapshot", {
    _company_id: companyId,
    _justification: justification.trim(),
  });
  if (error) throw new Error(error.message);
  return data as unknown as Record<string, unknown>;
}
