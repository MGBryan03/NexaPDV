import { supabase } from "@/integrations/supabase/client";
import { planCatalogEntry } from "@/lib/commercial-catalog";

export interface SaasBillingSettings {
  receiver_name: string;
  receiver_city: string;
  bank_name: string;
  pix_key_type: string;
  pix_key: string;
  gateway_provider: string;
  webhook_active: boolean;
  support_whatsapp: string;
}

export function buildPixCopyPastePayload(params: {
  pixKey: string;
  receiverName: string;
  receiverCity: string;
  amount: number;
  txId: string;
}): string {
  const cleanKey = params.pixKey.trim();
  if (!cleanKey) return "";
  // Valor inválido (NaN/negativo/zero) geraria BR Code impagável em silêncio.
  if (!Number.isFinite(params.amount) || params.amount <= 0) return "";

  const cleanName =
    params.receiverName
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9 ]/g, "")
      .toUpperCase()
      .slice(0, 25) || "NEXAPDV";

  const cleanCity =
    params.receiverCity
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9 ]/g, "")
      .toUpperCase()
      .slice(0, 15) || "SAO PAULO";

  const amountStr = params.amount.toFixed(2);
  const tx = params.txId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 20) || "NEXAPDV";

  const tlv = (id: string, val: string) => `${id}${String(val.length).padStart(2, "0")}${val}`;

  const merchantAccount = tlv("26", `${tlv("00", "br.gov.bcb.pix")}${tlv("01", cleanKey)}`);
  const additionalData = tlv("62", tlv("05", tx));

  const payloadNoCrc =
    tlv("00", "01") +
    merchantAccount +
    tlv("52", "0000") +
    tlv("53", "986") +
    tlv("54", amountStr) +
    tlv("58", "BR") +
    tlv("59", cleanName) +
    tlv("60", cleanCity) +
    additionalData +
    "6304";

  // CRC16 CCITT-FALSE oficial do Banco Central
  let crc = 0xffff;
  for (let i = 0; i < payloadNoCrc.length; i++) {
    crc ^= payloadNoCrc.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }

  return `${payloadNoCrc}${crc.toString(16).toUpperCase().padStart(4, "0")}`;
}

export async function getSaasBillingSettings(): Promise<SaasBillingSettings> {
  const { data } = await supabase
    .from("saas_billing_settings")
    .select("*")
    .eq("id", 1)
    .maybeSingle();

  return (
    (data as SaasBillingSettings | null) || {
      receiver_name: "NEXAPDV TECNOLOGIA",
      receiver_city: "SAO PAULO",
      bank_name: "",
      pix_key_type: "cnpj",
      pix_key: "",
      gateway_provider: "pix_manual",
      webhook_active: false,
      support_whatsapp: "",
    }
  );
}

export async function saveSaasBillingSettings(settings: SaasBillingSettings): Promise<void> {
  const { error } = await supabase
    .from("saas_billing_settings")
    .upsert({ id: 1, ...settings, updated_at: new Date().toISOString() }, { onConflict: "id" });
  if (error) throw new Error(error.message);
}

export interface PlanFeatureCard {
  code: string;
  name: string;
  monthly_price: number;
  max_registers: number;
  max_users: number;
  fiscal_included: boolean;
  highlights: string[];
}

export interface CompanySubscriptionDetails {
  company_id: string;
  plan_code: string;
  /** Status bruto; exibição deriva de resolveLicenseState. */
  status: string;
  billing_cycle: "monthly" | "yearly";
  auto_renew: boolean;
  expires_at: string | null;
  trial_ends_at: string | null;
  grace_until: string | null;
  applied_coupon: string | null;
  discount_percent: number;
  scheduled_plan_code?: string | null;
  scheduled_plan_effective_at?: string | null;
}

export interface SaasInvoiceRow {
  id: string;
  company_id: string;
  plan_code: string;
  previous_plan_code?: string | null;
  kind?: "activation" | "renewal" | "upgrade" | "downgrade" | "plan_change" | null;
  billing_cycle: "monthly" | "yearly";
  amount: number;
  discount_amount: number;
  final_amount: number;
  coupon_code?: string | null;
  customer_note?: string | null;
  status: "pending" | "paid" | "overdue" | "refunded" | "cancelled" | "rejected";
  payment_method: string;
  due_date: string;
  paid_at: string | null;
  cancelled_reason?: string | null;
  created_at: string;
  reused?: boolean;
}

export interface SaasAnnouncementBanner {
  id: string;
  title: string;
  message: string;
  severity: "info" | "warning" | "critical";
  created_at: string;
}

// Fallback = highlights do catálogo canônico (cards dos planos).
const DEFAULT_HIGHLIGHTS: Record<string, string[]> = Object.fromEntries(
  ["essencial", "pro", "business", "enterprise"].map((code) => [
    code,
    planCatalogEntry(code)?.highlights ?? [],
  ]),
);

export async function getSubscriptionDashboard(companyId: string): Promise<{
  subscription: CompanySubscriptionDetails;
  plans: PlanFeatureCard[];
  invoices: SaasInvoiceRow[];
  announcements: SaasAnnouncementBanner[];
}> {
  // Expira fatura vencida antiga, marca overdue e aplica downgrade
  // agendado vencido antes de exibir (banco é a fonte da verdade).
  const { error: reconcileErr } = await supabase.rpc("reconcile_my_billing", {
    _company_id: companyId,
  });
  if (reconcileErr) throw new Error(reconcileErr.message);
  const [subRes, plansRes, invRes, annRes] = await Promise.all([
    supabase.from("saas_subscriptions").select("*").eq("company_id", companyId).maybeSingle(),
    supabase
      .from("saas_plans")
      .select("*")
      .eq("active", true)
      .in("code", ["essencial", "pro", "business", "enterprise"])
      .order("monthly_price", { ascending: true }),
    supabase
      .from("saas_invoices")
      .select("*")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("saas_announcements")
      .select("id, title, message, severity, created_at")
      .eq("active", true)
      .or(`target_company_id.is.null,target_company_id.eq.${companyId}`)
      .order("created_at", { ascending: false })
      .limit(5),
  ]);

  if (subRes.error) throw new Error(subRes.error.message);
  if (plansRes.error) throw new Error(plansRes.error.message);

  const subscription = subRes.data as CompanySubscriptionDetails | null;
  if (!subscription) {
    // Assinatura nasce no provisionamento da empresa; o cliente não
    // cria a própria licença/trial pelo navegador.
    throw new Error(
      "Assinatura da empresa não encontrada. Fale com o suporte Nexa para provisionar o plano.",
    );
  }

  const plans: PlanFeatureCard[] = (plansRes.data || []).map((p) => ({
    code: p.code,
    name: p.name,
    monthly_price: Number(p.monthly_price || 0),
    max_registers: Number(p.max_registers || 1),
    max_users: Number(p.max_users || 3),
    fiscal_included: Boolean(p.fiscal_included),
    highlights:
      Array.isArray(p.features) && p.features.length > 0
        ? (p.features as string[])
        : DEFAULT_HIGHLIGHTS[p.code] || [
            `Até ${p.max_registers} caixa(s)`,
            `Até ${p.max_users} usuário(s)`,
            "Comprovante não-fiscal",
          ],
  }));

  return {
    subscription,
    plans,
    invoices: (invRes.data || []) as SaasInvoiceRow[],
    announcements: (annRes.data || []) as SaasAnnouncementBanner[],
  };
}

/**
 * Prévia do cupom (não consome uso): a validação e o consumo atômico
 * acontecem no banco ao gerar a fatura (request_plan_invoice), com
 * regra de não-reuso pela mesma empresa. Antes o desconto era gravado
 * direto na assinatura (update sem policy = no-op silencioso) e o
 * used_count era incrementado a cada clique, sem consumo real.
 */
export async function applyPromoCoupon(
  companyId: string,
  rawCode: string,
): Promise<{
  code: string;
  discountPercent: number;
  description: string;
}> {
  const code = rawCode.trim().toUpperCase();
  if (!code) throw new Error("Digite o código do cupom promocional.");
  const { data, error } = await supabase.rpc("validate_saas_coupon", {
    _company_id: companyId,
    _code: code,
  });
  if (error) throw new Error(error.message);
  const coupon = data as { code: string; discount_percent: number; description: string };
  return {
    code: coupon.code,
    discountPercent: Number(coupon.discount_percent || 0),
    description: coupon.description,
  };
}

export async function toggleAutoRenew(companyId: string, autoRenew: boolean): Promise<void> {
  const { error } = await supabase.rpc("set_subscription_auto_renew", {
    _company_id: companyId,
    _auto_renew: autoRenew,
  });
  if (error) throw new Error(error.message);
}

/**
 * Gera a ÚNICA fatura aberta da empresa via RPC transacional: o banco
 * recalcula o preço do catálogo (anual = total do ano, 10x mensal),
 * cancela/desconsidera automaticamente qualquer fatura pendente
 * anterior de outro plano/ciclo e NÃO altera o plano vigente — ele só
 * muda na aprovação do pagamento (fila do superadmin/webhook).
 */
export async function requestPlanChangeAndGenerateInvoice(params: {
  companyId: string;
  targetPlanCode: string;
  billingCycle: "monthly" | "yearly";
  paymentMethod: "pix" | "credit_card" | "boleto";
  couponCode?: string | null;
}): Promise<SaasInvoiceRow> {
  const { data, error } = await supabase.rpc("request_plan_invoice", {
    _company_id: params.companyId,
    _plan_code: params.targetPlanCode,
    _billing_cycle: params.billingCycle,
    _payment_method: params.paymentMethod,
    _coupon_code: params.couponCode || undefined,
  });
  if (error) throw new Error(error.message);
  return data as unknown as SaasInvoiceRow;
}

/** Comprovante/observação do cliente na fatura pendente (fila do superadmin). */
export async function setInvoiceCustomerNote(invoiceId: string, note: string): Promise<void> {
  const { error } = await supabase.rpc("set_invoice_customer_note", {
    _invoice_id: invoiceId,
    _note: note,
  });
  if (error) throw new Error(error.message);
}

/** Cancela a própria fatura pendente (auditado; cupom é liberado). */
export async function cancelPendingInvoice(invoiceId: string): Promise<void> {
  const { error } = await supabase.rpc("cancel_my_pending_invoice", {
    _invoice_id: invoiceId,
  });
  if (error) throw new Error(error.message);
}

export interface CommercialPlanTemplate {
  code:
    | "essencial"
    | "pro"
    | "business"
    | "enterprise"
    | "commerce"
    | "omnichannel"
    | "business_360"
    | "enterprise_integrado";
  name: string;
  monthlyPrice: number;
  setupFee: number;
  maxUsers: number;
  maxRegisters: number;
  maxBranches: number;
  trialDays: number;
  supportLevel: string;
  fiscalIncluded: boolean;
  ecommerceIncluded: boolean;
  modules: string[];
}

/**
 * Fase 40.8 — Tabela preliminar de planos (considerar custos/impostos antes
 * de definitivos). Nenhum plano inclui fiscal nem offline como promessa
 * comercial enquanto não homologados (ver src/lib/commercial-catalog.ts).
 * O acordo vigente do cliente atual (R$ 400 + R$ 100/mês) é preservado por
 * resolveEffectiveContractPrice e só muda com renegociação autorizada.
 */
export const COMMERCIAL_PLAN_TEMPLATES: CommercialPlanTemplate[] = [
  {
    code: "essencial",
    name: "NexaPDV Essencial",
    monthlyPrice: 100.0,
    setupFee: 400.0,
    maxUsers: 2,
    maxRegisters: 1,
    maxBranches: 1,
    trialDays: 7,
    supportLevel: "Suporte básico (Chamados)",
    fiscalIncluded: false,
    ecommerceIncluded: false,
    modules: planCatalogEntry("essencial")!.allowedModules,
  },
  {
    code: "pro",
    name: "NexaPDV Pro",
    monthlyPrice: 159.9,
    setupFee: 700.0,
    maxUsers: 5,
    maxRegisters: 3,
    maxBranches: 1,
    trialDays: 14,
    supportLevel: "Suporte prioritário",
    fiscalIncluded: false,
    ecommerceIncluded: false,
    modules: planCatalogEntry("pro")!.allowedModules,
  },
  {
    code: "business",
    name: "NexaERP Business",
    monthlyPrice: 229.9,
    setupFee: 1000.0,
    maxUsers: 15,
    maxRegisters: 5,
    maxBranches: 1,
    trialDays: 14,
    supportLevel: "Suporte prioritário + Onboarding",
    fiscalIncluded: false,
    ecommerceIncluded: false,
    modules: planCatalogEntry("business")!.allowedModules,
  },
  {
    code: "enterprise",
    name: "NexaERP Enterprise",
    monthlyPrice: 349.9,
    setupFee: 1800.0,
    maxUsers: 100,
    maxRegisters: 50,
    maxBranches: 5,
    trialDays: 14,
    supportLevel: "Gerente de conta + SLA contratual",
    fiscalIncluded: false,
    ecommerceIncluded: true,
    modules: planCatalogEntry("enterprise")!.allowedModules,
  },
  {
    code: "commerce",
    name: "NexaCommerce",
    monthlyPrice: 149.9,
    setupFee: 1200.0,
    maxUsers: 5,
    maxRegisters: 1,
    maxBranches: 1,
    trialDays: 14,
    supportLevel: "Suporte comercial e catálogo",
    fiscalIncluded: false,
    ecommerceIncluded: true,
    modules: ["ecommerce_storefront", "online_orders", "inventory_sync", "crm_customers"],
  },
  {
    code: "omnichannel",
    name: "Nexa Omnichannel",
    monthlyPrice: 349.9,
    setupFee: 2490.0,
    maxUsers: 20,
    maxRegisters: 8,
    maxBranches: 5,
    trialDays: 14,
    supportLevel: "Implantação assistida + SLA estendido",
    fiscalIncluded: false,
    ecommerceIncluded: true,
    modules: [
      "pdv",
      "financial_erp",
      "ecommerce_storefront",
      "online_orders",
      "crm_credit",
      "integrations",
    ],
  },
  {
    code: "business_360",
    name: "Nexa Business 360",
    monthlyPrice: 499.9,
    setupFee: 3990.0,
    maxUsers: 30,
    maxRegisters: 10,
    maxBranches: 5,
    trialDays: 14,
    supportLevel: "Implantação assistida + suporte prioritário",
    fiscalIncluded: false,
    ecommerceIncluded: true,
    modules: [
      "pdv",
      "financial_erp",
      "purchasing",
      "suppliers",
      "crm_credit",
      "loyalty",
      "ecommerce_storefront",
      "online_orders",
      "integrations",
    ],
  },
  {
    code: "enterprise_integrado",
    name: "Nexa Enterprise Integrado",
    monthlyPrice: 799.9,
    setupFee: 6000.0,
    maxUsers: 999,
    maxRegisters: 99,
    maxBranches: 99,
    trialDays: 14,
    supportLevel: "Gerente de conta + SLA contratual",
    fiscalIncluded: false,
    ecommerceIncluded: true,
    modules: ["all_modules", "multi_branch", "api_webhooks", "integrations"],
  },
];

/**
 * Garante que reajustes de tabela não alterem automaticamente a mensalidade
 * já contratada pelos clientes ativos (preservação contratual).
 */
export function resolveEffectiveContractPrice(params: {
  contractedMonthlyPrice?: number | null;
  catalogMonthlyPrice: number;
}): number {
  if (
    typeof params.contractedMonthlyPrice === "number" &&
    Number.isFinite(params.contractedMonthlyPrice) &&
    params.contractedMonthlyPrice > 0
  ) {
    return params.contractedMonthlyPrice;
  }
  return params.catalogMonthlyPrice;
}

export interface CompanyLicenseState {
  valid: boolean;
  company_id?: string;
  plan_code: string;
  plan_name: string;
  raw_status: string;
  effective_status:
    | "active"
    | "trialing"
    | "grace_period"
    | "expired"
    | "suspended"
    | "pending_activation"
    | "invalid_company";
  can_write_operations: boolean;
  can_read_and_export: boolean;
  can_sync_offline_pending: boolean;
  expires_at: string | null;
  grace_until: string | null;
  grace_period_days: number;
  fiscal_included: boolean;
  integrations_included: boolean;
  allowed_modules: string[];
  limits: {
    max_users: number;
    current_users: number;
    max_registers: number;
    current_registers: number;
    max_branches: number;
    current_branches: number;
  };
}

export async function fetchCompanyLicenseState(
  companyId: string,
): Promise<CompanyLicenseState | null> {
  if (!companyId) return null;
  const { data, error } = await supabase.rpc("get_company_license_state", {
    _company_id: companyId,
  });
  if (error || !data) return null;
  return data as unknown as CompanyLicenseState;
}
