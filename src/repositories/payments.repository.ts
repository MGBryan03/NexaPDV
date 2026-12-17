import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";

export type AdvancedPaymentMethod =
  "dinheiro" | "pix" | "debito" | "credito" | "vale_presente" | "credito_cliente";

export interface PaymentSplitItem {
  method: AdvancedPaymentMethod;
  /** Valor entregue pelo cliente; o servidor calcula o aplicado líquido de troco. */
  amount: number;
  installments?: number;
  /** Estado honesto (38.13); confirmado por provedor nunca vem do cliente. */
  status?: "manual_registered" | "charge_generated";
  reference_code?: string;
  brand?: string;
}
export interface PaymentFeeConfig {
  id: string;
  company_id: string;
  payment_method: AdvancedPaymentMethod;
  fee_percent: number;
  extra_installment_percent: number;
  settlement_days: number;
}

export interface GiftCard {
  id: string;
  company_id: string;
  code: string;
  initial_balance: number;
  current_balance: number;
  customer_name: string | null;
  active: boolean;
  expires_at: string | null;
  created_at: string;
}

export interface CustomerCredit {
  id: string;
  company_id: string;
  customer_key: string;
  customer_name: string;
  balance: number;
  updated_at: string;
}

export interface SalePaymentItem {
  method: AdvancedPaymentMethod;
  amount: number;
  installments: number;
  reference_code?: string;
}

export interface SalePaymentRecord {
  id: string;
  sale_id: string;
  /** Fonte oficial da modalidade (38.13); `method` é espelho legado. */
  payment_method: AdvancedPaymentMethod;
  method?: AdvancedPaymentMethod | null;
  /** Valor aplicado à venda, líquido de troco. */
  amount: number;
  amount_received?: number | null;
  change_amount?: number;
  status?: "manual_registered" | "charge_generated" | "provider_confirmed";
  capture_mode?: string;
  verified_by_provider?: boolean;
  installments: number;
  card_fee_percent: number;
  card_fee_amount: number;
  net_amount: number;
  reference_code: string | null;
  reconciled: boolean;
  reconciled_at: string | null;
  created_at: string;
}

export async function fetchPaymentFees(): Promise<PaymentFeeConfig[]> {
  const { data, error } = await supabase.rpc("get_company_payment_fees");
  if (error) throw error;
  return (data || []) as unknown as PaymentFeeConfig[];
}

export async function updatePaymentFeeConfig(
  id: string,
  payload: Pick<PaymentFeeConfig, "fee_percent" | "extra_installment_percent" | "settlement_days">,
): Promise<void> {
  const { error } = await supabase.from("payment_fee_configs").update(payload).eq("id", id);
  if (error) throw error;
}

export async function fetchGiftCards(): Promise<GiftCard[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) return [];
  const { data, error } = await supabase
    .from("gift_cards")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []) as unknown as GiftCard[];
}

export async function lookupGiftCard(code: string): Promise<GiftCard | null> {
  const companyId = await getCurrentCompanyId();
  if (!companyId || !code.trim()) return null;
  const { data, error } = await supabase
    .from("gift_cards")
    .select("*")
    .eq("company_id", companyId)
    .ilike("code", code.trim())
    .eq("active", true)
    .maybeSingle();
  if (error) throw error;
  return (data as unknown as GiftCard) ?? null;
}

export async function createGiftCard(params: {
  code: string;
  initial_balance: number;
  customer_name?: string;
}): Promise<GiftCard> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { data, error } = await supabase
    .from("gift_cards")
    .insert({
      company_id: companyId,
      code: params.code.trim().toUpperCase(),
      initial_balance: params.initial_balance,
      current_balance: params.initial_balance,
      customer_name: params.customer_name?.trim() || null,
      active: true,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as unknown as GiftCard;
}

export async function fetchCustomerCredits(): Promise<CustomerCredit[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) return [];
  const { data, error } = await supabase
    .from("customer_credits")
    .select("*")
    .eq("company_id", companyId)
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return (data || []) as unknown as CustomerCredit[];
}

export async function addCustomerCredit(params: {
  customer_key: string;
  customer_name: string;
  amount: number;
}): Promise<void> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const key = params.customer_key.trim().toLowerCase();
  const { data: existing } = await supabase
    .from("customer_credits")
    .select("*")
    .eq("company_id", companyId)
    .eq("customer_key", key)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from("customer_credits")
      .update({
        customer_name: params.customer_name.trim() || existing.customer_name,
        balance: Number(existing.balance) + params.amount,
        updated_at: new Date().toISOString(),
      })
      .eq("id", existing.id);
    if (error) throw error;
  } else {
    const { error } = await supabase.from("customer_credits").insert({
      company_id: companyId,
      customer_key: key,
      customer_name: params.customer_name.trim(),
      balance: params.amount,
    });
    if (error) throw error;
  }
}

export async function fetchSalePayments(limit = 100): Promise<SalePaymentRecord[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) return [];
  const { data, error } = await supabase
    .from("sale_payments")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []).map((row) => ({
    ...row,
    // QA 17/12: legado com net_amount zerado quebrava bruto-taxas=líquido.
    net_amount:
      Number(row.net_amount || 0) > 0
        ? Number(row.net_amount)
        : Math.max(Number(row.amount || 0) - Number(row.card_fee_amount || 0), 0),
    payment_method: (row.payment_method ?? row.method ?? "dinheiro") as AdvancedPaymentMethod,
    method: (row.method ?? null) as AdvancedPaymentMethod | null,
    status: (row.status ?? "manual_registered") as SalePaymentRecord["status"],
  }));
}

export async function togglePaymentReconciled(id: string, reconciled: boolean): Promise<void> {
  const { error } = await supabase
    .from("sale_payments")
    .update({
      reconciled,
      reconciled_at: reconciled ? new Date().toISOString() : null,
    })
    .eq("id", id);
  if (error) throw error;
}
