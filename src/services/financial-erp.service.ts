import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";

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
  due_date: string;
  paid: boolean;
  paid_at: string | null;
  reconciled: boolean;
  reconciled_at: string | null;
  notes: string | null;
  created_at: string;
  source?: "manual" | "supplier_payable" | "customer_fiado";
}

export interface CardReceivableRecord {
  id: string;
  company_id: string;
  sale_id: string | null;
  brand: string;
  modality: "debit" | "credit" | "credit_installment";
  installments: number;
  gross_amount: number;
  fee_percent: number;
  net_amount: number;
  expected_date: string;
  settled: boolean;
  settled_at: string | null;
  bank_account_id: string | null;
  created_at: string;
}

export interface DreReportData {
  periodLabel: string;
  grossRevenue: number;
  otherIncome: number;
  deductionsAndTaxes: number;
  netRevenue: number;
  cmv: number; // Custo da Mercadoria Vendida
  grossProfit: number;
  grossMarginPercent: number;
  fixedExpenses: number;
  variableExpenses: number;
  cardFees: number;
  ebitda: number;
  netProfit: number;
  netMarginPercent: number;
  byCostCenter: Array<{ name: string; total: number }>;
}

export interface CashFlowPoint {
  date: string;
  inflows: number;
  outflows: number;
  net: number;
  projectedBalance: number;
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
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const bal = Number(params.initial_balance || 0);
  const { error } = await supabase.from("bank_accounts").insert({
    company_id: companyId,
    name: params.name.trim(),
    bank_name: params.bank_name?.trim() || null,
    initial_balance: bal,
    current_balance: bal,
    active: true,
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
    supabase
      .from("supplier_payables")
      .select(
        "id, company_id, supplier_name, description, amount, due_date, paid, paid_at, created_at",
      )
      .eq("company_id", companyId)
      .eq("paid", false),
    supabase
      .from("sales")
      .select("id, company_id, customer_name, total_amount, created_at, status, payment_method")
      .eq("company_id", companyId)
      .eq("payment_method", "fiado")
      .neq("status", "cancelled"),
  ]);

  if (entriesRes.error) throw entriesRes.error;

  const manualEntries: FinancialEntryRecord[] = (
    (entriesRes.data || []) as FinancialEntryRecord[]
  ).map((item) => ({
    ...item,
    amount: Number(item.amount || 0),
    source: "manual",
  }));

  const supplierItems: FinancialEntryRecord[] = (payablesRes.data || []).map((p) => ({
    id: `sp_${p.id}`,
    company_id: p.company_id,
    kind: "expense",
    expense_type: "variable",
    category: "Fornecedores / Compras",
    cost_center_id: null,
    bank_account_id: null,
    description: p.description || `Compra Fornecedor: ${p.supplier_name || "Fornecedor"}`,
    party_name: p.supplier_name || "Fornecedor",
    document_number: null,
    amount: Number(p.amount || 0),
    due_date: p.due_date || new Date().toISOString().slice(0, 10),
    paid: Boolean(p.paid),
    paid_at: p.paid_at || null,
    reconciled: false,
    reconciled_at: null,
    notes: "Origem: Contas a Pagar de Fornecedores",
    created_at: p.created_at,
    source: "supplier_payable",
  }));

  const fiadoItems: FinancialEntryRecord[] = (fiadoRes.data || []).map((s) => ({
    id: `fiado_${s.id}`,
    company_id: s.company_id as string,
    kind: "income",
    expense_type: "variable",
    category: "Recebimento Fiado / Crediário",
    cost_center_id: null,
    bank_account_id: null,
    description: `Venda Fiado — ${s.customer_name || "Cliente"}`,
    party_name: s.customer_name || "Cliente",
    document_number: String(s.id).slice(0, 8),
    amount: Number(s.total_amount || 0),
    due_date: String(s.created_at || new Date().toISOString()).slice(0, 10),
    paid: false,
    paid_at: null,
    reconciled: false,
    reconciled_at: null,
    notes: "Origem: Venda PDV no Fiado",
    created_at: s.created_at,
    source: "customer_fiado",
  }));

  return [...manualEntries, ...supplierItems, ...fiadoItems].sort((a, b) =>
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
  notes?: string;
}) {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const amount = Number(params.amount || 0);
  const paid = Boolean(params.paid);
  const nowIso = new Date().toISOString();

  const { error } = await supabase.from("financial_entries").insert({
    company_id: companyId,
    kind: params.kind,
    expense_type: params.expense_type,
    category: params.category.trim(),
    cost_center_id: params.cost_center_id || null,
    bank_account_id: params.bank_account_id || null,
    description: params.description.trim(),
    party_name: params.party_name?.trim() || null,
    document_number: params.document_number?.trim() || null,
    amount,
    due_date: params.due_date,
    paid,
    paid_at: paid ? nowIso : null,
    reconciled: false,
    notes: params.notes?.trim() || null,
  });

  if (error) throw error;

  if (paid && params.bank_account_id) {
    await adjustBankAccountBalance(
      params.bank_account_id,
      params.kind === "income" ? amount : -amount,
    );
  }
}

export async function markEntryAsPaid(entry: FinancialEntryRecord, bankAccountId: string | null) {
  const nowIso = new Date().toISOString();

  if (entry.source === "supplier_payable") {
    const rawId = entry.id.replace("sp_", "");
    const { error } = await supabase
      .from("supplier_payables")
      .update({ paid: true, paid_at: nowIso })
      .eq("id", rawId);
    if (error) throw error;
  } else if (entry.source === "customer_fiado") {
    const rawId = entry.id.replace("fiado_", "");
    const { error } = await supabase.from("sales").update({ status: "completed" }).eq("id", rawId);
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from("financial_entries")
      .update({
        paid: true,
        paid_at: nowIso,
        bank_account_id: bankAccountId || entry.bank_account_id,
      })
      .eq("id", entry.id);
    if (error) throw error;
  }

  const targetAccount = bankAccountId || entry.bank_account_id;
  if (targetAccount) {
    await adjustBankAccountBalance(
      targetAccount,
      entry.kind === "income" ? entry.amount : -entry.amount,
    );
  }
}

export async function toggleReconcileEntry(entryId: string, reconciled: boolean) {
  const { error } = await supabase
    .from("financial_entries")
    .update({
      reconciled,
      reconciled_at: reconciled ? new Date().toISOString() : null,
    })
    .eq("id", entryId);
  if (error) throw error;
}

async function adjustBankAccountBalance(accountId: string, delta: number) {
  const { data, error } = await supabase
    .from("bank_accounts")
    .select("current_balance")
    .eq("id", accountId)
    .single();
  if (error || !data) return;

  const nextBalance = Number(data.current_balance || 0) + Number(delta || 0);
  await supabase.from("bank_accounts").update({ current_balance: nextBalance }).eq("id", accountId);
}
export async function listCardReceivables(): Promise<CardReceivableRecord[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { data, error } = await supabase
    .from("card_receivables")
    .select("*")
    .eq("company_id", companyId)
    .order("expected_date", { ascending: true });

  if (error) throw error;
  return ((data || []) as CardReceivableRecord[]).map((c) => ({
    ...c,
    gross_amount: Number(c.gross_amount || 0),
    fee_percent: Number(c.fee_percent || 0),
    net_amount: Number(c.net_amount || 0),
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

  const gross = Number(params.gross_amount || 0);
  const fee = Number(params.fee_percent || 0);
  const net = Number((gross * (1 - fee / 100)).toFixed(2));

  const { error } = await supabase.from("card_receivables").insert({
    company_id: companyId,
    sale_id: params.sale_id || null,
    brand: params.brand.trim() || "Cartão",
    modality: params.modality,
    installments: Math.max(1, Number(params.installments || 1)),
    gross_amount: gross,
    fee_percent: fee,
    net_amount: net,
    expected_date: params.expected_date,
    settled: false,
  });

  if (error) throw error;
}

export async function settleCardReceivable(
  receivable: CardReceivableRecord,
  bankAccountId: string | null,
) {
  const { error } = await supabase
    .from("card_receivables")
    .update({
      settled: true,
      settled_at: new Date().toISOString(),
      bank_account_id: bankAccountId,
    })
    .eq("id", receivable.id);

  if (error) throw error;

  if (bankAccountId) {
    await adjustBankAccountBalance(bankAccountId, receivable.net_amount);
  }
}

export async function buildDreReport(
  monthYear: string,
  entries: FinancialEntryRecord[],
  costCenters: CostCenterRecord[],
  cardReceivables: CardReceivableRecord[],
): Promise<DreReportData> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const [yearStr, monthStr] = monthYear.split("-");
  const startIso = `${yearStr}-${monthStr}-01T00:00:00.000Z`;
  const nextMonthDate = new Date(Number(yearStr), Number(monthStr), 1);
  const endIso = nextMonthDate.toISOString();

  const [salesRes, saleItemsRes] = await Promise.all([
    supabase
      .from("sales")
      .select("id, total_amount, discount_amount, payment_status, created_at")
      .eq("company_id", companyId)
      .gte("created_at", startIso)
      .lt("created_at", endIso),
    supabase
      .from("sale_items")
      .select("quantity, cost_price, sale_id, created_at, sales!inner(company_id)")
      .eq("sales.company_id", companyId)
      .gte("created_at", startIso)
      .lt("created_at", endIso),
  ]);

  // discount_amount/payment_status (sales) e created_at (sale_items) não
  // constam nos tipos gerados; a query é mantida como está e as linhas são
  // tipadas localmente com os campos consumidos abaixo.
  const sales = (
    (salesRes.data || []) as unknown as Array<{
      payment_status: string;
      total_amount: number;
    }>
  ).filter((s) => s.payment_status !== "cancelled");
  const grossRevenue = sales.reduce((acc: number, s) => acc + Number(s.total_amount || 0), 0);

  const cmv = (
    (saleItemsRes.data || []) as unknown as Array<{
      quantity: number;
      cost_price: number | null;
    }>
  ).reduce(
    (acc: number, item) => acc + Number(item.quantity || 0) * Number(item.cost_price || 0),
    0,
  );

  const monthEntries = entries.filter((e) => e.due_date.startsWith(monthYear));

  const otherIncome = monthEntries
    .filter((e) => e.kind === "income" && e.source === "manual")
    .reduce((acc, e) => acc + e.amount, 0);

  const deductionsAndTaxes = monthEntries
    .filter((e) => e.kind === "expense" && e.expense_type === "tax")
    .reduce((acc, e) => acc + e.amount, 0);

  const netRevenue = grossRevenue + otherIncome - deductionsAndTaxes;
  const grossProfit = netRevenue - cmv;
  const grossMarginPercent = netRevenue > 0 ? (grossProfit / netRevenue) * 100 : 0;

  const fixedExpenses = monthEntries
    .filter(
      (e) => e.kind === "expense" && (e.expense_type === "fixed" || e.expense_type === "payroll"),
    )
    .reduce((acc, e) => acc + e.amount, 0);

  const variableExpenses = monthEntries
    .filter((e) => e.kind === "expense" && e.expense_type === "variable")
    .reduce((acc, e) => acc + e.amount, 0);

  const cardFees = cardReceivables
    .filter((c) => c.expected_date.startsWith(monthYear))
    .reduce((acc, c) => acc + Math.max(0, c.gross_amount - c.net_amount), 0);

  const ebitda = grossProfit - fixedExpenses - variableExpenses - cardFees;
  const netProfit = ebitda;
  const netMarginPercent = netRevenue > 0 ? (netProfit / netRevenue) * 100 : 0;

  const ccMap = new Map<string, string>();
  costCenters.forEach((cc) => ccMap.set(cc.id, cc.name));

  const groupedCC = new Map<string, number>();
  monthEntries
    .filter((e) => e.kind === "expense")
    .forEach((e) => {
      const label = e.cost_center_id
        ? ccMap.get(e.cost_center_id) || "Sem Centro"
        : "Sem Centro de Custo";
      groupedCC.set(label, (groupedCC.get(label) || 0) + e.amount);
    });

  const byCostCenter = Array.from(groupedCC.entries())
    .map(([name, total]) => ({ name, total }))
    .sort((a, b) => b.total - a.total);

  return {
    periodLabel: `${monthStr}/${yearStr}`,
    grossRevenue,
    otherIncome,
    deductionsAndTaxes,
    netRevenue,
    cmv,
    grossProfit,
    grossMarginPercent,
    fixedExpenses,
    variableExpenses,
    cardFees,
    ebitda,
    netProfit,
    netMarginPercent,
    byCostCenter,
  };
}

export function buildCashFlowProjection(
  daysAhead: number,
  accounts: BankAccountRecord[],
  entries: FinancialEntryRecord[],
  cardReceivables: CardReceivableRecord[],
): CashFlowPoint[] {
  const initialBalance = accounts
    .filter((a) => a.active)
    .reduce((acc, a) => acc + a.current_balance, 0);

  const points: CashFlowPoint[] = [];
  let running = initialBalance;
  const today = new Date();

  for (let i = 0; i <= daysAhead; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    const isoDate = d.toISOString().slice(0, 10);

    const dayInflowsEntries = entries
      .filter((e) => !e.paid && e.kind === "income" && e.due_date === isoDate)
      .reduce((acc, e) => acc + e.amount, 0);

    const dayInflowsCards = cardReceivables
      .filter((c) => !c.settled && c.expected_date === isoDate)
      .reduce((acc, c) => acc + c.net_amount, 0);

    const dayOutflows = entries
      .filter((e) => !e.paid && e.kind === "expense" && e.due_date === isoDate)
      .reduce((acc, e) => acc + e.amount, 0);

    const inflows = dayInflowsEntries + dayInflowsCards;
    const net = inflows - dayOutflows;
    running += net;

    points.push({
      date: isoDate,
      inflows,
      outflows: dayOutflows,
      net,
      projectedBalance: running,
    });
  }

  return points;
}
