import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { assertFeatureAccess } from "@/lib/feature-guard";
import { buildProjection, computeDre, remainingAmount } from "@/lib/financial-rules";

// Financeiro alimentado pelas operações (38.16): títulos nascem do checkout
// (sale_remaining, recebível de cartão por parcela), do pedido online
// (omnichannel_order), do recebimento de compra (supplier_payables) e da
// reversão (sale_refund). Baixa, transferência e DRE são do banco (RPCs);
// o frontend não ajusta saldo nem calcula resultado por conta própria.

export interface CostCenterRecord {
  id: string;
  company_id: string;
  name: string;
  type: "expense" | "revenue" | "both";
  active: boolean;
}

export interface BankAccountRecord {
  id: string;
  company_id: string;
  name: string;
  bank_name: string | null;
  initial_balance: number;
  current_balance: number;
  active: boolean;
}

export type FinancialEntrySource =
  | "manual"
  | "supplier_payable"
  | "customer_fiado"
  | "sale_remaining"
  | "sale_refund"
  | "omnichannel_order"
  | "omnichannel_refund";

export interface FinancialEntryRecord {
  id: string;
  company_id: string;
  kind: "expense" | "income";
  expense_type: "fixed" | "variable" | "tax" | "payroll";
  category: string;
  cost_center_id: string | null;
  bank_account_id: string | null;
  description: string;
  party_name: string | null;
  document_number: string | null;
  amount: number;
  settled_amount: number;
  remaining_amount: number;
  payment_method: string | null;
  due_date: string;
  competence_date: string | null;
  paid: boolean;
  paid_at: string | null;
  reconciled: boolean;
  reconciled_at: string | null;
  notes: string | null;
  created_at: string;
  source?: FinancialEntrySource;
}

export interface CardReceivableRecord {
  id: string;
  company_id: string;
  sale_id: string | null;
  brand: string;
  modality: "debit" | "credit" | "credit_installment";
  installments: number;
  installment_number: number;
  installment_count: number;
  gross_amount: number;
  fee_percent: number;
  fee_amount: number;
  net_amount: number;
  settled_amount: number;
  expected_date: string;
  settled: boolean;
  settled_at: string | null;
  bank_account_id: string | null;
  status: string;
  created_at: string;
}

export interface DreReportData {
  periodLabel: string;
  grossRevenue: number;
  salesDiscounts: number;
  refundsDeduction: number;
  otherIncome: number;
  deductionsAndTaxes: number;
  netRevenue: number;
  cmv: number;
  grossProfit: number;
  grossMarginPercent: number;
  fixedExpenses: number;
  variableExpenses: number;
  cardFees: number;
  ebitda: number;
  netProfit: number;
  netMarginPercent: number;
  onlineGrossRevenue: number;
  byCostCenter: Array<{ name: string; total: number }>;
}

export interface CashFlowPoint {
  date: string;
  inflows: number;
  outflows: number;
  net: number;
  projectedBalance: number;
}

export interface PendingReconciliation {
  kind: "pending_cash" | "pending_provider" | "omnichannel_refund";
  allocation_id: string | null;
  entry_id: string | null;
  refund_id: string | null;
  sale_id: string | null;
  method: string | null;
  amount: number;
  description: string;
  created_at: string;
}

export interface CashFlowRealized {
  from: string;
  to: string;
  inflows: number;
  outflows: number;
  net: number;
  byChannel: Array<{ channel: string; net: number; inflows: number; outflows: number }>;
}

function idempotencyKey(prefix: string): string {
  return `${prefix}:${crypto.randomUUID()}`;
}

export async function listCostCenters(): Promise<CostCenterRecord[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { data, error } = await supabase
    .from("cost_centers")
    .select("*")
    .eq("company_id", companyId)
    .order("name", { ascending: true });

  if (error) throw error;
  return (data || []) as CostCenterRecord[];
}

export async function createCostCenter(
  name: string,
  type: "expense" | "revenue" | "both" = "expense",
) {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { error } = await supabase.from("cost_centers").insert({
    company_id: companyId,
    name: name.trim(),
    type,
    active: true,
  });
  if (error) throw error;
}

export async function listBankAccounts(): Promise<BankAccountRecord[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { data, error } = await supabase
    .from("bank_accounts")
    .select("*")
    .eq("company_id", companyId)
    .order("name", { ascending: true });

  if (error) throw error;
  return ((data || []) as BankAccountRecord[]).map((b) => ({
    ...b,
    initial_balance: Number(b.initial_balance || 0),
    current_balance: Number(b.current_balance || 0),
  }));
}

export async function createBankAccount(params: {
  name: string;
  bank_name?: string;
  initial_balance: number;
}) {
  await assertFeatureAccess("financeiro");
  const { error } = await supabase.rpc("create_bank_account_tx", {
    _name: params.name.trim(),
    _bank_name: params.bank_name?.trim() || undefined,
    _initial_balance: Number(params.initial_balance || 0),
  });
  if (error) throw error;
}

export async function listFinancialEntries(): Promise<FinancialEntryRecord[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const [entriesRes, payablesRes, fiadoRes] = await Promise.all([
    supabase
      .from("financial_entries")
      .select("*")
      .eq("company_id", companyId)
      .order("due_date", { ascending: true }),
    // Conta a pagar de fornecedor inteira (paga ou não): pagar não apaga a
    // obrigação do histórico nem do DRE (custo entra pelo CMV).
    supabase
      .from("supplier_payables")
      .select("*")
      .eq("company_id", companyId)
      .order("due_date", { ascending: true }),
    // Fiado legado sem título sale_remaining (vendas anteriores à 38.13).
    supabase
      .from("sales")
      .select(
        "id, company_id, customer_name, total, amount_paid, remaining_amount, created_at, status, payment_method",
      )
      .eq("company_id", companyId)
      .eq("payment_method", "fiado")
      .neq("status", "cancelled"),
  ]);

  if (entriesRes.error) throw entriesRes.error;
  if (payablesRes.error) throw payablesRes.error;

  const operationEntries: FinancialEntryRecord[] = (entriesRes.data || []).map((item) => {
    const amount = Number(item.amount || 0);
    const settled = Number(item.settled_amount || 0);
    return {
      ...item,
      kind: item.kind as FinancialEntryRecord["kind"],
      expense_type: item.expense_type as FinancialEntryRecord["expense_type"],
      amount,
      settled_amount: settled,
      remaining_amount: remainingAmount({ amount, settledAmount: settled, paid: item.paid }),
      source: (item.source as FinancialEntrySource | null) ?? "manual",
    };
  });

  const titledSaleIds = new Set(
    (entriesRes.data || [])
      .filter((e) => e.source === "sale_remaining" && e.sale_id)
      .map((e) => e.sale_id as string),
  );

  const supplierItems: FinancialEntryRecord[] = (payablesRes.data || []).map((p) => {
    const amount = Number(p.amount || 0);
    const settled = Number(p.settled_amount || 0);
    return {
      id: `sp_${p.id}`,
      company_id: p.company_id,
      kind: "expense",
      expense_type: "variable",
      category: "Fornecedores / Compras",
      cost_center_id: null,
      bank_account_id: p.bank_account_id,
      description: p.description || `Compra Fornecedor: ${p.supplier_name || "Fornecedor"}`,
      party_name: p.supplier_name || "Fornecedor",
      document_number: p.document_number,
      amount,
      settled_amount: settled,
      remaining_amount: remainingAmount({ amount, settledAmount: settled, paid: p.paid }),
      payment_method: p.payment_method,
      due_date: p.due_date || p.created_at.slice(0, 10),
      competence_date: p.competence_date,
      paid: Boolean(p.paid),
      paid_at: p.paid_at || null,
      reconciled: false,
      reconciled_at: null,
      notes: "Origem: Contas a Pagar de Fornecedores",
      created_at: p.created_at,
      source: "supplier_payable",
    };
  });

  const fiadoItems: FinancialEntryRecord[] = (fiadoRes.data || [])
    .filter((s) => !titledSaleIds.has(s.id))
    .map((s) => {
      const amount = Math.max(
        Number(s.remaining_amount || 0) || Number(s.total || 0) - Number(s.amount_paid || 0),
        0,
      );
      return {
        id: `fiado_${s.id}`,
        company_id: s.company_id as string,
        kind: "income" as const,
        expense_type: "variable" as const,
        category: "Recebimento Fiado / Crediário",
        cost_center_id: null,
        bank_account_id: null,
        description: `Venda Fiado — ${s.customer_name || "Cliente"}`,
        party_name: s.customer_name || "Cliente",
        document_number: String(s.id).slice(0, 8),
        amount,
        settled_amount: 0,
        remaining_amount: amount,
        payment_method: null,
        due_date: String(s.created_at || new Date().toISOString()).slice(0, 10),
        competence_date: String(s.created_at || "").slice(0, 10) || null,
        paid: amount <= 0,
        paid_at: null,
        reconciled: false,
        reconciled_at: null,
        notes: "Origem: Venda PDV no Fiado (legado, sem título)",
        created_at: s.created_at,
        source: "customer_fiado" as const,
      };
    })
    .filter((item) => item.amount > 0);

  return [...operationEntries, ...supplierItems, ...fiadoItems].sort((a, b) =>
    a.due_date.localeCompare(b.due_date),
  );
}

export async function createFinancialEntry(params: {
  kind: "expense" | "income";
  expense_type: "fixed" | "variable" | "tax" | "payroll";
  category: string;
  cost_center_id?: string | null;
  bank_account_id?: string | null;
  description: string;
  party_name?: string;
  document_number?: string;
  amount: number;
  due_date: string;
  paid?: boolean;
  payment_method?: string;
  notes?: string;
}) {
  await assertFeatureAccess("financeiro");
  const { error } = await supabase.rpc("create_financial_entry_tx", {
    _kind: params.kind,
    _expense_type: params.expense_type,
    _category: params.category.trim(),
    _description: params.description.trim(),
    _amount: Number(params.amount || 0),
    _due_date: params.due_date,
    _cost_center_id: params.cost_center_id || undefined,
    _bank_account_id: params.bank_account_id || undefined,
    _party_name: params.party_name?.trim() || undefined,
    _document_number: params.document_number?.trim() || undefined,
    _paid: Boolean(params.paid),
    _payment_method: params.payment_method || undefined,
    _notes: params.notes?.trim() || undefined,
    _idempotency_key: idempotencyKey("entry"),
  });
  if (error) throw error;
}

export interface SettleOptions {
  amount?: number;
  paymentMethod?: string;
  evidenceReference?: string;
}

/**
 * Baixa transacional no banco (parcial ou total), com modalidade registrada
 * e efeito de caixa (conta vinculada ou gaveta) na mesma transação.
 */
export async function markEntryAsPaid(
  entry: FinancialEntryRecord,
  bankAccountId: string | null,
  options: SettleOptions = {},
) {
  if (entry.source === "supplier_payable") {
    const { error } = await supabase.rpc("settle_supplier_payable_tx", {
      _payable_id: entry.id.replace("sp_", ""),
      _amount: options.amount,
      _bank_account_id: bankAccountId || undefined,
      _payment_method: options.paymentMethod || undefined,
      _idempotency_key: idempotencyKey("payable-settle"),
    });
    if (error) throw error;
    return;
  }

  let entryId = entry.id;
  if (entry.source === "customer_fiado") {
    // Fiado legado ganha o título que faltava e baixa pelo caminho oficial.
    const { data, error } = await supabase.rpc("create_sale_remaining_title_tx", {
      _sale_id: entry.id.replace("fiado_", ""),
    });
    if (error) throw error;
    const created = (data || {}) as { entry?: { id?: string } };
    if (!created.entry?.id) throw new Error("Não foi possível gerar o título do fiado.");
    entryId = created.entry.id;
  }

  const { error } = await supabase.rpc("settle_financial_entry_tx", {
    _entry_id: entryId,
    _amount: options.amount,
    _bank_account_id: bankAccountId || undefined,
    _payment_method: options.paymentMethod || undefined,
    _evidence_reference: options.evidenceReference || undefined,
    _idempotency_key: idempotencyKey("entry-settle"),
  });
  if (error) throw error;
}

export async function toggleReconcileEntry(entryId: string, reconciled: boolean) {
  const { error } = await supabase.rpc("set_financial_entry_reconciled_tx", {
    _entry_id: entryId,
    _reconciled: reconciled,
  });
  if (error) throw error;
}

export async function transferBetweenAccounts(params: {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  description?: string;
}) {
  await assertFeatureAccess("financeiro");
  const { error } = await supabase.rpc("transfer_between_accounts_tx", {
    _from_account_id: params.fromAccountId,
    _to_account_id: params.toAccountId,
    _amount: Number(params.amount || 0),
    _description: params.description?.trim() || undefined,
    _idempotency_key: idempotencyKey("transfer"),
  });
  if (error) throw error;
}

export async function listPendingReconciliations(): Promise<PendingReconciliation[]> {
  const { data, error } = await supabase.rpc("list_pending_reconciliations", {});
  if (error) throw error;
  return ((data || []) as unknown as PendingReconciliation[]).map((item) => ({
    ...item,
    amount: Number(item.amount || 0),
  }));
}

export async function settlePendingProviderRefund(params: {
  allocationId: string;
  evidenceReference: string;
  bankAccountId?: string | null;
}) {
  const { error } = await supabase.rpc("settle_pending_provider_refund_tx", {
    _allocation_id: params.allocationId,
    _evidence_reference: params.evidenceReference.trim(),
    _bank_account_id: params.bankAccountId || undefined,
  });
  if (error) throw error;
}

export async function getCashFlowRealized(
  fromIso: string,
  toIso: string,
): Promise<CashFlowRealized> {
  const { data, error } = await supabase.rpc("get_cash_flow_realized", {
    _from: fromIso,
    _to: toIso,
  });
  if (error) throw error;
  const result = (data || {}) as Record<string, unknown>;
  const channels = (result["by_channel"] || []) as Array<Record<string, unknown>>;
  return {
    from: String(result["from"] || fromIso),
    to: String(result["to"] || toIso),
    inflows: Number(result["inflows"] || 0),
    outflows: Number(result["outflows"] || 0),
    net: Number(result["net"] || 0),
    byChannel: channels.map((c) => ({
      channel: String(c["channel"] || ""),
      net: Number(c["net"] || 0),
      inflows: Number(c["inflows"] || 0),
      outflows: Number(c["outflows"] || 0),
    })),
  };
}

export async function listCardReceivables(): Promise<CardReceivableRecord[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { data, error } = await supabase
    .from("card_receivables")
    .select("*")
    .eq("company_id", companyId)
    .neq("status", "cancelled")
    .order("expected_date", { ascending: true });

  if (error) throw error;
  return (data || []).map((c) => ({
    ...c,
    modality: c.modality as CardReceivableRecord["modality"],
    gross_amount: Number(c.gross_amount || 0),
    fee_percent: Number(c.fee_percent || 0),
    fee_amount: Number(c.fee_amount || 0),
    net_amount: Number(c.net_amount || 0),
    settled_amount: Number(c.settled_amount || 0),
  }));
}

export async function createCardReceivable(params: {
  brand: string;
  modality: "debit" | "credit" | "credit_installment";
  installments: number;
  gross_amount: number;
  fee_percent: number;
  expected_date: string;
  sale_id?: string | null;
}) {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");
  if (params.sale_id) {
    throw new Error("Recebível de venda nasce do checkout, não de cadastro manual.");
  }

  const gross = Number(params.gross_amount || 0);
  const fee = Number(params.fee_percent || 0);
  const net = Number((gross * (1 - fee / 100)).toFixed(2));

  const { error } = await supabase.from("card_receivables").insert({
    company_id: companyId,
    sale_id: null,
    brand: params.brand.trim() || "Cartão",
    modality: params.modality,
    installments: Math.max(1, Number(params.installments || 1)),
    gross_amount: gross,
    fee_percent: fee,
    fee_amount: Number((gross - net).toFixed(2)),
    net_amount: net,
    expected_date: params.expected_date,
    settled: false,
    status: "pending",
  });

  if (error) throw error;
}

export async function settleCardReceivable(
  receivable: CardReceivableRecord,
  bankAccountId: string | null,
) {
  const { error } = await supabase.rpc("settle_card_receivable_tx", {
    _receivable_id: receivable.id,
    _bank_account_id: bankAccountId || undefined,
    _idempotency_key: idempotencyKey("card-settle"),
  });
  if (error) throw error;
}

/**
 * DRE única do banco (vw_managerial_dre_summary via get_dre_report):
 * competência no fuso da empresa, devolução como dedução de receita,
 * CMV pelo custo histórico. Sem cálculo paralelo no frontend.
 */
export async function buildDreReport(monthYear: string): Promise<DreReportData> {
  const { data, error } = await supabase.rpc("get_dre_report", { _month: monthYear });
  if (error) throw error;
  const dre = (data || {}) as Record<string, unknown>;
  const num = (key: string) => Number(dre[key] || 0);
  const [yearStr, monthStr] = monthYear.split("-");

  const computed = computeDre({
    grossRevenue: num("gross_revenue"),
    salesDiscounts: num("sales_discounts"),
    refundsDeduction: num("refunds_deduction"),
    otherIncome: num("other_income"),
    taxes: num("taxes"),
    cmv: num("cmv_cost"),
    fixedExpenses: num("fixed_expenses"),
    variableExpenses: num("variable_expenses"),
    cardFees: num("card_fees"),
  });

  return {
    periodLabel: `${monthStr}/${yearStr}`,
    grossRevenue: num("gross_revenue"),
    salesDiscounts: num("sales_discounts"),
    refundsDeduction: num("refunds_deduction"),
    otherIncome: num("other_income"),
    deductionsAndTaxes: num("taxes"),
    netRevenue: num("net_revenue"),
    cmv: num("cmv_cost"),
    grossProfit: num("gross_profit"),
    grossMarginPercent: computed.grossMarginPercent,
    fixedExpenses: num("fixed_expenses"),
    variableExpenses: num("variable_expenses"),
    cardFees: num("card_fees"),
    ebitda: computed.netProfit,
    netProfit: computed.netProfit,
    netMarginPercent: computed.netMarginPercent,
    onlineGrossRevenue: num("online_gross_revenue"),
    byCostCenter: ((dre["by_cost_center"] || []) as Array<Record<string, unknown>>).map((cc) => ({
      name: String(cc["name"] || "Sem Centro de Custo"),
      total: Number(cc["total"] || 0),
    })),
  };
}

/**
 * Projeção de fluxo (previsão): títulos em aberto pelo saldo restante,
 * vencidos entram hoje. Separada do fluxo realizado (getCashFlowRealized).
 */
export function buildCashFlowProjection(
  daysAhead: number,
  accounts: BankAccountRecord[],
  entries: FinancialEntryRecord[],
  cardReceivables: CardReceivableRecord[],
): CashFlowPoint[] {
  const initialBalance = accounts
    .filter((a) => a.active)
    .reduce((acc, a) => acc + a.current_balance, 0);
  const todayIso = new Date().toISOString().slice(0, 10);

  return buildProjection({
    daysAhead,
    initialBalance,
    todayIso,
    titles: entries.map((e) => ({
      kind: e.kind,
      amount: e.amount,
      settledAmount: e.settled_amount,
      paid: e.paid,
      dueDate: e.due_date,
    })),
    cardReceivables: cardReceivables.map((c) => ({
      netAmount: c.net_amount,
      settledAmount: c.settled_amount,
      settled: c.settled,
      expectedDate: c.expected_date,
      status: c.status,
    })),
  });
}
