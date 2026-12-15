import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { assertFeatureAccess } from "@/lib/feature-guard";
import { fetchAllPages } from "@/services/reporting.service";

export interface CustomerRecord {
  id: string;
  company_id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  document: string | null;
  birth_date: string | null;
  address: string | null;
  neighborhood: string | null;
  city: string | null;
  delivery_notes: string | null;
  preferences: string | null;
  points_balance: number;
  cashback_balance: number;
  credit_limit: number;
  fiado_balance: number;
  consent_marketing: boolean;
  anonymized_at: string | null;
  created_at: string;
  // Métricas agregadas de compras
  total_spent?: number;
  orders_count?: number;
  last_order_at?: string | null;
}

export type LedgerKind =
  | "fiado_debit"
  | "fiado_payment"
  | "points_earn"
  | "points_redeem"
  | "cashback_earn"
  | "cashback_redeem";

export interface CustomerLedgerEntry {
  id: string;
  customer_id: string;
  kind: LedgerKind;
  amount: number;
  points: number;
  description: string | null;
  due_date: string | null;
  settled: boolean;
  created_at: string;
}

export interface DiscountCoupon {
  id: string;
  company_id: string;
  code: string;
  description: string | null;
  discount_type: "percent" | "fixed";
  discount_value: number;
  min_order_value: number;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  active: boolean;
  created_at: string;
}

export async function listCustomersWithStats(): Promise<CustomerRecord[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const [custRes, facts] = await Promise.all([
    supabase
      .from("customers")
      .select("*")
      .eq("company_id", companyId)
      .order("full_name", { ascending: true }),
    // Definição oficial (38.17): líquido da venda presencial/online pago,
    // devolução parcial pelo líquido, paginação explícita com total.
    fetchAllPages((from, to) =>
      supabase
        .from("vw_commercial_sale_facts")
        .select("customer_name, net_amount, occurred_at, counts_in_sales_count", {
          count: "exact",
        })
        .eq("company_id", companyId)
        .eq("counts_in_sales_count", true)
        .order("occurred_at", { ascending: true })
        .range(from, to),
    ),
  ]);

  if (custRes.error) throw custRes.error;

  const salesByName = new Map<string, { total: number; count: number; last: string | null }>();
  for (const s of facts.rows) {
    const key = (s.customer_name || "").trim().toLowerCase();
    if (!key) continue;
    const cur = salesByName.get(key) || { total: 0, count: 0, last: null };
    cur.total += Number(s.net_amount || 0);
    cur.count += 1;
    if (s.occurred_at && (!cur.last || new Date(s.occurred_at) > new Date(cur.last))) {
      cur.last = s.occurred_at;
    }
    salesByName.set(key, cur);
  }

  return ((custRes.data || []) as CustomerRecord[]).map((c) => {
    const stats = salesByName.get(c.full_name.trim().toLowerCase());
    return {
      ...c,
      points_balance: Number(c.points_balance || 0),
      cashback_balance: Number(c.cashback_balance || 0),
      credit_limit: Number(c.credit_limit || 0),
      fiado_balance: Number(c.fiado_balance || 0),
      total_spent: stats?.total || 0,
      orders_count: stats?.count || 0,
      last_order_at: stats?.last || null,
    };
  });
}
export async function upsertCustomer(
  payload: Partial<CustomerRecord> & { full_name: string },
): Promise<CustomerRecord> {
  await assertFeatureAccess("crm");
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const clean = {
    company_id: companyId,
    full_name: payload.full_name.trim(),
    phone: payload.phone?.trim() || null,
    email: payload.email?.trim() || null,
    document: payload.document?.trim() || null,
    birth_date: payload.birth_date || null,
    address: payload.address?.trim() || null,
    neighborhood: payload.neighborhood?.trim() || null,
    city: payload.city?.trim() || null,
    delivery_notes: payload.delivery_notes?.trim() || null,
    preferences: payload.preferences?.trim() || null,
    credit_limit: Number(payload.credit_limit || 0),
    consent_marketing: payload.consent_marketing ?? false,
    updated_at: new Date().toISOString(),
  };

  if (payload.id) {
    const { data, error } = await supabase
      .from("customers")
      .update(clean)
      .eq("id", payload.id)
      .eq("company_id", companyId)
      .select()
      .single();
    if (error) throw error;
    return data as CustomerRecord;
  }

  const { data, error } = await supabase.from("customers").insert(clean).select().single();
  if (error) throw error;
  return data as CustomerRecord;
}

export async function fetchCustomerHistoryAndLedger(customer: CustomerRecord) {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const [ledgerRes, salesRes] = await Promise.all([
    supabase
      .from("customer_ledger")
      .select("*")
      .eq("company_id", companyId)
      .eq("customer_id", customer.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("sales")
      .select("id, number, created_at, total, payment_method, status")
      .eq("company_id", companyId)
      .ilike("customer_name", customer.full_name.trim())
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  if (ledgerRes.error) throw ledgerRes.error;
  return {
    ledger: (ledgerRes.data || []) as CustomerLedgerEntry[],
    sales: (salesRes.data || []) as Array<{
      id: string;
      number: number;
      created_at: string;
      total: number;
      payment_method: string;
      status: string;
    }>,
  };
}

/**
 * Regra pura dos saldos do cliente (fiado/pontos/cashback) para um lançamento
 * do ledger. Valor/pontos negativos são rejeitados: sem isso, um
 * `fiado_payment` negativo aumentaria a dívida e um resgate negativo criaria
 * saldo. O banco continua sendo a autoridade final.
 */
export function computeCustomerLedgerBalances(params: {
  customer: Pick<
    CustomerRecord,
    "fiado_balance" | "points_balance" | "cashback_balance" | "credit_limit"
  >;
  kind: LedgerKind;
  amount?: number;
  points?: number;
}): { amount: number; points: number; fiado: number; pointsBalance: number; cashback: number } {
  const amt = Number(params.amount || 0);
  const pts = Number(params.points || 0);
  if (!Number.isFinite(amt) || amt < 0 || !Number.isFinite(pts) || pts < 0) {
    throw new Error("Valor/pontos do lançamento não podem ser negativos.");
  }

  let nextFiado = Number(params.customer.fiado_balance || 0);
  let nextPoints = Number(params.customer.points_balance || 0);
  let nextCashback = Number(params.customer.cashback_balance || 0);

  if (params.kind === "fiado_debit") {
    if (params.customer.credit_limit > 0 && nextFiado + amt > params.customer.credit_limit) {
      throw new Error(
        `Limite de crédito excedido (Limite: R$ ${params.customer.credit_limit.toFixed(2)}).`,
      );
    }
    nextFiado += amt;
  } else if (params.kind === "fiado_payment") {
    nextFiado = Math.max(0, nextFiado - amt);
  } else if (params.kind === "points_earn") {
    nextPoints += pts;
  } else if (params.kind === "points_redeem") {
    if (pts > nextPoints) throw new Error("Saldo de pontos insuficiente.");
    nextPoints -= pts;
  } else if (params.kind === "cashback_earn") {
    nextCashback += amt;
  } else if (params.kind === "cashback_redeem") {
    if (amt > nextCashback) throw new Error("Saldo de cashback insuficiente.");
    nextCashback -= amt;
  }

  return {
    amount: amt,
    points: pts,
    fiado: nextFiado,
    pointsBalance: nextPoints,
    cashback: nextCashback,
  };
}

export async function addCustomerLedgerEntry(params: {
  customer: CustomerRecord;
  kind: LedgerKind;
  amount?: number;
  points?: number;
  description: string;
  due_date?: string | null;
}) {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const {
    amount: amt,
    points: pts,
    fiado: nextFiado,
    pointsBalance: nextPoints,
    cashback: nextCashback,
  } = computeCustomerLedgerBalances(params);

  const { error: ledErr } = await supabase.from("customer_ledger").insert({
    company_id: companyId,
    customer_id: params.customer.id,
    kind: params.kind,
    amount: amt,
    points: pts,
    description: params.description.trim() || null,
    due_date: params.due_date || null,
    settled: params.kind === "fiado_payment",
  });
  if (ledErr) throw ledErr;

  const { error: upErr } = await supabase
    .from("customers")
    .update({
      fiado_balance: nextFiado,
      points_balance: nextPoints,
      cashback_balance: nextCashback,
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.customer.id)
    .eq("company_id", companyId);
  if (upErr) throw upErr;
}
export async function listDiscountCoupons(): Promise<DiscountCoupon[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { data, error } = await supabase
    .from("discount_coupons")
    .select("*")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data || []) as DiscountCoupon[];
}

export async function createDiscountCoupon(payload: {
  code: string;
  description?: string;
  discount_type: "percent" | "fixed";
  discount_value: number;
  min_order_value?: number;
  max_uses?: number | null;
  expires_at?: string | null;
}) {
  await assertFeatureAccess("crm");
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const codeClean = payload.code.trim().toUpperCase().replace(/\s+/g, "");
  if (!codeClean) throw new Error("Informe o código do cupom.");

  const { error } = await supabase.from("discount_coupons").insert({
    company_id: companyId,
    code: codeClean,
    description: payload.description?.trim() || null,
    discount_type: payload.discount_type,
    discount_value: Number(payload.discount_value || 0),
    min_order_value: Number(payload.min_order_value || 0),
    max_uses: payload.max_uses ? Number(payload.max_uses) : null,
    expires_at: payload.expires_at || null,
    active: true,
  });

  if (error) throw error;
}

export async function toggleCouponStatus(id: string, active: boolean) {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { error } = await supabase
    .from("discount_coupons")
    .update({ active })
    .eq("id", id)
    .eq("company_id", companyId);
  if (error) throw error;
}

export async function exportCustomerPersonalData(customerId: string, reason: string) {
  const { data, error } = await supabase.rpc("export_customer_personal_data", {
    p_customer_id: customerId,
    p_reason: reason,
  });
  if (error) throw error;
  return data;
}

export async function anonymizeCustomerData(
  customerId: string,
  reason = "Solicitação de exclusão/anonimização pelo titular (LGPD Art. 18, VI)",
) {
  const { data, error } = await supabase.rpc("process_customer_lgpd_erasure", {
    p_customer_id: customerId,
    p_reason: reason,
  });
  if (error) throw error;
  return data;
}

export async function recoverCustomerSnapshot(snapshotId: string, reason: string) {
  const { data, error } = await supabase.rpc("recover_customer_snapshot", {
    p_snapshot_id: snapshotId,
    p_reason: reason,
  });
  if (error) throw error;
  return data;
}
