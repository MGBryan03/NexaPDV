import { r as __toESM } from "../_runtime.mjs";
import { i as supabase, r as getCurrentCompanyId } from "./client-CXoBwr5G.mjs";
import { i as errMsg, n as brl, r as dateTime } from "./format-DnxzoqY8.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { n as cn, t as Button } from "./button-DRsC1qZi.mjs";
import { t as Input } from "./input-DUWl3pXP.mjs";
import { t as Label } from "./label-CCzcfsNp.mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { Ct as Gift, It as DollarSign, Jt as CircleCheck, Rt as CreditCard, Ut as Clock, W as Plus, Xt as CircleArrowUp, Zt as CircleArrowDown, ht as Landmark, mt as Layers, o as Wallet, q as Percent, z as RefreshCw } from "../_libs/lucide-react.mjs";
import { n as useQuery, r as useQueryClient } from "../_libs/tanstack__react-query.mjs";
import { t as Badge } from "./badge-D38b0D5K.mjs";
import { a as DialogHeader, i as DialogFooter, n as DialogContent, o as DialogTitle, r as DialogDescription, t as Dialog } from "./dialog-BPffzP9G.mjs";
import { a as CardTitle, c as SelectItem, i as CardHeader, l as SelectTrigger, n as CardContent, o as Select, r as CardDescription, s as SelectContent, t as Card, u as SelectValue } from "./select-zet38k2C.mjs";
import { t as ADVANCED_PAYMENT_LABELS } from "./payments.service-C-lD7-Dv.mjs";
import { i as TabsTrigger$1, n as TabsContent$1, r as TabsList$1, t as Tabs$1 } from "../_libs/radix-ui__react-tabs.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/financeiro-Di_FNnOH.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var Tabs = Tabs$1;
var TabsList = import_react.forwardRef(({ className, ...props }, ref) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(TabsList$1, {
	ref,
	className: cn("inline-flex h-9 items-center justify-center rounded-lg bg-muted p-1 text-muted-foreground", className),
	...props
}));
TabsList.displayName = TabsList$1.displayName;
var TabsTrigger = import_react.forwardRef(({ className, ...props }, ref) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(TabsTrigger$1, {
	ref,
	className: cn("inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1 text-sm font-medium ring-offset-background cursor-pointer transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow", className),
	...props
}));
TabsTrigger.displayName = TabsTrigger$1.displayName;
var TabsContent = import_react.forwardRef(({ className, ...props }, ref) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(TabsContent$1, {
	ref,
	className: cn("mt-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2", className),
	...props
}));
TabsContent.displayName = TabsContent$1.displayName;
async function listCostCenters() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { data, error } = await supabase.from("cost_centers").select("*").eq("company_id", companyId).order("name", { ascending: true });
	if (error) throw error;
	return data || [];
}
async function createCostCenter(name, type = "expense") {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { error } = await supabase.from("cost_centers").insert({
		company_id: companyId,
		name: name.trim(),
		type,
		active: true
	});
	if (error) throw error;
}
async function listBankAccounts() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { data, error } = await supabase.from("bank_accounts").select("*").eq("company_id", companyId).order("name", { ascending: true });
	if (error) throw error;
	return (data || []).map((b) => ({
		...b,
		initial_balance: Number(b.initial_balance || 0),
		current_balance: Number(b.current_balance || 0)
	}));
}
async function createBankAccount(params) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const bal = Number(params.initial_balance || 0);
	const { error } = await supabase.from("bank_accounts").insert({
		company_id: companyId,
		name: params.name.trim(),
		bank_name: params.bank_name?.trim() || null,
		initial_balance: bal,
		current_balance: bal,
		active: true
	});
	if (error) throw error;
}
async function listFinancialEntries() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const [entriesRes, payablesRes, fiadoRes] = await Promise.all([
		supabase.from("financial_entries").select("*").eq("company_id", companyId).order("due_date", { ascending: true }),
		supabase.from("supplier_payables").select("id, company_id, supplier_name, description, amount, due_date, paid, paid_at, created_at").eq("company_id", companyId).eq("paid", false),
		supabase.from("sales").select("id, company_id, customer_name, total_amount, created_at, payment_status").eq("company_id", companyId).eq("payment_status", "fiado")
	]);
	if (entriesRes.error) throw entriesRes.error;
	const manualEntries = (entriesRes.data || []).map((item) => ({
		...item,
		amount: Number(item.amount || 0),
		source: "manual"
	}));
	const supplierItems = (payablesRes.data || []).map((p) => ({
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
		due_date: p.due_date || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
		paid: Boolean(p.paid),
		paid_at: p.paid_at || null,
		reconciled: false,
		reconciled_at: null,
		notes: "Origem: Contas a Pagar de Fornecedores",
		created_at: p.created_at,
		source: "supplier_payable"
	}));
	const fiadoItems = (fiadoRes.data || []).map((s) => ({
		id: `fiado_${s.id}`,
		company_id: s.company_id,
		kind: "income",
		expense_type: "variable",
		category: "Recebimento Fiado / Crediário",
		cost_center_id: null,
		bank_account_id: null,
		description: `Venda Fiado — ${s.customer_name || "Cliente"}`,
		party_name: s.customer_name || "Cliente",
		document_number: String(s.id).slice(0, 8),
		amount: Number(s.total_amount || 0),
		due_date: String(s.created_at || (/* @__PURE__ */ new Date()).toISOString()).slice(0, 10),
		paid: false,
		paid_at: null,
		reconciled: false,
		reconciled_at: null,
		notes: "Origem: Venda PDV no Fiado",
		created_at: s.created_at,
		source: "customer_fiado"
	}));
	return [
		...manualEntries,
		...supplierItems,
		...fiadoItems
	].sort((a, b) => a.due_date.localeCompare(b.due_date));
}
async function createFinancialEntry(params) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const amount = Number(params.amount || 0);
	const paid = Boolean(params.paid);
	const nowIso = (/* @__PURE__ */ new Date()).toISOString();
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
		notes: params.notes?.trim() || null
	});
	if (error) throw error;
	if (paid && params.bank_account_id) await adjustBankAccountBalance(params.bank_account_id, params.kind === "income" ? amount : -amount);
}
async function markEntryAsPaid(entry, bankAccountId) {
	const nowIso = (/* @__PURE__ */ new Date()).toISOString();
	if (entry.source === "supplier_payable") {
		const rawId = entry.id.replace("sp_", "");
		const { error } = await supabase.from("supplier_payables").update({
			paid: true,
			paid_at: nowIso
		}).eq("id", rawId);
		if (error) throw error;
	} else if (entry.source === "customer_fiado") {
		const rawId = entry.id.replace("fiado_", "");
		const { error } = await supabase.from("sales").update({ payment_status: "paid" }).eq("id", rawId);
		if (error) throw error;
	} else {
		const { error } = await supabase.from("financial_entries").update({
			paid: true,
			paid_at: nowIso,
			bank_account_id: bankAccountId || entry.bank_account_id
		}).eq("id", entry.id);
		if (error) throw error;
	}
	const targetAccount = bankAccountId || entry.bank_account_id;
	if (targetAccount) await adjustBankAccountBalance(targetAccount, entry.kind === "income" ? entry.amount : -entry.amount);
}
async function toggleReconcileEntry(entryId, reconciled) {
	const { error } = await supabase.from("financial_entries").update({
		reconciled,
		reconciled_at: reconciled ? (/* @__PURE__ */ new Date()).toISOString() : null
	}).eq("id", entryId);
	if (error) throw error;
}
async function adjustBankAccountBalance(accountId, delta) {
	const { data, error } = await supabase.from("bank_accounts").select("current_balance").eq("id", accountId).single();
	if (error || !data) return;
	const nextBalance = Number(data.current_balance || 0) + Number(delta || 0);
	await supabase.from("bank_accounts").update({ current_balance: nextBalance }).eq("id", accountId);
}
async function listCardReceivables() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { data, error } = await supabase.from("card_receivables").select("*").eq("company_id", companyId).order("expected_date", { ascending: true });
	if (error) throw error;
	return (data || []).map((c) => ({
		...c,
		gross_amount: Number(c.gross_amount || 0),
		fee_percent: Number(c.fee_percent || 0),
		net_amount: Number(c.net_amount || 0)
	}));
}
async function createCardReceivable(params) {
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
		settled: false
	});
	if (error) throw error;
}
async function settleCardReceivable(receivable, bankAccountId) {
	const { error } = await supabase.from("card_receivables").update({
		settled: true,
		settled_at: (/* @__PURE__ */ new Date()).toISOString(),
		bank_account_id: bankAccountId
	}).eq("id", receivable.id);
	if (error) throw error;
	if (bankAccountId) await adjustBankAccountBalance(bankAccountId, receivable.net_amount);
}
async function buildDreReport(monthYear, entries, costCenters, cardReceivables) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const [yearStr, monthStr] = monthYear.split("-");
	const startIso = `${yearStr}-${monthStr}-01T00:00:00.000Z`;
	const endIso = new Date(Number(yearStr), Number(monthStr), 1).toISOString();
	const [salesRes, saleItemsRes] = await Promise.all([supabase.from("sales").select("id, total_amount, discount_amount, payment_status, created_at").eq("company_id", companyId).gte("created_at", startIso).lt("created_at", endIso), supabase.from("sale_items").select("quantity, cost_price, sale_id, created_at").eq("company_id", companyId).gte("created_at", startIso).lt("created_at", endIso)]);
	const grossRevenue = (salesRes.data || []).filter((s) => s.payment_status !== "cancelled").reduce((acc, s) => acc + Number(s.total_amount || 0), 0);
	const cmv = (saleItemsRes.data || []).reduce((acc, item) => acc + Number(item.quantity || 0) * Number(item.cost_price || 0), 0);
	const monthEntries = entries.filter((e) => e.due_date.startsWith(monthYear));
	const otherIncome = monthEntries.filter((e) => e.kind === "income" && e.source === "manual").reduce((acc, e) => acc + e.amount, 0);
	const deductionsAndTaxes = monthEntries.filter((e) => e.kind === "expense" && e.expense_type === "tax").reduce((acc, e) => acc + e.amount, 0);
	const netRevenue = grossRevenue + otherIncome - deductionsAndTaxes;
	const grossProfit = netRevenue - cmv;
	const grossMarginPercent = netRevenue > 0 ? grossProfit / netRevenue * 100 : 0;
	const fixedExpenses = monthEntries.filter((e) => e.kind === "expense" && (e.expense_type === "fixed" || e.expense_type === "payroll")).reduce((acc, e) => acc + e.amount, 0);
	const variableExpenses = monthEntries.filter((e) => e.kind === "expense" && e.expense_type === "variable").reduce((acc, e) => acc + e.amount, 0);
	const cardFees = cardReceivables.filter((c) => c.expected_date.startsWith(monthYear)).reduce((acc, c) => acc + Math.max(0, c.gross_amount - c.net_amount), 0);
	const ebitda = grossProfit - fixedExpenses - variableExpenses - cardFees;
	const netProfit = ebitda;
	const netMarginPercent = netRevenue > 0 ? netProfit / netRevenue * 100 : 0;
	const ccMap = /* @__PURE__ */ new Map();
	costCenters.forEach((cc) => ccMap.set(cc.id, cc.name));
	const groupedCC = /* @__PURE__ */ new Map();
	monthEntries.filter((e) => e.kind === "expense").forEach((e) => {
		const label = e.cost_center_id ? ccMap.get(e.cost_center_id) || "Sem Centro" : "Sem Centro de Custo";
		groupedCC.set(label, (groupedCC.get(label) || 0) + e.amount);
	});
	const byCostCenter = Array.from(groupedCC.entries()).map(([name, total]) => ({
		name,
		total
	})).sort((a, b) => b.total - a.total);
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
		byCostCenter
	};
}
function buildCashFlowProjection(daysAhead, accounts, entries, cardReceivables) {
	const initialBalance = accounts.filter((a) => a.active).reduce((acc, a) => acc + a.current_balance, 0);
	const points = [];
	let running = initialBalance;
	const today = /* @__PURE__ */ new Date();
	for (let i = 0; i <= daysAhead; i++) {
		const d = new Date(today);
		d.setDate(today.getDate() + i);
		const isoDate = d.toISOString().slice(0, 10);
		const dayInflowsEntries = entries.filter((e) => !e.paid && e.kind === "income" && e.due_date === isoDate).reduce((acc, e) => acc + e.amount, 0);
		const dayInflowsCards = cardReceivables.filter((c) => !c.settled && c.expected_date === isoDate).reduce((acc, c) => acc + c.net_amount, 0);
		const dayOutflows = entries.filter((e) => !e.paid && e.kind === "expense" && e.due_date === isoDate).reduce((acc, e) => acc + e.amount, 0);
		const inflows = dayInflowsEntries + dayInflowsCards;
		const net = inflows - dayOutflows;
		running += net;
		points.push({
			date: isoDate,
			inflows,
			outflows: dayOutflows,
			net,
			projectedBalance: running
		});
	}
	return points;
}
function formatBRL(value) {
	return new Intl.NumberFormat("pt-BR", {
		style: "currency",
		currency: "BRL"
	}).format(Number(value || 0));
}
function formatDateBR(isoDate) {
	if (!isoDate) return "-";
	const [y, m, d] = isoDate.slice(0, 10).split("-");
	return `${d}/${m}/${y}`;
}
function FinancialManagement() {
	const [loading, setLoading] = (0, import_react.useState)(true);
	const [activeTab, setActiveTab] = (0, import_react.useState)("cashflow");
	const [costCenters, setCostCenters] = (0, import_react.useState)([]);
	const [bankAccounts, setBankAccounts] = (0, import_react.useState)([]);
	const [entries, setEntries] = (0, import_react.useState)([]);
	const [cardReceivables, setCardReceivables] = (0, import_react.useState)([]);
	const [dreData, setDreData] = (0, import_react.useState)(null);
	const [projectionDays, setProjectionDays] = (0, import_react.useState)(15);
	const [entryFilterKind, setEntryFilterKind] = (0, import_react.useState)("all");
	const [entryFilterStatus, setEntryFilterStatus] = (0, import_react.useState)("all");
	const [searchTerm, setSearchTerm] = (0, import_react.useState)("");
	const [dreMonth, setDreMonth] = (0, import_react.useState)(() => (/* @__PURE__ */ new Date()).toISOString().slice(0, 7));
	const [newEntryOpen, setNewEntryOpen] = (0, import_react.useState)(false);
	const [newAccountOpen, setNewAccountOpen] = (0, import_react.useState)(false);
	const [newCostCenterOpen, setNewCostCenterOpen] = (0, import_react.useState)(false);
	const [newCardOpen, setNewCardOpen] = (0, import_react.useState)(false);
	const [settleModal, setSettleModal] = (0, import_react.useState)(null);
	const [selectedBankForSettle, setSelectedBankForSettle] = (0, import_react.useState)("");
	const [entryKind, setEntryKind] = (0, import_react.useState)("expense");
	const [entryExpenseType, setEntryExpenseType] = (0, import_react.useState)("fixed");
	const [entryCategory, setEntryCategory] = (0, import_react.useState)("");
	const [entryCostCenterId, setEntryCostCenterId] = (0, import_react.useState)("none");
	const [entryBankId, setEntryBankId] = (0, import_react.useState)("none");
	const [entryDescription, setEntryDescription] = (0, import_react.useState)("");
	const [entryPartyName, setEntryPartyName] = (0, import_react.useState)("");
	const [entryDocNumber, setEntryDocNumber] = (0, import_react.useState)("");
	const [entryAmount, setEntryAmount] = (0, import_react.useState)("");
	const [entryDueDate, setEntryDueDate] = (0, import_react.useState)(() => (/* @__PURE__ */ new Date()).toISOString().slice(0, 10));
	const [entryPaidNow, setEntryPaidNow] = (0, import_react.useState)(false);
	const [bankName, setBankName] = (0, import_react.useState)("");
	const [bankInstitution, setBankInstitution] = (0, import_react.useState)("");
	const [bankInitialBalance, setBankInitialBalance] = (0, import_react.useState)("0");
	const [ccName, setCcName] = (0, import_react.useState)("");
	const [ccType, setCcType] = (0, import_react.useState)("expense");
	const [cardBrand, setCardBrand] = (0, import_react.useState)("Visa / Mastercard");
	const [cardModality, setCardModality] = (0, import_react.useState)("credit");
	const [cardInstallments, setCardInstallments] = (0, import_react.useState)("1");
	const [cardGross, setCardGross] = (0, import_react.useState)("");
	const [cardFee, setCardFee] = (0, import_react.useState)("2.49");
	const [cardExpectedDate, setCardExpectedDate] = (0, import_react.useState)(() => {
		const d = /* @__PURE__ */ new Date();
		d.setDate(d.getDate() + 30);
		return d.toISOString().slice(0, 10);
	});
	async function loadAllData() {
		try {
			setLoading(true);
			const [ccs, accs, ents, cards] = await Promise.all([
				listCostCenters(),
				listBankAccounts(),
				listFinancialEntries(),
				listCardReceivables()
			]);
			setCostCenters(ccs);
			setBankAccounts(accs);
			setEntries(ents);
			setCardReceivables(cards);
			const dre = await buildDreReport(dreMonth, ents, ccs, cards);
			setDreData(dre);
		} catch (err) {
			toast.error(err?.message || "Erro ao carregar dados financeiros.");
		} finally {
			setLoading(false);
		}
	}
	(0, import_react.useEffect)(() => {
		loadAllData();
	}, []);
	(0, import_react.useEffect)(() => {
		if (!loading) buildDreReport(dreMonth, entries, costCenters, cardReceivables).then(setDreData).catch(() => {});
	}, [
		dreMonth,
		entries,
		costCenters,
		cardReceivables
	]);
	const todayIso = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
	const summary = (0, import_react.useMemo)(() => {
		const totalBankBalance = bankAccounts.filter((a) => a.active).reduce((acc, a) => acc + a.current_balance, 0);
		const openReceivables = entries.filter((e) => !e.paid && e.kind === "income").reduce((acc, e) => acc + e.amount, 0);
		const openCards = cardReceivables.filter((c) => !c.settled).reduce((acc, c) => acc + c.net_amount, 0);
		const openPayables = entries.filter((e) => !e.paid && e.kind === "expense").reduce((acc, e) => acc + e.amount, 0);
		const overduePayables = entries.filter((e) => !e.paid && e.kind === "expense" && e.due_date < todayIso).reduce((acc, e) => acc + e.amount, 0);
		const overdueReceivables = entries.filter((e) => !e.paid && e.kind === "income" && e.due_date < todayIso).reduce((acc, e) => acc + e.amount, 0);
		return {
			totalBankBalance,
			totalToReceive: openReceivables + openCards,
			openCards,
			openPayables,
			overduePayables,
			overdueReceivables
		};
	}, [
		bankAccounts,
		entries,
		cardReceivables,
		todayIso
	]);
	const cashFlowSeries = (0, import_react.useMemo)(() => {
		return buildCashFlowProjection(projectionDays, bankAccounts, entries, cardReceivables);
	}, [
		projectionDays,
		bankAccounts,
		entries,
		cardReceivables
	]);
	const filteredEntries = (0, import_react.useMemo)(() => {
		return entries.filter((e) => {
			if (entryFilterKind !== "all" && e.kind !== entryFilterKind) return false;
			if (entryFilterStatus === "open" && e.paid) return false;
			if (entryFilterStatus === "paid" && !e.paid) return false;
			if (entryFilterStatus === "overdue" && (e.paid || e.due_date >= todayIso)) return false;
			if (searchTerm.trim()) {
				const q = searchTerm.toLowerCase();
				const matchDesc = e.description.toLowerCase().includes(q);
				const matchParty = (e.party_name || "").toLowerCase().includes(q);
				const matchCat = e.category.toLowerCase().includes(q);
				if (!matchDesc && !matchParty && !matchCat) return false;
			}
			return true;
		});
	}, [
		entries,
		entryFilterKind,
		entryFilterStatus,
		searchTerm,
		todayIso
	]);
	async function handleCreateEntry(e) {
		e.preventDefault();
		if (!entryDescription.trim() || !entryCategory.trim() || Number(entryAmount) <= 0) {
			toast.error("Preencha descrição, categoria e valor maior que zero.");
			return;
		}
		try {
			await createFinancialEntry({
				kind: entryKind,
				expense_type: entryExpenseType,
				category: entryCategory,
				cost_center_id: entryCostCenterId === "none" ? null : entryCostCenterId,
				bank_account_id: entryBankId === "none" ? null : entryBankId,
				description: entryDescription,
				party_name: entryPartyName,
				document_number: entryDocNumber,
				amount: Number(entryAmount),
				due_date: entryDueDate,
				paid: entryPaidNow
			});
			toast.success("Lançamento registrado com sucesso!");
			setNewEntryOpen(false);
			setEntryDescription("");
			setEntryPartyName("");
			setEntryDocNumber("");
			setEntryAmount("");
			setEntryPaidNow(false);
			await loadAllData();
		} catch (err) {
			toast.error(err?.message || "Erro ao salvar lançamento.");
		}
	}
	async function handleCreateBankAccount(e) {
		e.preventDefault();
		if (!bankName.trim()) {
			toast.error("Informe o nome da conta ou caixa.");
			return;
		}
		try {
			await createBankAccount({
				name: bankName,
				bank_name: bankInstitution,
				initial_balance: Number(bankInitialBalance || 0)
			});
			toast.success("Conta bancária / caixa cadastrada!");
			setNewAccountOpen(false);
			setBankName("");
			setBankInstitution("");
			setBankInitialBalance("0");
			await loadAllData();
		} catch (err) {
			toast.error(err?.message || "Erro ao cadastrar conta.");
		}
	}
	async function handleCreateCostCenter(e) {
		e.preventDefault();
		if (!ccName.trim()) {
			toast.error("Informe o nome do centro de custo.");
			return;
		}
		try {
			await createCostCenter(ccName, ccType);
			toast.success("Centro de custo criado!");
			setNewCostCenterOpen(false);
			setCcName("");
			await loadAllData();
		} catch (err) {
			toast.error(err?.message || "Erro ao criar centro de custo.");
		}
	}
	async function handleCreateCardReceivable(e) {
		e.preventDefault();
		if (Number(cardGross) <= 0) {
			toast.error("Informe o valor bruto da venda no cartão.");
			return;
		}
		try {
			await createCardReceivable({
				brand: cardBrand,
				modality: cardModality,
				installments: Number(cardInstallments || 1),
				gross_amount: Number(cardGross),
				fee_percent: Number(cardFee || 0),
				expected_date: cardExpectedDate
			});
			toast.success("Recebível de cartão lançado!");
			setNewCardOpen(false);
			setCardGross("");
			await loadAllData();
		} catch (err) {
			toast.error(err?.message || "Erro ao lançar recebível de cartão.");
		}
	}
	async function confirmSettle() {
		if (!settleModal) return;
		const bankId = selectedBankForSettle && selectedBankForSettle !== "none" ? selectedBankForSettle : null;
		try {
			if (settleModal.type === "entry" && settleModal.entry) {
				await markEntryAsPaid(settleModal.entry, bankId);
				toast.success("Baixa realizada com sucesso!");
			} else if (settleModal.type === "card" && settleModal.card) {
				await settleCardReceivable(settleModal.card, bankId);
				toast.success("Recebível de cartão liquidado na conta!");
			}
			setSettleModal(null);
			setSelectedBankForSettle("");
			await loadAllData();
		} catch (err) {
			toast.error(err?.message || "Erro ao realizar baixa.");
		}
	}
	async function handleToggleReconcile(entry) {
		if (entry.source !== "manual") {
			toast.info("Conciliação disponível para lançamentos diretos do financeiro.");
			return;
		}
		try {
			await toggleReconcileEntry(entry.id, !entry.reconciled);
			toast.success(!entry.reconciled ? "Lançamento conciliado!" : "Conciliação desfeita.");
			await loadAllData();
		} catch (err) {
			toast.error(err?.message || "Erro ao conciliar.");
		}
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-6 p-4 md:p-6",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col gap-3 md:flex-row md:items-center md:justify-between",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "text-2xl font-bold tracking-tight",
					children: "Gestão Financeira"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-sm text-muted-foreground",
					children: "Fluxo de caixa diário, contas a pagar/receber, cartões e DRE gerencial."
				})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap items-center gap-2",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							variant: "outline",
							size: "sm",
							onClick: loadAllData,
							disabled: loading,
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RefreshCw, { className: `mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}` }), "Atualizar"]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							variant: "outline",
							size: "sm",
							onClick: () => setNewAccountOpen(true),
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Landmark, { className: "mr-2 h-4 w-4" }), "Nova Conta"]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							variant: "outline",
							size: "sm",
							onClick: () => setNewCostCenterOpen(true),
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Layers, { className: "mr-2 h-4 w-4" }), "Centro de Custo"]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							size: "sm",
							onClick: () => setNewEntryOpen(true),
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "mr-2 h-4 w-4" }), "Novo Lançamento"]
						})
					]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid gap-4 sm:grid-cols-2 lg:grid-cols-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Card, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(CardHeader, {
						className: "flex flex-row items-center justify-between pb-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardTitle, {
							className: "text-sm font-medium",
							children: "Saldo em Contas / Caixa"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Wallet, { className: "h-4 w-4 text-emerald-600" })]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(CardContent, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "text-2xl font-bold",
						children: formatBRL(summary.totalBankBalance)
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "text-xs text-muted-foreground",
						children: [bankAccounts.filter((a) => a.active).length, " conta(s) ativa(s)"]
					})] })] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Card, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(CardHeader, {
						className: "flex flex-row items-center justify-between pb-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardTitle, {
							className: "text-sm font-medium",
							children: "Total a Receber"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleArrowUp, { className: "h-4 w-4 text-blue-600" })]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(CardContent, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "text-2xl font-bold text-blue-600",
						children: formatBRL(summary.totalToReceive)
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "text-xs text-muted-foreground",
						children: [
							"Inclui ",
							formatBRL(summary.openCards),
							" em cartões"
						]
					})] })] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Card, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(CardHeader, {
						className: "flex flex-row items-center justify-between pb-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardTitle, {
							className: "text-sm font-medium",
							children: "Total a Pagar"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleArrowDown, { className: "h-4 w-4 text-amber-600" })]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(CardContent, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "text-2xl font-bold text-amber-600",
						children: formatBRL(summary.openPayables)
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "text-xs text-muted-foreground",
						children: ["Vencidos: ", formatBRL(summary.overduePayables)]
					})] })] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Card, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(CardHeader, {
						className: "flex flex-row items-center justify-between pb-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(CardTitle, {
							className: "text-sm font-medium",
							children: [
								"Resultado DRE (",
								dreMonth,
								")"
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DollarSign, { className: "h-4 w-4 text-primary" })]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(CardContent, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: `text-2xl font-bold ${(dreData?.netProfit || 0) >= 0 ? "text-emerald-600" : "text-red-600"}`,
						children: formatBRL(dreData?.netProfit || 0)
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
						className: "text-xs text-muted-foreground",
						children: [
							"Margem líquida: ",
							(dreData?.netMarginPercent || 0).toFixed(1),
							"%"
						]
					})] })] })
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Tabs, {
				value: activeTab,
				onValueChange: setActiveTab,
				className: "space-y-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(TabsList, {
						className: "flex flex-wrap h-auto gap-1",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TabsTrigger, {
								value: "cashflow",
								children: "Fluxo de Caixa"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TabsTrigger, {
								value: "entries",
								children: "Contas a Pagar / Receber"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TabsTrigger, {
								value: "cards",
								children: "Recebíveis Cartão"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TabsTrigger, {
								value: "dre",
								children: "DRE & Centros de Custo"
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TabsContent, {
						value: "cashflow",
						className: "space-y-4",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid gap-4 lg:grid-cols-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Card, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(CardHeader, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardTitle, {
								className: "text-base",
								children: "Contas Bancárias e Caixas"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardDescription, { children: "Saldos atuais disponíveis" })] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardContent, {
								className: "space-y-3",
								children: bankAccounts.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-sm text-muted-foreground",
									children: "Nenhuma conta cadastrada. Clique em \"Nova Conta\"."
								}) : bankAccounts.map((acc) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center justify-between rounded-lg border p-3",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
										className: "font-medium text-sm",
										children: acc.name
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
										className: "text-xs text-muted-foreground",
										children: acc.bank_name || "Caixa Interno"
									})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: `font-semibold text-sm ${acc.current_balance >= 0 ? "text-emerald-600" : "text-red-600"}`,
										children: formatBRL(acc.current_balance)
									})]
								}, acc.id))
							})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Card, {
								className: "lg:col-span-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(CardHeader, {
									className: "flex flex-row items-center justify-between",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardTitle, {
										className: "text-base",
										children: "Projeção Diária de Caixa"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardDescription, { children: "Entradas, saídas e saldo acumulado" })] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Select, {
										value: String(projectionDays),
										onValueChange: (v) => setProjectionDays(Number(v)),
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectTrigger, {
											className: "w-[130px]",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectValue, {})
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(SelectContent, { children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
												value: "7",
												children: "7 dias"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
												value: "15",
												children: "15 dias"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
												value: "30",
												children: "30 dias"
											})
										] })]
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardContent, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "max-h-[340px] overflow-auto rounded-md border",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
										className: "w-full text-sm",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
											className: "bg-muted/50 sticky top-0",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
												className: "text-left",
												children: [
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
														className: "p-2.5 font-medium",
														children: "Data"
													}),
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
														className: "p-2.5 font-medium text-right",
														children: "Entradas"
													}),
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
														className: "p-2.5 font-medium text-right",
														children: "Saídas"
													}),
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
														className: "p-2.5 font-medium text-right",
														children: "Saldo Projetado"
													})
												]
											})
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
											className: "divide-y",
											children: cashFlowSeries.map((pt) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
												className: "hover:bg-muted/30",
												children: [
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
														className: "p-2.5",
														children: formatDateBR(pt.date)
													}),
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
														className: "p-2.5 text-right text-emerald-600",
														children: pt.inflows > 0 ? `+ ${formatBRL(pt.inflows)}` : "-"
													}),
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
														className: "p-2.5 text-right text-red-600",
														children: pt.outflows > 0 ? `- ${formatBRL(pt.outflows)}` : "-"
													}),
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
														className: `p-2.5 text-right font-semibold ${pt.projectedBalance >= 0 ? "text-foreground" : "text-red-600"}`,
														children: formatBRL(pt.projectedBalance)
													})
												]
											}, pt.date))
										})]
									})
								}) })]
							})]
						})
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TabsContent, {
						value: "entries",
						className: "space-y-4",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Card, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-col gap-3 md:flex-row md:items-center md:justify-between",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardTitle, {
								className: "text-base",
								children: "Contas a Pagar e Receber"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardDescription, { children: "Lançamentos financeiros, fornecedores e fiado do PDV" })] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex flex-wrap gap-2",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										placeholder: "Buscar descrição, pessoa...",
										value: searchTerm,
										onChange: (e) => setSearchTerm(e.target.value),
										className: "w-[210px]"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Select, {
										value: entryFilterKind,
										onValueChange: (v) => setEntryFilterKind(v),
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectTrigger, {
											className: "w-[130px]",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectValue, {})
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(SelectContent, { children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
												value: "all",
												children: "Todos tipos"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
												value: "expense",
												children: "A Pagar"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
												value: "income",
												children: "A Receber"
											})
										] })]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Select, {
										value: entryFilterStatus,
										onValueChange: (v) => setEntryFilterStatus(v),
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectTrigger, {
											className: "w-[130px]",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectValue, {})
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(SelectContent, { children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
												value: "all",
												children: "Todos status"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
												value: "open",
												children: "Em aberto"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
												value: "overdue",
												children: "Vencidos"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
												value: "paid",
												children: "Liquidados"
											})
										] })]
									})
								]
							})]
						}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardContent, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "overflow-x-auto rounded-md border",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
								className: "w-full text-sm",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
									className: "bg-muted/50",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
										className: "text-left",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
												className: "p-2.5 font-medium",
												children: "Vencimento"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
												className: "p-2.5 font-medium",
												children: "Descrição"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
												className: "p-2.5 font-medium",
												children: "Categoria"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
												className: "p-2.5 font-medium",
												children: "Status"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
												className: "p-2.5 font-medium text-right",
												children: "Valor"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
												className: "p-2.5 font-medium text-right",
												children: "Ações"
											})
										]
									})
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
									className: "divide-y",
									children: filteredEntries.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										colSpan: 6,
										className: "p-6 text-center text-muted-foreground",
										children: "Nenhum lançamento encontrado para os filtros atuais."
									}) }) : filteredEntries.map((item) => {
										const isOverdue = !item.paid && item.due_date < todayIso;
										return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
											className: "hover:bg-muted/30",
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
													className: "p-2.5 whitespace-nowrap",
													children: formatDateBR(item.due_date)
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
													className: "p-2.5",
													children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
														className: "font-medium",
														children: item.description
													}), item.party_name && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
														className: "text-xs text-muted-foreground",
														children: item.party_name
													})]
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
													className: "p-2.5",
													children: item.category
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
													className: "p-2.5",
													children: item.paid ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
														variant: "secondary",
														children: "Liquidado"
													}) : isOverdue ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
														variant: "destructive",
														children: "Vencido"
													}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
														variant: "outline",
														children: "Em aberto"
													})
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
													className: `p-2.5 text-right font-semibold whitespace-nowrap ${item.kind === "income" ? "text-emerald-600" : "text-red-600"}`,
													children: [
														item.kind === "income" ? "+" : "-",
														" ",
														formatBRL(item.amount)
													]
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
													className: "p-2.5 text-right whitespace-nowrap",
													children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
														className: "flex justify-end gap-1",
														children: [!item.paid && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
															size: "sm",
															variant: "outline",
															onClick: () => {
																setSelectedBankForSettle(item.bank_account_id || bankAccounts[0]?.id || "none");
																setSettleModal({
																	type: "entry",
																	entry: item
																});
															},
															children: "Baixar"
														}), item.paid && item.source === "manual" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
															size: "sm",
															variant: item.reconciled ? "default" : "ghost",
															onClick: () => handleToggleReconcile(item),
															children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "mr-1 h-3.5 w-3.5" }), item.reconciled ? "Conciliado" : "Conciliar"]
														})]
													})
												})
											]
										}, item.id);
									})
								})]
							})
						}) })] })
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TabsContent, {
						value: "cards",
						className: "space-y-4",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Card, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(CardHeader, {
							className: "flex flex-row items-center justify-between",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardTitle, {
								className: "text-base",
								children: "Recebíveis de Cartão (D+1 / D+30)"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardDescription, { children: "Controle de vendas no débito/crédito, taxas e liquidação bancária" })] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								size: "sm",
								onClick: () => setNewCardOpen(true),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CreditCard, { className: "mr-2 h-4 w-4" }), "Lançar Cartão"]
							})]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardContent, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "overflow-x-auto rounded-md border",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
								className: "w-full text-sm",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
									className: "bg-muted/50",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
										className: "text-left",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
												className: "p-2.5 font-medium",
												children: "Previsão"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
												className: "p-2.5 font-medium",
												children: "Bandeira / Modalidade"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
												className: "p-2.5 font-medium text-right",
												children: "Bruto"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
												className: "p-2.5 font-medium text-right",
												children: "Taxa %"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
												className: "p-2.5 font-medium text-right",
												children: "Líquido"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
												className: "p-2.5 font-medium",
												children: "Status"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
												className: "p-2.5 font-medium text-right",
												children: "Ação"
											})
										]
									})
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
									className: "divide-y",
									children: cardReceivables.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										colSpan: 7,
										className: "p-6 text-center text-muted-foreground",
										children: "Nenhum recebível de cartão cadastrado."
									}) }) : cardReceivables.map((c) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
										className: "hover:bg-muted/30",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
												className: "p-2.5",
												children: formatDateBR(c.expected_date)
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
												className: "p-2.5",
												children: [
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
														className: "font-medium",
														children: c.brand
													}),
													" ",
													/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
														className: "text-xs text-muted-foreground",
														children: [
															"(",
															c.modality === "debit" ? "Débito" : c.modality === "credit" ? "Crédito 1x" : `Crédito ${c.installments}x`,
															")"
														]
													})
												]
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
												className: "p-2.5 text-right",
												children: formatBRL(c.gross_amount)
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
												className: "p-2.5 text-right",
												children: [c.fee_percent.toFixed(2), "%"]
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
												className: "p-2.5 text-right font-semibold text-emerald-600",
												children: formatBRL(c.net_amount)
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
												className: "p-2.5",
												children: c.settled ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
													variant: "secondary",
													children: "Liquidado"
												}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
													variant: "outline",
													children: "A receber"
												})
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
												className: "p-2.5 text-right",
												children: !c.settled && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
													size: "sm",
													variant: "outline",
													onClick: () => {
														setSelectedBankForSettle(bankAccounts[0]?.id || "none");
														setSettleModal({
															type: "card",
															card: c
														});
													},
													children: "Liquidar"
												})
											})
										]
									}, c.id))
								})]
							})
						}) })] })
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TabsContent, {
						value: "dre",
						className: "space-y-4",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid gap-4 lg:grid-cols-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Card, {
								className: "lg:col-span-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(CardHeader, {
									className: "flex flex-row items-center justify-between",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardTitle, {
										className: "text-base",
										children: "DRE Gerencial Mensal"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(CardDescription, { children: [
										"Demonstrativo do Resultado do Exercício (",
										dreData?.periodLabel,
										")"
									] })] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										type: "month",
										value: dreMonth,
										onChange: (e) => setDreMonth(e.target.value),
										className: "w-[165px]"
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardContent, { children: dreData ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "divide-y rounded-md border text-sm",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex justify-between p-3 font-medium",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "(+) Receita Bruta de Vendas" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: formatBRL(dreData.grossRevenue) })]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex justify-between p-3 text-muted-foreground",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "(+) Outras Receitas Operacionais" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: formatBRL(dreData.otherIncome) })]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex justify-between p-3 text-red-600",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "(-) Deduções e Impostos sobre Vendas" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: ["- ", formatBRL(dreData.deductionsAndTaxes)] })]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex justify-between bg-muted/40 p-3 font-semibold",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "(=) Receita Líquida" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: formatBRL(dreData.netRevenue) })]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex justify-between p-3 text-red-600",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "(-) CMV (Custo da Mercadoria Vendida)" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: ["- ", formatBRL(dreData.cmv)] })]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex justify-between bg-muted/40 p-3 font-semibold",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
												"(=) Lucro Bruto (",
												dreData.grossMarginPercent.toFixed(1),
												"%)"
											] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: formatBRL(dreData.grossProfit) })]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex justify-between p-3 text-red-600",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "(-) Despesas Fixas e Folha" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: ["- ", formatBRL(dreData.fixedExpenses)] })]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex justify-between p-3 text-red-600",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "(-) Despesas Variáveis" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: ["- ", formatBRL(dreData.variableExpenses)] })]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex justify-between p-3 text-red-600",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "(-) Taxas de Cartão / Maquininha" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: ["- ", formatBRL(dreData.cardFees)] })]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex justify-between bg-muted/60 p-3.5 text-base font-bold",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
												"(=) Resultado Líquido (",
												dreData.netMarginPercent.toFixed(1),
												"%)"
											] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: dreData.netProfit >= 0 ? "text-emerald-600" : "text-red-600",
												children: formatBRL(dreData.netProfit)
											})]
										})
									]
								}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-sm text-muted-foreground",
									children: "Calculando DRE..."
								}) })]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Card, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(CardHeader, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardTitle, {
								className: "text-base",
								children: "Despesas por Centro de Custo"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardDescription, { children: "Distribuição no mês selecionado" })] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardContent, {
								className: "space-y-3",
								children: !dreData || dreData.byCostCenter.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-sm text-muted-foreground",
									children: "Nenhuma despesa lançada neste período."
								}) : dreData.byCostCenter.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center justify-between rounded-lg border p-3 text-sm",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "font-medium",
										children: item.name
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "font-semibold text-red-600",
										children: formatBRL(item.total)
									})]
								}, item.name))
							})] })]
						})
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
				open: newEntryOpen,
				onOpenChange: setNewEntryOpen,
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
					className: "max-w-lg",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogHeader, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogTitle, { children: "Novo Lançamento Financeiro" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogDescription, { children: "Registre uma conta a pagar ou a receber manualmente." })] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
						onSubmit: handleCreateEntry,
						className: "space-y-3",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-2 gap-3",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Tipo" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Select, {
									value: entryKind,
									onValueChange: (v) => setEntryKind(v),
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectTrigger, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectValue, {}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(SelectContent, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
										value: "expense",
										children: "Despesa (A Pagar)"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
										value: "income",
										children: "Receita (A Receber)"
									})] })]
								})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Classificação" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Select, {
									value: entryExpenseType,
									onValueChange: (v) => setEntryExpenseType(v),
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectTrigger, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectValue, {}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(SelectContent, { children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
											value: "fixed",
											children: "Fixa"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
											value: "variable",
											children: "Variável"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
											value: "tax",
											children: "Imposto / Taxa"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
											value: "payroll",
											children: "Folha de Pagamento"
										})
									] })]
								})] })]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-2 gap-3",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Categoria *" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									placeholder: "Ex: Aluguel, Energia, Serviços",
									value: entryCategory,
									onChange: (e) => setEntryCategory(e.target.value),
									required: true
								})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Centro de Custo" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Select, {
									value: entryCostCenterId,
									onValueChange: setEntryCostCenterId,
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectTrigger, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectValue, { placeholder: "Opcional" }) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(SelectContent, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
										value: "none",
										children: "Sem centro de custo"
									}), costCenters.map((cc) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
										value: cc.id,
										children: cc.name
									}, cc.id))] })]
								})] })]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Descrição *" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								placeholder: "Ex: Conta de luz loja matriz",
								value: entryDescription,
								onChange: (e) => setEntryDescription(e.target.value),
								required: true
							})] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-2 gap-3",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Fornecedor / Cliente" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									placeholder: "Opcional",
									value: entryPartyName,
									onChange: (e) => setEntryPartyName(e.target.value)
								})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Nº Documento / NF" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									placeholder: "Opcional",
									value: entryDocNumber,
									onChange: (e) => setEntryDocNumber(e.target.value)
								})] })]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-2 gap-3",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Valor (R$) *" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									type: "number",
									step: "0.01",
									min: "0.01",
									placeholder: "0,00",
									value: entryAmount,
									onChange: (e) => setEntryAmount(e.target.value),
									required: true
								})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Vencimento *" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									type: "date",
									value: entryDueDate,
									onChange: (e) => setEntryDueDate(e.target.value),
									required: true
								})] })]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-2 gap-3 items-end",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Conta Bancária / Caixa" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Select, {
									value: entryBankId,
									onValueChange: setEntryBankId,
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectTrigger, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectValue, {}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(SelectContent, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
										value: "none",
										children: "Não vinculada"
									}), bankAccounts.map((b) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
										value: b.id,
										children: b.name
									}, b.id))] })]
								})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
									className: "flex items-center gap-2 text-sm pb-2 cursor-pointer",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
										type: "checkbox",
										checked: entryPaidNow,
										onChange: (e) => setEntryPaidNow(e.target.checked)
									}), "Já está pago / recebido"]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								type: "button",
								variant: "outline",
								onClick: () => setNewEntryOpen(false),
								children: "Cancelar"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								type: "submit",
								children: "Salvar Lançamento"
							})] })
						]
					})]
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
				open: newAccountOpen,
				onOpenChange: setNewAccountOpen,
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogTitle, { children: "Nova Conta Bancária ou Caixa" }) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
					onSubmit: handleCreateBankAccount,
					className: "space-y-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Nome da Conta / Caixa *" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							placeholder: "Ex: Conta Principal, Caixa Gaveta",
							value: bankName,
							onChange: (e) => setBankName(e.target.value),
							required: true
						})] }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Instituição / Banco" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							placeholder: "Ex: Banco do Brasil, Itaú, Nubank",
							value: bankInstitution,
							onChange: (e) => setBankInstitution(e.target.value)
						})] }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Saldo Inicial (R$)" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							type: "number",
							step: "0.01",
							value: bankInitialBalance,
							onChange: (e) => setBankInitialBalance(e.target.value)
						})] }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							type: "button",
							variant: "outline",
							onClick: () => setNewAccountOpen(false),
							children: "Cancelar"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							type: "submit",
							children: "Cadastrar"
						})] })
					]
				})] })
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
				open: newCostCenterOpen,
				onOpenChange: setNewCostCenterOpen,
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogTitle, { children: "Novo Centro de Custo" }) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
					onSubmit: handleCreateCostCenter,
					className: "space-y-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Nome *" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							placeholder: "Ex: Administrativo, Loja Física, Marketing",
							value: ccName,
							onChange: (e) => setCcName(e.target.value),
							required: true
						})] }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Aplicação" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Select, {
							value: ccType,
							onValueChange: (v) => setCcType(v),
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectTrigger, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectValue, {}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(SelectContent, { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
									value: "expense",
									children: "Despesas"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
									value: "revenue",
									children: "Receitas"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
									value: "both",
									children: "Ambos"
								})
							] })]
						})] }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							type: "button",
							variant: "outline",
							onClick: () => setNewCostCenterOpen(false),
							children: "Cancelar"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							type: "submit",
							children: "Criar"
						})] })
					]
				})] })
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
				open: newCardOpen,
				onOpenChange: setNewCardOpen,
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogTitle, { children: "Lançar Recebível de Cartão" }) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
					onSubmit: handleCreateCardReceivable,
					className: "space-y-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid grid-cols-2 gap-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Bandeira" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								value: cardBrand,
								onChange: (e) => setCardBrand(e.target.value)
							})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Modalidade" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Select, {
								value: cardModality,
								onValueChange: (v) => setCardModality(v),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectTrigger, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectValue, {}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(SelectContent, { children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
										value: "debit",
										children: "Débito"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
										value: "credit",
										children: "Crédito à Vista"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
										value: "credit_installment",
										children: "Crédito Parcelado"
									})
								] })]
							})] })]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid grid-cols-3 gap-3",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Parcelas" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									type: "number",
									min: "1",
									max: "24",
									value: cardInstallments,
									onChange: (e) => setCardInstallments(e.target.value)
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Valor Bruto (R$) *" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									type: "number",
									step: "0.01",
									min: "0.01",
									value: cardGross,
									onChange: (e) => setCardGross(e.target.value),
									required: true
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Taxa (%)" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									type: "number",
									step: "0.01",
									min: "0",
									value: cardFee,
									onChange: (e) => setCardFee(e.target.value)
								})] })
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Data Prevista de Recebimento *" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							type: "date",
							value: cardExpectedDate,
							onChange: (e) => setCardExpectedDate(e.target.value),
							required: true
						})] }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							type: "button",
							variant: "outline",
							onClick: () => setNewCardOpen(false),
							children: "Cancelar"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							type: "submit",
							children: "Lançar"
						})] })
					]
				})] })
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
				open: Boolean(settleModal),
				onOpenChange: () => setSettleModal(null),
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, { children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogHeader, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogTitle, { children: "Confirmar Baixa / Liquidação" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogDescription, { children: "Selecione a conta bancária ou caixa onde o valor será movimentado." })] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "space-y-3",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Conta Bancária / Caixa" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Select, {
							value: selectedBankForSettle,
							onValueChange: setSelectedBankForSettle,
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectTrigger, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectValue, { placeholder: "Selecione uma conta" }) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(SelectContent, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
								value: "none",
								children: "Não movimentar saldo bancário"
							}), bankAccounts.map((b) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(SelectItem, {
								value: b.id,
								children: [
									b.name,
									" (",
									formatBRL(b.current_balance),
									")"
								]
							}, b.id))] })]
						})] })
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						variant: "outline",
						onClick: () => setSettleModal(null),
						children: "Cancelar"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						onClick: confirmSettle,
						children: "Confirmar Baixa"
					})] })
				] })
			})
		]
	});
}
async function fetchPaymentFees() {
	const { data, error } = await supabase.rpc("get_company_payment_fees");
	if (error) throw error;
	return data || [];
}
async function updatePaymentFeeConfig(id, payload) {
	const { error } = await supabase.from("payment_fee_configs").update(payload).eq("id", id);
	if (error) throw error;
}
async function fetchGiftCards() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) return [];
	const { data, error } = await supabase.from("gift_cards").select("*").eq("company_id", companyId).order("created_at", { ascending: false });
	if (error) throw error;
	return data || [];
}
async function createGiftCard(params) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { data, error } = await supabase.from("gift_cards").insert({
		company_id: companyId,
		code: params.code.trim().toUpperCase(),
		initial_balance: params.initial_balance,
		current_balance: params.initial_balance,
		customer_name: params.customer_name?.trim() || null,
		active: true
	}).select("*").single();
	if (error) throw error;
	return data;
}
async function fetchCustomerCredits() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) return [];
	const { data, error } = await supabase.from("customer_credits").select("*").eq("company_id", companyId).order("updated_at", { ascending: false });
	if (error) throw error;
	return data || [];
}
async function addCustomerCredit(params) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const key = params.customer_key.trim().toLowerCase();
	const { data: existing } = await supabase.from("customer_credits").select("*").eq("company_id", companyId).eq("customer_key", key).maybeSingle();
	if (existing) {
		const { error } = await supabase.from("customer_credits").update({
			customer_name: params.customer_name.trim() || existing.customer_name,
			balance: Number(existing.balance) + params.amount,
			updated_at: (/* @__PURE__ */ new Date()).toISOString()
		}).eq("id", existing.id);
		if (error) throw error;
	} else {
		const { error } = await supabase.from("customer_credits").insert({
			company_id: companyId,
			customer_key: key,
			customer_name: params.customer_name.trim(),
			balance: params.amount
		});
		if (error) throw error;
	}
}
async function fetchSalePayments(limit = 100) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) return [];
	const { data, error } = await supabase.from("sale_payments").select("*").eq("company_id", companyId).order("created_at", { ascending: false }).limit(limit);
	if (error) throw error;
	return data || [];
}
async function togglePaymentReconciled(id, reconciled) {
	const { error } = await supabase.from("sale_payments").update({
		reconciled,
		reconciled_at: reconciled ? (/* @__PURE__ */ new Date()).toISOString() : null
	}).eq("id", id);
	if (error) throw error;
}
var parseMoney = (v) => Math.max(0, Number(v.replace(",", ".")) || 0);
function FinanceiroPage() {
	const qc = useQueryClient();
	const { data: payments = [] } = useQuery({
		queryKey: ["sale-payments"],
		queryFn: () => fetchSalePayments(150)
	});
	const { data: fees = [] } = useQuery({
		queryKey: ["payment-fee-configs"],
		queryFn: fetchPaymentFees
	});
	const { data: giftCards = [] } = useQuery({
		queryKey: ["gift-cards"],
		queryFn: fetchGiftCards
	});
	const { data: credits = [] } = useQuery({
		queryKey: ["customer-credits"],
		queryFn: fetchCustomerCredits
	});
	const [gcCode, setGcCode] = (0, import_react.useState)("");
	const [gcAmount, setGcAmount] = (0, import_react.useState)("");
	const [gcCustomer, setGcCustomer] = (0, import_react.useState)("");
	const [ccKey, setCcKey] = (0, import_react.useState)("");
	const [ccName, setCcName] = (0, import_react.useState)("");
	const [ccAmount, setCcAmount] = (0, import_react.useState)("");
	const totalBruto = payments.reduce((a, b) => a + Number(b.amount), 0);
	const totalTaxas = payments.reduce((a, b) => a + Number(b.card_fee_amount), 0);
	const totalLiquido = payments.reduce((a, b) => a + Number(b.net_amount), 0);
	const pendentesConciliacao = payments.filter((p) => !p.reconciled).length;
	async function handleToggleReconcile(id, current) {
		try {
			await togglePaymentReconciled(id, !current);
			qc.invalidateQueries({ queryKey: ["sale-payments"] });
			toast.success(!current ? "Lançamento conciliado!" : "Conciliação desmarcada.");
		} catch (e) {
			toast.error(errMsg(e));
		}
	}
	async function handleCreateGiftCard(e) {
		e.preventDefault();
		const val = parseMoney(gcAmount);
		if (!gcCode.trim() || val <= 0) return void toast.error("Informe o código e o valor do vale-presente.");
		try {
			await createGiftCard({
				code: gcCode,
				initial_balance: val,
				customer_name: gcCustomer
			});
			setGcCode("");
			setGcAmount("");
			setGcCustomer("");
			qc.invalidateQueries({ queryKey: ["gift-cards"] });
			toast.success("Vale-presente emitido com sucesso!");
		} catch (err) {
			toast.error(errMsg(err));
		}
	}
	async function handleAddCustomerCredit(e) {
		e.preventDefault();
		const val = parseMoney(ccAmount);
		if (!ccKey.trim() || !ccName.trim() || val <= 0) {
			toast.error("Preencha telefone/ID, nome do cliente e valor.");
			return;
		}
		try {
			await addCustomerCredit({
				customer_key: ccKey,
				customer_name: ccName,
				amount: val
			});
			setCcKey("");
			setCcName("");
			setCcAmount("");
			qc.invalidateQueries({ queryKey: ["customer-credits"] });
			toast.success("Crédito adicionado ao cliente!");
		} catch (err) {
			toast.error(errMsg(err));
		}
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "space-y-6",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Tabs, {
			defaultValue: "erp",
			className: "w-full",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b pb-4",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "text-3xl font-bold uppercase tracking-tight",
						children: "Módulo Financeiro"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-sm text-muted-foreground",
						children: "Gestão financeira completa, fluxo de caixa, DRE e conciliação de vendas PDV."
					})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(TabsList, {
						className: "h-11",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TabsTrigger, {
							value: "erp",
							className: "px-4 font-semibold",
							children: "Gestão Financeira (ERP)"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(TabsTrigger, {
							value: "pdv-conciliacao",
							className: "px-4 font-semibold",
							children: "Conciliação PDV, Taxas & Vales"
						})]
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TabsContent, {
					value: "erp",
					className: "pt-2",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(FinancialManagement, {})
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(TabsContent, {
					value: "pdv-conciliacao",
					className: "space-y-6 pt-4",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-4",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "rounded-xl border bg-card p-4",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-xs uppercase text-muted-foreground",
									children: "Total Bruto Recebido"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "font-display text-2xl font-bold",
									children: brl(totalBruto)
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "rounded-xl border bg-card p-4",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-xs uppercase text-muted-foreground",
									children: "Taxas de Maquininha"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "font-display text-2xl font-bold text-amber-400",
									children: ["-", brl(totalTaxas)]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "rounded-xl border bg-card p-4",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-xs uppercase text-muted-foreground",
									children: "Líquido a Receber"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "font-display text-2xl font-bold text-emerald-400",
									children: brl(totalLiquido)
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "rounded-xl border bg-card p-4",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-xs uppercase text-muted-foreground",
									children: "Pendentes de Conciliação"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "font-display text-2xl font-bold text-primary",
									children: pendentesConciliacao
								})]
							})
						]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Tabs, {
						defaultValue: "reconciliation",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(TabsList, { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(TabsTrigger, {
									value: "reconciliation",
									className: "gap-1.5",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CreditCard, { className: "h-4 w-4" }),
										" Conciliação (",
										payments.length,
										")"
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(TabsTrigger, {
									value: "fees",
									className: "gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Percent, { className: "h-4 w-4" }), " Taxas de Cartão"]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(TabsTrigger, {
									value: "giftcards",
									className: "gap-1.5",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Gift, { className: "h-4 w-4" }),
										" Vales-Presente (",
										giftCards.length,
										")"
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(TabsTrigger, {
									value: "credits",
									className: "gap-1.5",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Wallet, { className: "h-4 w-4" }),
										" Crédito de Clientes (",
										credits.length,
										")"
									]
								})
							] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TabsContent, {
								value: "reconciliation",
								className: "pt-4",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "overflow-x-auto rounded-xl border bg-card",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
										className: "w-full text-sm",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
											className: "border-b text-left text-muted-foreground",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
													className: "p-3",
													children: "Data"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "Modalidade" }),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
													className: "text-right",
													children: "Bruto"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
													className: "text-right",
													children: "Taxa"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
													className: "text-right",
													children: "Líquido"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
													className: "text-right",
													children: "Conciliação"
												})
											] })
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: payments.map((p) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
											className: "border-b last:border-0",
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
													className: "p-3 text-xs",
													children: dateTime(p.created_at)
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													className: "font-medium",
													children: ADVANCED_PAYMENT_LABELS[p.payment_method] || p.payment_method
												}), p.installments > 1 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
													className: "text-xs text-muted-foreground",
													children: [
														" ",
														"(",
														p.installments,
														"x)"
													]
												})] }),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
													className: "text-right font-mono",
													children: brl(p.amount)
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
													className: "text-right font-mono text-xs text-amber-400",
													children: p.card_fee_amount > 0 ? `-${brl(p.card_fee_amount)} (${p.card_fee_percent}%)` : "—"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
													className: "text-right font-mono font-semibold text-emerald-400",
													children: brl(p.net_amount)
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
													className: "p-2 text-right",
													children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
														size: "sm",
														variant: p.reconciled ? "secondary" : "outline",
														onClick: () => handleToggleReconcile(p.id, p.reconciled),
														children: p.reconciled ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
															/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "h-3.5 w-3.5 mr-1 text-emerald-400" }),
															" ",
															"Conciliado"
														] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Clock, { className: "h-3.5 w-3.5 mr-1" }), " Conferir"] })
													})
												})
											]
										}, p.id)) })]
									})
								})
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TabsContent, {
								value: "fees",
								className: "pt-4",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-3",
									children: fees.map((f) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "rounded-xl border bg-card p-4 space-y-3",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "font-bold",
											children: ADVANCED_PAYMENT_LABELS[f.payment_method] || f.payment_method
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "grid grid-cols-2 gap-2 text-xs",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "text-muted-foreground",
												children: "Taxa Base (%)"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
												type: "number",
												step: "0.01",
												defaultValue: f.fee_percent,
												onBlur: (e) => updatePaymentFeeConfig(f.id, {
													fee_percent: Number(e.target.value) || 0,
													extra_installment_percent: f.extra_installment_percent,
													settlement_days: f.settlement_days
												}).then(() => {
													qc.invalidateQueries({ queryKey: ["payment-fee-configs"] });
													toast.success("Taxa atualizada!");
												})
											})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "text-muted-foreground",
												children: "Adic. por Parcela (%)"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
												type: "number",
												step: "0.01",
												defaultValue: f.extra_installment_percent,
												onBlur: (e) => updatePaymentFeeConfig(f.id, {
													fee_percent: f.fee_percent,
													extra_installment_percent: Number(e.target.value) || 0,
													settlement_days: f.settlement_days
												}).then(() => {
													qc.invalidateQueries({ queryKey: ["payment-fee-configs"] });
													toast.success("Taxa por parcela atualizada!");
												})
											})] })]
										})]
									}, f.id))
								})
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(TabsContent, {
								value: "giftcards",
								className: "pt-4 space-y-4",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
									onSubmit: handleCreateGiftCard,
									className: "flex flex-wrap gap-2 rounded-xl border bg-card p-4",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											placeholder: "Código (ex: VALE-100)",
											value: gcCode,
											onChange: (e) => setGcCode(e.target.value),
											className: "w-44 uppercase"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											placeholder: "Valor (R$)",
											inputMode: "decimal",
											value: gcAmount,
											onChange: (e) => setGcAmount(e.target.value),
											className: "w-32"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											placeholder: "Cliente beneficiado (opcional)",
											value: gcCustomer,
											onChange: (e) => setGcCustomer(e.target.value),
											className: "flex-1 min-w-[180px]"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
											type: "submit",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "h-4 w-4 mr-1" }), " Emitir Vale-Presente"]
										})
									]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-3",
									children: giftCards.map((gc) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "rounded-xl border bg-card p-4 space-y-1",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "flex items-center justify-between",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													className: "font-mono font-bold text-primary",
													children: gc.code
												}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
													variant: gc.active ? "default" : "secondary",
													children: gc.active ? "Ativo" : "Utilizado"
												})]
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
												className: "text-xs text-muted-foreground",
												children: gc.customer_name || "Portador"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "pt-1 text-sm",
												children: [
													"Saldo:",
													" ",
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
														className: "font-bold text-emerald-400",
														children: brl(gc.current_balance)
													}),
													" ",
													/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
														className: "text-xs text-muted-foreground",
														children: ["/ ", brl(gc.initial_balance)]
													})
												]
											})
										]
									}, gc.id))
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(TabsContent, {
								value: "credits",
								className: "pt-4 space-y-4",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
									onSubmit: handleAddCustomerCredit,
									className: "flex flex-wrap gap-2 rounded-xl border bg-card p-4",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											placeholder: "Telefone ou ID do cliente",
											value: ccKey,
											onChange: (e) => setCcKey(e.target.value),
											className: "w-48"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											placeholder: "Nome do cliente",
											value: ccName,
											onChange: (e) => setCcName(e.target.value),
											className: "flex-1 min-w-[180px]"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											placeholder: "Crédito a adicionar (R$)",
											inputMode: "decimal",
											value: ccAmount,
											onChange: (e) => setCcAmount(e.target.value),
											className: "w-40"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
											type: "submit",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "h-4 w-4 mr-1" }), " Adicionar Crédito"]
										})
									]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-3",
									children: credits.map((c) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "rounded-xl border bg-card p-4",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
												className: "font-bold",
												children: c.customer_name
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
												className: "text-xs text-muted-foreground font-mono",
												children: c.customer_key
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
												className: "mt-2 text-lg font-bold text-emerald-400",
												children: brl(c.balance)
											})
										]
									}, c.id))
								})]
							})
						]
					})]
				})
			]
		})
	});
}
//#endregion
export { FinanceiroPage as component };
