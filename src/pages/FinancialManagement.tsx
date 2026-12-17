import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  CreditCard,
  DollarSign,
  Landmark,
  Layers,
  Plus,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  BankAccountRecord,
  CardReceivableRecord,
  CostCenterRecord,
  DreReportData,
  FinancialEntryRecord,
  buildCashFlowProjection,
  buildDreReport,
  createBankAccount,
  createCardReceivable,
  createCostCenter,
  createFinancialEntry,
  listBankAccounts,
  listCardReceivables,
  listCostCenters,
  getCashFlowRealized,
  listFinancialEntries,
  listPendingReconciliations,
  markEntryAsPaid,
  settleCardReceivable,
  settlePendingProviderRefund,
  toggleReconcileEntry,
  transferBetweenAccounts,
  type CashFlowRealized,
  type PendingReconciliation,
} from "@/services/financial-erp.service";
import { usePermissions } from "@/hooks/usePermissions";
import { PageLoadingSkeleton } from "@/components/PageFeedback";
import { enumLabel, percentBR, plural } from "@/utils/format";

function formatBRL(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(Number(value || 0));
}

function formatDateBR(isoDate: string) {
  if (!isoDate) return "-";
  const [y, m, d] = isoDate.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export default function FinancialManagement() {
  // DRE/lucro/margem exigem can_view_profits; escrita exige licença ativa.
  const { canViewProfits, licenseCanWrite, isLoading: loadingPerms } = usePermissions();
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState("cashflow");

  const [costCenters, setCostCenters] = useState<CostCenterRecord[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccountRecord[]>([]);
  const [entries, setEntries] = useState<FinancialEntryRecord[]>([]);
  const [cardReceivables, setCardReceivables] = useState<CardReceivableRecord[]>([]);
  const [dreData, setDreData] = useState<DreReportData | null>(null);

  // Filtros
  const [projectionDays, setProjectionDays] = useState<number>(15);
  const [entryFilterKind, setEntryFilterKind] = useState<"all" | "expense" | "income">("all");
  const [entryFilterStatus, setEntryFilterStatus] = useState<"all" | "open" | "paid" | "overdue">(
    "all",
  );
  const [searchTerm, setSearchTerm] = useState("");
  const [dreMonth, setDreMonth] = useState(() => new Date().toISOString().slice(0, 7));

  // Modais
  const [newEntryOpen, setNewEntryOpen] = useState(false);
  const [newAccountOpen, setNewAccountOpen] = useState(false);
  const [newCostCenterOpen, setNewCostCenterOpen] = useState(false);
  const [newCardOpen, setNewCardOpen] = useState(false);
  const [settleModal, setSettleModal] = useState<{
    type: "entry" | "card";
    entry?: FinancialEntryRecord;
    card?: CardReceivableRecord;
  } | null>(null);
  const [selectedBankForSettle, setSelectedBankForSettle] = useState<string>("");
  const [settleMethod, setSettleMethod] = useState<string>("pix");
  const [settleAmount, setSettleAmount] = useState<string>("");
  const [settleEvidence, setSettleEvidence] = useState<string>("");
  const [pendingReconciliations, setPendingReconciliations] = useState<PendingReconciliation[]>([]);
  const [cashFlowRealized, setCashFlowRealized] = useState<CashFlowRealized | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [transferFrom, setTransferFrom] = useState<string>("");
  const [transferTo, setTransferTo] = useState<string>("");
  const [transferAmount, setTransferAmount] = useState<string>("");
  const [transferDescription, setTransferDescription] = useState<string>("");

  // Form Novo Lançamento
  const [entryKind, setEntryKind] = useState<"expense" | "income">("expense");
  const [entryExpenseType, setEntryExpenseType] = useState<
    "fixed" | "variable" | "tax" | "payroll"
  >("fixed");
  const [entryCategory, setEntryCategory] = useState("");
  const [entryCostCenterId, setEntryCostCenterId] = useState<string>("none");
  const [entryBankId, setEntryBankId] = useState<string>("none");
  const [entryDescription, setEntryDescription] = useState("");
  const [entryPartyName, setEntryPartyName] = useState("");
  const [entryDocNumber, setEntryDocNumber] = useState("");
  const [entryAmount, setEntryAmount] = useState("");
  const [entryDueDate, setEntryDueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [entryPaidNow, setEntryPaidNow] = useState(false);

  // Form Conta Bancária
  const [bankName, setBankName] = useState("");
  const [bankInstitution, setBankInstitution] = useState("");
  const [bankInitialBalance, setBankInitialBalance] = useState("0");

  // Form Centro de Custo
  const [ccName, setCcName] = useState("");
  const [ccType, setCcType] = useState<"expense" | "revenue" | "both">("expense");

  // Form Recebível Cartão
  const [cardBrand, setCardBrand] = useState("Visa / Mastercard");
  const [cardModality, setCardModality] = useState<"debit" | "credit" | "credit_installment">(
    "credit",
  );
  const [cardInstallments, setCardInstallments] = useState("1");
  const [cardGross, setCardGross] = useState("");
  const [cardFee, setCardFee] = useState("2.49");
  const [cardExpectedDate, setCardExpectedDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().slice(0, 10);
  });
  async function loadAllData() {
    try {
      setLoading(true);
      const monthStart = `${dreMonth}-01`;
      const monthEnd = new Date(Number(dreMonth.slice(0, 4)), Number(dreMonth.slice(5, 7)), 0)
        .toISOString()
        .slice(0, 10);
      const [ccs, accs, ents, cards, pending, realized] = await Promise.all([
        listCostCenters(),
        listBankAccounts(),
        listFinancialEntries(),
        listCardReceivables(),
        listPendingReconciliations().catch(() => [] as PendingReconciliation[]),
        getCashFlowRealized(monthStart, monthEnd).catch(() => null),
      ]);
      setCostCenters(ccs);
      setBankAccounts(accs);
      setEntries(ents);
      setCardReceivables(cards);
      setPendingReconciliations(pending);
      setCashFlowRealized(realized);

      if (canViewProfits) {
        const dre = await buildDreReport(dreMonth);
        setDreData(dre);
      }
    } catch (err) {
      toast.error((err as Error)?.message || "Erro ao carregar dados financeiros.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAllData();
  }, []);

  useEffect(() => {
    if (!loading && canViewProfits) {
      buildDreReport(dreMonth)
        .then(setDreData)
        .catch(() => {});
    }
  }, [dreMonth, entries, costCenters, cardReceivables, canViewProfits]);

  const todayIso = new Date().toISOString().slice(0, 10);

  const summary = useMemo(() => {
    const totalBankBalance = bankAccounts
      .filter((a) => a.active)
      .reduce((acc, a) => acc + a.current_balance, 0);

    const openReceivables = entries
      .filter((e) => !e.paid && e.kind === "income")
      .reduce((acc, e) => acc + e.remaining_amount, 0);

    const openCards = cardReceivables
      .filter((c) => !c.settled)
      .reduce((acc, c) => acc + Math.max(c.net_amount - c.settled_amount, 0), 0);

    const openPayables = entries
      .filter((e) => !e.paid && e.kind === "expense")
      .reduce((acc, e) => acc + e.remaining_amount, 0);

    const overduePayables = entries
      .filter((e) => !e.paid && e.kind === "expense" && e.due_date < todayIso)
      .reduce((acc, e) => acc + e.remaining_amount, 0);

    const overdueReceivables = entries
      .filter((e) => !e.paid && e.kind === "income" && e.due_date < todayIso)
      .reduce((acc, e) => acc + e.remaining_amount, 0);

    return {
      totalBankBalance,
      totalToReceive: openReceivables + openCards,
      openCards,
      openPayables,
      overduePayables,
      overdueReceivables,
    };
  }, [bankAccounts, entries, cardReceivables, todayIso]);

  const cashFlowSeries = useMemo(() => {
    return buildCashFlowProjection(projectionDays, bankAccounts, entries, cardReceivables);
  }, [projectionDays, bankAccounts, entries, cardReceivables]);

  const filteredEntries = useMemo(() => {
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
  }, [entries, entryFilterKind, entryFilterStatus, searchTerm, todayIso]);

  async function handleCreateEntry(e: React.FormEvent) {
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
        paid: entryPaidNow,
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
      toast.error((err as Error)?.message || "Erro ao salvar lançamento.");
    }
  }

  async function handleCreateBankAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!bankName.trim()) {
      toast.error("Informe o nome da conta ou caixa.");
      return;
    }
    try {
      await createBankAccount({
        name: bankName,
        bank_name: bankInstitution,
        initial_balance: Number(bankInitialBalance || 0),
      });
      toast.success("Conta bancária / caixa cadastrada!");
      setNewAccountOpen(false);
      setBankName("");
      setBankInstitution("");
      setBankInitialBalance("0");
      await loadAllData();
    } catch (err) {
      toast.error((err as Error)?.message || "Erro ao cadastrar conta.");
    }
  }

  async function handleCreateCostCenter(e: React.FormEvent) {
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
      toast.error((err as Error)?.message || "Erro ao criar centro de custo.");
    }
  }

  async function handleCreateCardReceivable(e: React.FormEvent) {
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
        expected_date: cardExpectedDate,
      });
      toast.success("Recebível de cartão lançado!");
      setNewCardOpen(false);
      setCardGross("");
      await loadAllData();
    } catch (err) {
      toast.error((err as Error)?.message || "Erro ao lançar recebível de cartão.");
    }
  }

  async function confirmSettle() {
    if (!settleModal) return;
    const bankId =
      selectedBankForSettle && selectedBankForSettle !== "none" ? selectedBankForSettle : null;

    try {
      if (settleModal.type === "entry" && settleModal.entry) {
        await markEntryAsPaid(settleModal.entry, bankId, {
          amount: settleAmount.trim() ? Number(settleAmount.replace(",", ".")) : undefined,
          paymentMethod: settleMethod,
          evidenceReference: settleEvidence.trim() || undefined,
        });
        toast.success("Baixa realizada com sucesso!");
      } else if (settleModal.type === "card" && settleModal.card) {
        await settleCardReceivable(settleModal.card, bankId);
        toast.success("Recebível de cartão liquidado na conta!");
      }
      setSettleModal(null);
      setSelectedBankForSettle("");
      setSettleAmount("");
      setSettleEvidence("");
      await loadAllData();
    } catch (err) {
      toast.error((err as Error)?.message || "Erro ao realizar baixa.");
    }
  }

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!transferFrom || !transferTo || transferFrom === transferTo) {
      toast.error("Selecione contas de origem e destino diferentes.");
      return;
    }
    try {
      await transferBetweenAccounts({
        fromAccountId: transferFrom,
        toAccountId: transferTo,
        amount: Number(transferAmount.replace(",", ".")),
        description: transferDescription,
      });
      toast.success("Transferência entre contas registrada (não é receita nem despesa).");
      setTransferOpen(false);
      setTransferAmount("");
      setTransferDescription("");
      await loadAllData();
    } catch (err) {
      toast.error((err as Error)?.message || "Erro ao transferir.");
    }
  }

  async function handleSettlePending(pending: PendingReconciliation) {
    if (pending.kind === "pending_cash") {
      toast.info("Reembolso em dinheiro baixa automaticamente na abertura do caixa.");
      return;
    }
    const evidence = window.prompt(
      "Referência da evidência do provedor (obrigatória para baixar o estorno):",
    );
    if (!evidence?.trim()) return;
    try {
      if (pending.kind === "pending_provider" && pending.allocation_id) {
        await settlePendingProviderRefund({
          allocationId: pending.allocation_id,
          evidenceReference: evidence,
        });
      } else if (pending.entry_id) {
        const entry = entries.find((e) => e.id === pending.entry_id);
        if (!entry) throw new Error("Título da pendência não encontrado.");
        await markEntryAsPaid(entry, null, {
          paymentMethod: "pix",
          evidenceReference: evidence,
        });
      }
      toast.success("Pendência baixada com evidência registrada.");
      await loadAllData();
    } catch (err) {
      toast.error((err as Error)?.message || "Erro ao baixar pendência.");
    }
  }

  async function handleToggleReconcile(entry: FinancialEntryRecord) {
    if (entry.source === "supplier_payable" || entry.source === "customer_fiado") {
      toast.info("Conciliação disponível para títulos do financeiro.");
      return;
    }
    try {
      await toggleReconcileEntry(entry.id, !entry.reconciled);
      toast.success(!entry.reconciled ? "Lançamento conciliado!" : "Conciliação desfeita.");
      await loadAllData();
    } catch (err) {
      toast.error((err as Error)?.message || "Erro ao conciliar.");
    }
  }
  if (loadingPerms || loading) return <PageLoadingSkeleton rows={5} cards={4} />;
  const effectiveTab = activeTab === "dre" && !canViewProfits ? "cashflow" : activeTab;

  return (
    <div className="space-y-6 p-4 md:p-6">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Gestão Financeira</h1>
          <p className="text-sm text-muted-foreground">
            Fluxo de caixa diário, contas a pagar/receber e cartões
            {canViewProfits ? " e DRE gerencial" : ""}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadAllData} disabled={loading}>
            <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!licenseCanWrite}
            onClick={() => setNewAccountOpen(true)}
          >
            <Landmark className="mr-2 h-4 w-4" />
            Nova Conta
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!licenseCanWrite}
            onClick={() => setTransferOpen(true)}
          >
            <Wallet className="mr-2 h-4 w-4" />
            Transferência
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={!licenseCanWrite}
            onClick={() => setNewCostCenterOpen(true)}
          >
            <Layers className="mr-2 h-4 w-4" />
            Centro de Custo
          </Button>
          <Button size="sm" disabled={!licenseCanWrite} onClick={() => setNewEntryOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            Novo Lançamento
          </Button>
        </div>
      </div>

      {/* Cards de Resumo */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Saldo em Contas / Caixa</CardTitle>
            <Wallet className="h-4 w-4 text-emerald-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatBRL(summary.totalBankBalance)}</div>
            <p className="text-xs text-muted-foreground">
              {plural(bankAccounts.filter((a) => a.active).length, "conta ativa", "contas ativas")}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Total a Receber</CardTitle>
            <ArrowUpCircle className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">
              {formatBRL(summary.totalToReceive)}
            </div>
            <p className="text-xs text-muted-foreground">
              Inclui {formatBRL(summary.openCards)} em cartões
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Total a Pagar</CardTitle>
            <ArrowDownCircle className="h-4 w-4 text-amber-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-600">
              {formatBRL(summary.openPayables)}
            </div>
            <p className="text-xs text-muted-foreground">
              Vencidos: {formatBRL(summary.overduePayables)}
            </p>
          </CardContent>
        </Card>

        {canViewProfits && (
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <CardTitle className="text-sm font-medium">Resultado DRE ({dreMonth})</CardTitle>
              <DollarSign className="h-4 w-4 text-primary" />
            </CardHeader>
            <CardContent>
              <div
                className={`text-2xl font-bold ${
                  (dreData?.netProfit || 0) >= 0 ? "text-emerald-600" : "text-red-600"
                }`}
              >
                {formatBRL(dreData?.netProfit || 0)}
              </div>
              <p className="text-xs text-muted-foreground">
                Margem líquida: {percentBR(dreData?.netMarginPercent || 0, 1)}
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Abas Principais */}
      <Tabs value={effectiveTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="cashflow">Fluxo de Caixa</TabsTrigger>
          <TabsTrigger value="entries">Contas a Pagar / Receber</TabsTrigger>
          <TabsTrigger value="cards">Recebíveis Cartão</TabsTrigger>
          {canViewProfits && <TabsTrigger value="dre">DRE & Centros de Custo</TabsTrigger>}
        </TabsList>

        {/* ABA 1: FLUXO DE CAIXA */}
        <TabsContent value="cashflow" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Fluxo Realizado ({dreMonth})</CardTitle>
                <CardDescription>
                  Entradas/saídas efetivas do mês. Transferência entre contas não entra.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-1 text-sm">
                {cashFlowRealized ? (
                  <>
                    <div className="flex justify-between">
                      <span>Entradas</span>
                      <span className="font-semibold text-emerald-600">
                        {formatBRL(cashFlowRealized.inflows)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Saídas</span>
                      <span className="font-semibold text-red-600">
                        - {formatBRL(cashFlowRealized.outflows)}
                      </span>
                    </div>
                    <div className="flex justify-between border-t pt-1 font-bold">
                      <span>Líquido</span>
                      <span>{formatBRL(cashFlowRealized.net)}</span>
                    </div>
                    {cashFlowRealized.byChannel.map((channel) => (
                      <div
                        key={channel.channel}
                        className="flex justify-between text-xs text-muted-foreground"
                      >
                        <span>{enumLabel(channel.channel)}</span>
                        <span>{formatBRL(channel.net)}</span>
                      </div>
                    ))}
                  </>
                ) : (
                  <p className="text-muted-foreground">Sem dados de fluxo realizado.</p>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Conciliação — Pendências</CardTitle>
                <CardDescription>
                  Estornos aguardando caixa ou evidência do provedor.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                {pendingReconciliations.length === 0 ? (
                  <p className="text-muted-foreground">Nenhuma pendência de conciliação.</p>
                ) : (
                  pendingReconciliations.map((pending) => (
                    <div
                      key={pending.allocation_id || pending.entry_id}
                      className="flex items-center justify-between rounded-lg border p-2.5"
                    >
                      <div>
                        <p className="font-medium">{pending.description}</p>
                        <p className="text-xs text-muted-foreground">
                          {enumLabel(pending.kind)} · {formatBRL(pending.amount)}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!licenseCanWrite}
                        onClick={() => handleSettlePending(pending)}
                      >
                        Baixar
                      </Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            {/* Contas Bancárias */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Contas Bancárias e Caixas</CardTitle>
                <CardDescription>Saldos atuais disponíveis</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {bankAccounts.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Nenhuma conta cadastrada. Clique em "Nova Conta".
                  </p>
                ) : (
                  bankAccounts.map((acc) => (
                    <div
                      key={acc.id}
                      className="flex items-center justify-between rounded-lg border p-3"
                    >
                      <div>
                        <p className="font-medium text-sm">{acc.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {acc.bank_name || "Caixa Interno"}
                        </p>
                      </div>
                      <span
                        className={`font-semibold text-sm ${
                          acc.current_balance >= 0 ? "text-emerald-600" : "text-red-600"
                        }`}
                      >
                        {formatBRL(acc.current_balance)}
                      </span>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {/* Projeção Diária */}
            <Card className="lg:col-span-2">
              <CardHeader className="flex flex-row items-center justify-between">
                <div>
                  <CardTitle className="text-base">Projeção Diária de Caixa</CardTitle>
                  <CardDescription>Entradas, saídas e saldo acumulado</CardDescription>
                </div>
                <Select
                  value={String(projectionDays)}
                  onValueChange={(v) => setProjectionDays(Number(v))}
                >
                  <SelectTrigger className="w-[130px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7">7 dias</SelectItem>
                    <SelectItem value="15">15 dias</SelectItem>
                    <SelectItem value="30">30 dias</SelectItem>
                  </SelectContent>
                </Select>
              </CardHeader>
              <CardContent>
                <div className="max-h-[340px] overflow-auto rounded-md border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 sticky top-0">
                      <tr className="text-left">
                        <th className="p-2.5 font-medium">Data</th>
                        <th className="p-2.5 font-medium text-right">Entradas</th>
                        <th className="p-2.5 font-medium text-right">Saídas</th>
                        <th className="p-2.5 font-medium text-right">Saldo Projetado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {cashFlowSeries.map((pt) => (
                        <tr key={pt.date} className="hover:bg-muted/30">
                          <td className="p-2.5">{formatDateBR(pt.date)}</td>
                          <td className="p-2.5 text-right text-emerald-600">
                            {pt.inflows > 0 ? `+ ${formatBRL(pt.inflows)}` : "-"}
                          </td>
                          <td className="p-2.5 text-right text-red-600">
                            {pt.outflows > 0 ? `- ${formatBRL(pt.outflows)}` : "-"}
                          </td>
                          <td
                            className={`p-2.5 text-right font-semibold ${
                              pt.projectedBalance >= 0 ? "text-foreground" : "text-red-600"
                            }`}
                          >
                            {formatBRL(pt.projectedBalance)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
        {/* ABA 2: CONTAS A PAGAR E RECEBER */}
        <TabsContent value="entries" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <CardTitle className="text-base">Contas a Pagar e Receber</CardTitle>
                  <CardDescription>
                    Lançamentos financeiros, fornecedores e fiado do PDV
                  </CardDescription>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Input
                    placeholder="Buscar descrição, pessoa..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="w-[210px]"
                  />
                  <Select
                    value={entryFilterKind}
                    onValueChange={(v) => setEntryFilterKind(v as "all" | "expense" | "income")}
                  >
                    <SelectTrigger className="w-[130px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos tipos</SelectItem>
                      <SelectItem value="expense">A Pagar</SelectItem>
                      <SelectItem value="income">A Receber</SelectItem>
                    </SelectContent>
                  </Select>

                  <Select
                    value={entryFilterStatus}
                    onValueChange={(v) =>
                      setEntryFilterStatus(v as "all" | "open" | "paid" | "overdue")
                    }
                  >
                    <SelectTrigger className="w-[130px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Todos status</SelectItem>
                      <SelectItem value="open">Em aberto</SelectItem>
                      <SelectItem value="overdue">Vencidos</SelectItem>
                      <SelectItem value="paid">Liquidados</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>

            <CardContent>
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr className="text-left">
                      <th className="p-2.5 font-medium">Vencimento</th>
                      <th className="p-2.5 font-medium">Descrição</th>
                      <th className="p-2.5 font-medium">Categoria</th>
                      <th className="p-2.5 font-medium">Status</th>
                      <th className="p-2.5 font-medium text-right">Valor</th>
                      <th className="p-2.5 font-medium text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {filteredEntries.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-6 text-center text-muted-foreground">
                          Nenhum lançamento encontrado para os filtros atuais.
                        </td>
                      </tr>
                    ) : (
                      filteredEntries.map((item) => {
                        const isOverdue = !item.paid && item.due_date < todayIso;
                        return (
                          <tr key={item.id} className="hover:bg-muted/30">
                            <td className="p-2.5 whitespace-nowrap">
                              {formatDateBR(item.due_date)}
                            </td>
                            <td className="p-2.5">
                              <div className="font-medium">{item.description}</div>
                              {item.party_name && (
                                <div className="text-xs text-muted-foreground">
                                  {item.party_name}
                                </div>
                              )}
                            </td>
                            <td className="p-2.5">{item.category}</td>
                            <td className="p-2.5">
                              {item.paid ? (
                                <Badge variant="secondary">Liquidado</Badge>
                              ) : isOverdue ? (
                                <Badge variant="destructive">Vencido</Badge>
                              ) : (
                                <Badge variant="outline">Em aberto</Badge>
                              )}
                            </td>
                            <td
                              className={`p-2.5 text-right font-semibold whitespace-nowrap ${
                                item.kind === "income" ? "text-emerald-600" : "text-red-600"
                              }`}
                            >
                              {item.kind === "income" ? "+" : "-"} {formatBRL(item.amount)}
                            </td>
                            <td className="p-2.5 text-right whitespace-nowrap">
                              <div className="flex justify-end gap-1">
                                {!item.paid && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      setSelectedBankForSettle(
                                        item.bank_account_id || bankAccounts[0]?.id || "none",
                                      );
                                      setSettleModal({ type: "entry", entry: item });
                                    }}
                                  >
                                    Baixar
                                  </Button>
                                )}
                                {item.paid && item.source === "manual" && (
                                  <Button
                                    size="sm"
                                    variant={item.reconciled ? "default" : "ghost"}
                                    onClick={() => handleToggleReconcile(item)}
                                  >
                                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                                    {item.reconciled ? "Conciliado" : "Conciliar"}
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
        {/* ABA 3: RECEBÍVEIS DE CARTÃO */}
        <TabsContent value="cards" className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-base">Recebíveis de Cartão (D+1 / D+30)</CardTitle>
                <CardDescription>
                  Controle de vendas no débito/crédito, taxas e liquidação bancária
                </CardDescription>
              </div>
              <Button size="sm" onClick={() => setNewCardOpen(true)}>
                <CreditCard className="mr-2 h-4 w-4" />
                Lançar Cartão
              </Button>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto rounded-md border">
                <table className="w-full text-sm">
                  <thead className="bg-muted/50">
                    <tr className="text-left">
                      <th className="p-2.5 font-medium">Previsão</th>
                      <th className="p-2.5 font-medium">Bandeira / Modalidade</th>
                      <th className="p-2.5 font-medium text-right">Bruto</th>
                      <th className="p-2.5 font-medium text-right">Taxa %</th>
                      <th className="p-2.5 font-medium text-right">Líquido</th>
                      <th className="p-2.5 font-medium">Status</th>
                      <th className="p-2.5 font-medium text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {cardReceivables.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-6 text-center text-muted-foreground">
                          Nenhum recebível de cartão cadastrado.
                        </td>
                      </tr>
                    ) : (
                      cardReceivables.map((c) => (
                        <tr key={c.id} className="hover:bg-muted/30">
                          <td className="p-2.5">{formatDateBR(c.expected_date)}</td>
                          <td className="p-2.5">
                            <span className="font-medium">{c.brand}</span>{" "}
                            <span className="text-xs text-muted-foreground">
                              (
                              {c.modality === "debit"
                                ? "Débito"
                                : c.modality === "credit"
                                  ? "Crédito 1x"
                                  : `Crédito ${c.installments}x`}
                              )
                            </span>
                          </td>
                          <td className="p-2.5 text-right">{formatBRL(c.gross_amount)}</td>
                          <td className="p-2.5 text-right">{percentBR(c.fee_percent, 2)}</td>
                          <td className="p-2.5 text-right font-semibold text-emerald-600">
                            {formatBRL(c.net_amount)}
                          </td>
                          <td className="p-2.5">
                            {c.settled ? (
                              <Badge variant="secondary">Liquidado</Badge>
                            ) : (
                              <Badge variant="outline">A receber</Badge>
                            )}
                          </td>
                          <td className="p-2.5 text-right">
                            {!c.settled && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setSelectedBankForSettle(bankAccounts[0]?.id || "none");
                                  setSettleModal({ type: "card", card: c });
                                }}
                              >
                                Liquidar
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
        {/* ABA 4: DRE & CENTROS DE CUSTO */}
        {canViewProfits && (
          <TabsContent value="dre" className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-3">
              {/* Demonstrativo DRE */}
              <Card className="lg:col-span-2">
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <CardTitle className="text-base">DRE Gerencial Mensal</CardTitle>
                    <CardDescription>
                      Demonstrativo do Resultado do Exercício ({dreData?.periodLabel})
                    </CardDescription>
                  </div>
                  <Input
                    type="month"
                    value={dreMonth}
                    onChange={(e) => setDreMonth(e.target.value)}
                    className="w-[165px]"
                  />
                </CardHeader>
                <CardContent>
                  {dreData ? (
                    <div className="divide-y rounded-md border text-sm">
                      <div className="flex justify-between p-3 font-medium">
                        <span>(+) Receita Bruta de Vendas</span>
                        <span>{formatBRL(dreData.grossRevenue)}</span>
                      </div>
                      <div className="flex justify-between p-3 text-red-600">
                        <span>(-) Descontos em Vendas</span>
                        <span>- {formatBRL(dreData.salesDiscounts)}</span>
                      </div>
                      <div className="flex justify-between p-3 text-red-600">
                        <span>(-) Devoluções e Estornos (dedução de receita)</span>
                        <span>- {formatBRL(dreData.refundsDeduction)}</span>
                      </div>
                      <div className="flex justify-between p-3 text-muted-foreground">
                        <span>(+) Outras Receitas Operacionais</span>
                        <span>{formatBRL(dreData.otherIncome)}</span>
                      </div>
                      <div className="flex justify-between p-3 text-red-600">
                        <span>(-) Deduções e Impostos sobre Vendas</span>
                        <span>- {formatBRL(dreData.deductionsAndTaxes)}</span>
                      </div>
                      <div className="flex justify-between bg-muted/40 p-3 font-semibold">
                        <span>(=) Receita Líquida</span>
                        <span>{formatBRL(dreData.netRevenue)}</span>
                      </div>
                      <div className="flex justify-between p-3 text-red-600">
                        <span>(-) CMV (Custo da Mercadoria Vendida)</span>
                        <span>- {formatBRL(dreData.cmv)}</span>
                      </div>
                      <div className="flex justify-between bg-muted/40 p-3 font-semibold">
                        <span>(=) Lucro Bruto ({percentBR(dreData.grossMarginPercent, 1)})</span>
                        <span>{formatBRL(dreData.grossProfit)}</span>
                      </div>
                      <div className="flex justify-between p-3 text-red-600">
                        <span>(-) Despesas Fixas e Folha</span>
                        <span>- {formatBRL(dreData.fixedExpenses)}</span>
                      </div>
                      <div className="flex justify-between p-3 text-red-600">
                        <span>(-) Despesas Variáveis</span>
                        <span>- {formatBRL(dreData.variableExpenses)}</span>
                      </div>
                      <div className="flex justify-between p-3 text-red-600">
                        <span>(-) Taxas de Cartão / Maquininha</span>
                        <span>- {formatBRL(dreData.cardFees)}</span>
                      </div>
                      <div className="flex justify-between bg-muted/60 p-3.5 text-base font-bold">
                        <span>
                          (=) Resultado Líquido ({percentBR(dreData.netMarginPercent, 1)})
                        </span>
                        <span
                          className={dreData.netProfit >= 0 ? "text-emerald-600" : "text-red-600"}
                        >
                          {formatBRL(dreData.netProfit)}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">Calculando DRE...</p>
                  )}
                </CardContent>
              </Card>

              {/* Rateio por Centro de Custo */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">Despesas por Centro de Custo</CardTitle>
                  <CardDescription>Distribuição no mês selecionado</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {!dreData || dreData.byCostCenter.length === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Nenhuma despesa lançada neste período.
                    </p>
                  ) : (
                    dreData.byCostCenter.map((item) => (
                      <div
                        key={item.name}
                        className="flex items-center justify-between rounded-lg border p-3 text-sm"
                      >
                        <span className="font-medium">{item.name}</span>
                        <span className="font-semibold text-red-600">{formatBRL(item.total)}</span>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        )}
      </Tabs>
      {/* MODAL: NOVO LANÇAMENTO */}
      <Dialog open={newEntryOpen} onOpenChange={setNewEntryOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Novo Lançamento Financeiro</DialogTitle>
            <DialogDescription>
              Registre uma conta a pagar ou a receber manualmente.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateEntry} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Tipo</Label>
                <Select
                  value={entryKind}
                  onValueChange={(v) => setEntryKind(v as "expense" | "income")}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="expense">Despesa (A Pagar)</SelectItem>
                    <SelectItem value="income">Receita (A Receber)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Classificação</Label>
                <Select
                  value={entryExpenseType}
                  onValueChange={(v) =>
                    setEntryExpenseType(v as "fixed" | "variable" | "tax" | "payroll")
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fixed">Fixa</SelectItem>
                    <SelectItem value="variable">Variável</SelectItem>
                    <SelectItem value="tax">Imposto / Taxa</SelectItem>
                    <SelectItem value="payroll">Folha de Pagamento</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Categoria *</Label>
                <Input
                  placeholder="Ex: Aluguel, Energia, Serviços"
                  value={entryCategory}
                  onChange={(e) => setEntryCategory(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label>Centro de Custo</Label>
                <Select value={entryCostCenterId} onValueChange={setEntryCostCenterId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Opcional" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Sem centro de custo</SelectItem>
                    {costCenters.map((cc) => (
                      <SelectItem key={cc.id} value={cc.id}>
                        {cc.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label>Descrição *</Label>
              <Input
                placeholder="Ex: Conta de luz loja matriz"
                value={entryDescription}
                onChange={(e) => setEntryDescription(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Fornecedor / Cliente</Label>
                <Input
                  placeholder="Opcional"
                  value={entryPartyName}
                  onChange={(e) => setEntryPartyName(e.target.value)}
                />
              </div>
              <div>
                <Label>Nº Documento / NF</Label>
                <Input
                  placeholder="Opcional"
                  value={entryDocNumber}
                  onChange={(e) => setEntryDocNumber(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Valor (R$) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="0,00"
                  value={entryAmount}
                  onChange={(e) => setEntryAmount(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label>Vencimento *</Label>
                <Input
                  type="date"
                  value={entryDueDate}
                  onChange={(e) => setEntryDueDate(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 items-end">
              <div>
                <Label>Conta Bancária / Caixa</Label>
                <Select value={entryBankId} onValueChange={setEntryBankId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Não vinculada</SelectItem>
                    {bankAccounts.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <label className="flex items-center gap-2 text-sm pb-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={entryPaidNow}
                  onChange={(e) => setEntryPaidNow(e.target.checked)}
                />
                Já está pago / recebido
              </label>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNewEntryOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit">Salvar Lançamento</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {/* MODAL: NOVA CONTA BANCÁRIA */}
      <Dialog open={newAccountOpen} onOpenChange={setNewAccountOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova Conta Bancária ou Caixa</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateBankAccount} className="space-y-3">
            <div>
              <Label>Nome da Conta / Caixa *</Label>
              <Input
                placeholder="Ex: Conta Principal, Caixa Gaveta"
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                required
              />
            </div>
            <div>
              <Label>Instituição / Banco</Label>
              <Input
                placeholder="Ex: Banco do Brasil, Itaú, Nubank"
                value={bankInstitution}
                onChange={(e) => setBankInstitution(e.target.value)}
              />
            </div>
            <div>
              <Label>Saldo Inicial (R$)</Label>
              <Input
                type="number"
                step="0.01"
                value={bankInitialBalance}
                onChange={(e) => setBankInitialBalance(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNewAccountOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit">Cadastrar</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: NOVO CENTRO DE CUSTO */}
      <Dialog open={newCostCenterOpen} onOpenChange={setNewCostCenterOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo Centro de Custo</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateCostCenter} className="space-y-3">
            <div>
              <Label>Nome *</Label>
              <Input
                placeholder="Ex: Administrativo, Loja Física, Marketing"
                value={ccName}
                onChange={(e) => setCcName(e.target.value)}
                required
              />
            </div>
            <div>
              <Label>Aplicação</Label>
              <Select
                value={ccType}
                onValueChange={(v) => setCcType(v as "expense" | "revenue" | "both")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="expense">Despesas</SelectItem>
                  <SelectItem value="revenue">Receitas</SelectItem>
                  <SelectItem value="both">Ambos</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNewCostCenterOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit">Criar</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: NOVO RECEBÍVEL DE CARTÃO */}
      <Dialog open={newCardOpen} onOpenChange={setNewCardOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Lançar Recebível de Cartão</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateCardReceivable} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Bandeira</Label>
                <Input value={cardBrand} onChange={(e) => setCardBrand(e.target.value)} />
              </div>
              <div>
                <Label>Modalidade</Label>
                <Select
                  value={cardModality}
                  onValueChange={(v) =>
                    setCardModality(v as "debit" | "credit" | "credit_installment")
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="debit">Débito</SelectItem>
                    <SelectItem value="credit">Crédito à Vista</SelectItem>
                    <SelectItem value="credit_installment">Crédito Parcelado</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <Label>Parcelas</Label>
                <Input
                  type="number"
                  min="1"
                  max="24"
                  value={cardInstallments}
                  onChange={(e) => setCardInstallments(e.target.value)}
                />
              </div>
              <div>
                <Label>Valor Bruto (R$) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={cardGross}
                  onChange={(e) => setCardGross(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label>Taxa (%)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={cardFee}
                  onChange={(e) => setCardFee(e.target.value)}
                />
              </div>
            </div>
            <div>
              <Label>Data Prevista de Recebimento *</Label>
              <Input
                type="date"
                value={cardExpectedDate}
                onChange={(e) => setCardExpectedDate(e.target.value)}
                required
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setNewCardOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit">Lançar</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: TRANSFERÊNCIA ENTRE CONTAS PRÓPRIAS */}
      <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Transferência entre Contas Próprias</DialogTitle>
            <DialogDescription>
              Movimentação interna: não é receita nem despesa e não entra no DRE/fluxo.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleTransfer} className="space-y-3">
            <div>
              <Label>Conta de origem</Label>
              <Select value={transferFrom} onValueChange={setTransferFrom}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione a origem" />
                </SelectTrigger>
                <SelectContent>
                  {bankAccounts.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name} ({formatBRL(b.current_balance)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Conta de destino</Label>
              <Select value={transferTo} onValueChange={setTransferTo}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o destino" />
                </SelectTrigger>
                <SelectContent>
                  {bankAccounts.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name} ({formatBRL(b.current_balance)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Valor (R$)</Label>
              <Input
                inputMode="decimal"
                placeholder="0,00"
                value={transferAmount}
                onChange={(e) => setTransferAmount(e.target.value)}
                required
              />
            </div>
            <div>
              <Label>Descrição</Label>
              <Input
                placeholder="Ex.: reserva, depósito de sangria"
                value={transferDescription}
                onChange={(e) => setTransferDescription(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setTransferOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit">Transferir</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: CONFIRMAR BAIXA / LIQUIDAÇÃO */}
      <Dialog open={Boolean(settleModal)} onOpenChange={() => setSettleModal(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Baixa / Liquidação</DialogTitle>
            <DialogDescription>
              Selecione a conta bancária ou caixa onde o valor será movimentado.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {settleModal?.type === "entry" && settleModal.entry && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Modalidade</Label>
                    <Select value={settleMethod} onValueChange={setSettleMethod}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pix">Pix</SelectItem>
                        <SelectItem value="dinheiro">Dinheiro (gaveta)</SelectItem>
                        <SelectItem value="transferencia">Transferência</SelectItem>
                        <SelectItem value="debito">Cartão de Débito</SelectItem>
                        <SelectItem value="credito">Cartão de Crédito</SelectItem>
                        <SelectItem value="boleto">Boleto</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Valor da baixa (vazio = saldo total)</Label>
                    <Input
                      inputMode="decimal"
                      placeholder={formatBRL(settleModal.entry.remaining_amount)}
                      value={settleAmount}
                      onChange={(e) => setSettleAmount(e.target.value)}
                    />
                  </div>
                </div>
                {settleModal.entry.source === "omnichannel_refund" && (
                  <div>
                    <Label>Evidência do provedor (obrigatória)</Label>
                    <Input
                      placeholder="Referência da devolução no provedor"
                      value={settleEvidence}
                      onChange={(e) => setSettleEvidence(e.target.value)}
                    />
                  </div>
                )}
              </>
            )}
            <div>
              <Label>Conta Bancária / Caixa</Label>
              <Select value={selectedBankForSettle} onValueChange={setSelectedBankForSettle}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione uma conta" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">
                    Sem conta (dinheiro vai para a gaveta do caixa aberto)
                  </SelectItem>
                  {bankAccounts.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name} ({formatBRL(b.current_balance)})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSettleModal(null)}>
              Cancelar
            </Button>
            <Button onClick={confirmSettle}>Confirmar Baixa</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
