import { useMemo, useState } from "react";
import { FeatureGate } from "@/components/FeatureGate";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Truck,
  PackageCheck,
  Sparkles,
  Scale,
  Wallet,
  Building2,
  CheckCircle2,
  Edit3,
  ThumbsUp,
  XCircle,
} from "lucide-react";
import {
  approvePurchaseOrder,
  cancelPurchaseOrder,
  fetchCostComparisonAndSuggestions,
  listPurchaseOrders,
  listSupplierPayables,
  listSuppliers,
  markPayableAsPaid,
  upsertSupplier,
  type PurchaseOrderRecord,
  type SupplierRecord,
} from "@/services/purchasing.service";
import {
  PurchaseOrderModal,
  type DraftPurchaseItem,
} from "@/features/purchasing/PurchaseOrderModal";
import { ReceivePurchaseModal } from "@/features/purchasing/ReceivePurchaseModal";
import { canCancelOrder, canReceiveOrder } from "@/lib/purchasing-rules";

const PURCHASE_STATUS_LABEL: Record<PurchaseOrderRecord["status"], string> = {
  draft: "Rascunho",
  ordered: "Aprovado",
  partially_received: "Recebido parcial",
  received: "Recebido",
  returned: "Devolvido",
  cancelled: "Cancelado",
};
import { usePermissions } from "@/hooks/usePermissions";
import { PageLoadingSkeleton, PageErrorState } from "@/components/PageFeedback";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  brl,
  dateTime,
  errMsg,
  formatCnpjBR,
  formatPhoneBR,
  maskCpfCnpjInput,
  maskPhoneInput,
} from "@/utils/format";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/compras")({
  head: () => ({ meta: [{ title: "Compras & Fornecedores — NexaPDV" }] }),
  component: () => (
    <FeatureGate module="compras">
      <PurchasingPage />
    </FeatureGate>
  ),
});

type PurchasingTab = "pedidos" | "reposicao" | "custos" | "pagar" | "fornecedores";

const EMPTY_SUPPLIER = {
  id: "",
  name: "",
  trade_name: "",
  cnpj: "",
  phone: "",
  email: "",
  contact_name: "",
  category: "",
  payment_terms: "",
  notes: "",
  active: true,
};

function PurchasingPage() {
  const qc = useQueryClient();
  const {
    canManageProducts,
    canMoveStock,
    canViewCosts,
    canConfigureCompany,
    canManageSuppliers,
    canPaySuppliers,
    licenseCanWrite,
    isLoading: loadingPerms,
  } = usePermissions();
  // Subgates da matriz (banco é a autoridade; a tela reflete):
  // criar pedido = fornecedores/produtos/estoque; aprovar/cancelar =
  // fornecedores/produtos; receber/devolver = estoque/fornecedores/
  // produtos; pagar = can_pay_suppliers; custos/total/comparação =
  // can_view_costs. Estoquista não vê custo nem paga/aprova/cancela;
  // financeiro não cria pedido nem recebe mercadoria.
  const canCreateOrder =
    licenseCanWrite && (canManageSuppliers || canManageProducts || canMoveStock);
  const canApproveOrCancel = licenseCanWrite && (canManageSuppliers || canManageProducts);
  const canReceive = licenseCanWrite && (canMoveStock || canManageSuppliers || canManageProducts);
  const canPay = licenseCanWrite && canPaySuppliers;
  const canEditSuppliers = licenseCanWrite && canManageSuppliers;
  const canSeePayables = canViewCosts || canPaySuppliers;

  const [tab, setTab] = useState<PurchasingTab>("pedidos");
  const [poModalOpen, setPoModalOpen] = useState(false);
  const [draftItems, setDraftItems] = useState<DraftPurchaseItem[]>([]);
  const [draftSupplier, setDraftSupplier] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<PurchaseOrderRecord | null>(null);

  const [supModalOpen, setSupModalOpen] = useState(false);
  const [supForm, setSupForm] = useState(EMPTY_SUPPLIER);
  const [savingSup, setSavingSup] = useState(false);

  const canAccess = canManageProducts || canMoveStock || canViewCosts || canConfigureCompany;
  // Downgrade/cargo sem a aba: resíduo de estado não mantém a tela aberta.
  const visibleTabs: PurchasingTab[] = [
    "pedidos",
    "reposicao",
    ...(canViewCosts ? (["custos"] as PurchasingTab[]) : []),
    ...(canSeePayables ? (["pagar"] as PurchasingTab[]) : []),
    "fornecedores",
  ];
  const effectiveTab: PurchasingTab = visibleTabs.includes(tab) ? tab : "pedidos";

  const { data: suppliers = [], isLoading: l1 } = useQuery({
    queryKey: ["suppliers"],
    queryFn: listSuppliers,
    enabled: canAccess,
  });

  const {
    data: orders = [],
    isLoading: l2,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["purchase-orders"],
    queryFn: listPurchaseOrders,
    enabled: canAccess,
  });

  const { data: payables = [], isLoading: l3 } = useQuery({
    queryKey: ["supplier-payables"],
    queryFn: listSupplierPayables,
    enabled: canAccess && canSeePayables,
  });

  const { data: analytics } = useQuery({
    queryKey: ["purchasing-analytics"],
    queryFn: fetchCostComparisonAndSuggestions,
    enabled: canAccess,
  });

  const openPayablesTotal = useMemo(
    () => payables.filter((p) => !p.paid).reduce((a, p) => a + Number(p.amount || 0), 0),
    [payables],
  );

  const pendingOrdersCount = useMemo(
    () => orders.filter((o) => o.status === "ordered" || o.status === "partially_received").length,
    [orders],
  );

  function openNewOrder(items: DraftPurchaseItem[] = [], supName = "") {
    setDraftItems(items);
    setDraftSupplier(supName);
    setPoModalOpen(true);
  }

  function openEditSupplier(s: SupplierRecord) {
    setSupForm({
      id: s.id,
      name: s.name,
      trade_name: s.trade_name || "",
      cnpj: s.cnpj || "",
      phone: s.phone || "",
      email: s.email || "",
      contact_name: s.contact_name || "",
      category: s.category || "",
      payment_terms: s.payment_terms || "",
      notes: s.notes || "",
      active: s.active,
    });
    setSupModalOpen(true);
  }

  async function handleSaveSupplier(e: React.FormEvent) {
    e.preventDefault();
    if (!supForm.name.trim()) return void toast.error("Informe o nome/razão social do fornecedor.");
    setSavingSup(true);
    try {
      await upsertSupplier({
        id: supForm.id || undefined,
        name: supForm.name,
        trade_name: supForm.trade_name,
        cnpj: supForm.cnpj,
        phone: supForm.phone,
        email: supForm.email,
        contact_name: supForm.contact_name,
        category: supForm.category,
        payment_terms: supForm.payment_terms,
        notes: supForm.notes,
        active: supForm.active,
      });
      toast.success(supForm.id ? "Fornecedor atualizado!" : "Fornecedor cadastrado!");
      setSupModalOpen(false);
      qc.invalidateQueries({ queryKey: ["suppliers"] });
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setSavingSup(false);
    }
  }

  async function handleApproveOrder(o: PurchaseOrderRecord) {
    try {
      await approvePurchaseOrder(o.id);
      toast.success(`Pedido #${o.order_number} aprovado! Recebimento liberado.`);
      qc.invalidateQueries({ queryKey: ["purchase-orders"] });
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  async function handleCancelOrder(o: PurchaseOrderRecord) {
    const reason = window.prompt(
      o.status === "partially_received"
        ? `Motivo do cancelamento do saldo não recebido do pedido #${o.order_number}:`
        : `Motivo do cancelamento do pedido #${o.order_number}:`,
    );
    if (reason === null) return;
    if (!reason.trim()) return void toast.error("Informe o motivo do cancelamento.");
    try {
      await cancelPurchaseOrder(o.id, reason);
      toast.success(`Pedido #${o.order_number} cancelado.`);
      qc.invalidateQueries({ queryKey: ["purchase-orders"] });
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  async function handlePayPayable(id: string) {
    try {
      await markPayableAsPaid(id);
      toast.success("Conta marcada como paga!");
      qc.invalidateQueries({ queryKey: ["supplier-payables"] });
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  if (loadingPerms || l1 || l2 || l3) return <PageLoadingSkeleton rows={5} cards={4} />;
  if (isError)
    return (
      <PageErrorState
        title="Erro ao carregar Compras"
        message={errMsg(error)}
        onRetry={() => refetch()}
      />
    );
  return (
    <div className="mx-auto max-w-7xl space-y-5 nexa-animate-in">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Fornecedores & Compras</h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Pedidos de compra, recebimento com entrada no estoque, custo médio ponderado, contas a
            pagar e reposição
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canEditSuppliers && (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSupForm(EMPTY_SUPPLIER);
                setSupModalOpen(true);
              }}
            >
              <Building2 className="h-4 w-4 mr-1.5" />
              Novo Fornecedor
            </Button>
          )}
          {canCreateOrder && (
            <Button type="button" onClick={() => openNewOrder()} className="font-semibold">
              <Plus className="h-4 w-4 mr-1.5" />
              Novo Pedido de Compra
            </Button>
          )}
        </div>
      </div>

      {/* 4 Cards Executivos */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border bg-card p-4">
          <div className="text-xs text-muted-foreground">Fornecedores Ativos</div>
          <div className="mt-1 text-2xl font-bold">{suppliers.filter((s) => s.active).length}</div>
        </div>
        <div className="rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Aguardando Recebimento</span>
            <Truck className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-1 text-2xl font-bold text-amber-500">{pendingOrdersCount}</div>
        </div>
        <div className="rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Contas a Pagar (Aberto)</span>
            <Wallet className="h-4 w-4 text-rose-500" />
          </div>
          <div className="mt-1 text-2xl font-bold text-rose-500">
            {canSeePayables ? brl(openPayablesTotal) : "—"}
          </div>
        </div>
        <div className="rounded-2xl border bg-card p-4">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>Itens p/ Reposição</span>
            <Sparkles className="h-4 w-4 text-primary" />
          </div>
          <div className="mt-1 text-2xl font-bold text-primary">
            {analytics?.suggestions.length || 0}
          </div>
        </div>
      </div>

      {/* Navegação por Abas */}
      <div className="inline-flex flex-wrap rounded-xl border bg-card p-1 gap-1">
        {[
          { id: "pedidos", label: "Pedidos & Recebimentos", visible: true },
          { id: "reposicao", label: "Sugestões de Reposição", visible: true },
          { id: "custos", label: "Comparação & Custo Médio", visible: canViewCosts },
          { id: "pagar", label: "Contas a Pagar", visible: canSeePayables },
          { id: "fornecedores", label: "Fornecedores", visible: true },
        ]
          .filter((t) => t.visible)
          .map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as PurchasingTab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                effectiveTab === t.id
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.label}
            </button>
          ))}
      </div>

      {/* ABA 1: PEDIDOS DE COMPRA & HISTÓRICO */}
      {effectiveTab === "pedidos" && (
        <div className="rounded-2xl border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left">Pedido</th>
                  <th className="px-4 py-3 text-left">Fornecedor</th>
                  <th className="px-4 py-3 text-left">Doc. Entrada / NF</th>
                  <th className="px-4 py-3 text-left">Data</th>
                  {canViewCosts && <th className="px-4 py-3 text-left">Total</th>}
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-right">Conferência / Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {orders.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canViewCosts ? 7 : 6}
                      className="px-4 py-10 text-center text-sm text-muted-foreground"
                    >
                      Nenhum pedido de compra registrado.
                      {canCreateOrder && (
                        <>
                          {" "}
                          Clique em <strong>Novo Pedido de Compra</strong>.
                        </>
                      )}
                    </td>
                  </tr>
                ) : (
                  orders.map((o) => (
                    <tr key={o.id} className="hover:bg-muted/25">
                      <td className="px-4 py-3 font-mono font-bold">#{o.order_number}</td>
                      <td className="px-4 py-3 font-medium">{o.supplier_name}</td>
                      <td className="px-4 py-3 text-xs">{o.invoice_number || "—"}</td>
                      <td className="px-4 py-3 text-xs">{dateTime(o.created_at)}</td>
                      {canViewCosts && (
                        <td className="px-4 py-3 font-bold text-primary">{brl(o.total_amount)}</td>
                      )}
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            o.status === "received"
                              ? "default"
                              : o.status === "cancelled" || o.status === "returned"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {PURCHASE_STATUS_LABEL[o.status]}
                          {o.status === "cancelled" && o.received_amount > 0 ? " (saldo)" : ""}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex justify-end gap-1.5">
                          {o.status === "draft" && canApproveOrCancel && (
                            <Button
                              type="button"
                              size="sm"
                              className="h-8 text-xs"
                              onClick={() => handleApproveOrder(o)}
                            >
                              <ThumbsUp className="h-3.5 w-3.5 mr-1" />
                              Aprovar
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant={canReceiveOrder(o.status) ? "default" : "outline"}
                            className="h-8 text-xs"
                            onClick={() => setSelectedOrder(o)}
                          >
                            <PackageCheck className="h-3.5 w-3.5 mr-1" />
                            {canReceiveOrder(o.status) && canReceive
                              ? "Receber Mercadoria"
                              : "Detalhes / Devolução"}
                          </Button>
                          {canCancelOrder(o.status) && canApproveOrCancel && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs text-rose-500"
                              onClick={() => handleCancelOrder(o)}
                            >
                              <XCircle className="h-3.5 w-3.5 mr-1" />
                              Cancelar
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ABA 2: SUGESTÕES DE REPOSIÇÃO */}
      {effectiveTab === "reposicao" && (
        <div className="rounded-2xl border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left">Produto</th>
                  <th className="px-4 py-3 text-right">Estoque Atual</th>
                  <th className="px-4 py-3 text-right">Mínimo</th>
                  <th className="px-4 py-3 text-right">Saída (30d)</th>
                  <th className="px-4 py-3 text-right">Sugestão Compra</th>
                  <th className="px-4 py-3 text-left">Melhor Fornecedor</th>
                  <th className="px-4 py-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {!(analytics?.suggestions || []).length ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-4 py-10 text-center text-sm text-muted-foreground"
                    >
                      Estoque saudável! Nenhum produto abaixo do ponto de reposição.
                    </td>
                  </tr>
                ) : (
                  (analytics?.suggestions || []).map((s) => (
                    <tr key={s.product_id}>
                      <td className="px-4 py-3 font-semibold">{s.name}</td>
                      <td className="px-4 py-3 text-right font-bold text-rose-500">
                        {s.current_stock}
                      </td>
                      <td className="px-4 py-3 text-right text-xs">{s.min_stock}</td>
                      <td className="px-4 py-3 text-right text-xs">{s.sold_last_30d}</td>
                      <td className="px-4 py-3 text-right font-bold text-primary">
                        +{s.suggested_qty}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {s.best_supplier
                          ? canViewCosts
                            ? `${s.best_supplier} (${brl(s.best_cost || s.last_cost)})`
                            : s.best_supplier
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canCreateOrder && (
                          <Button
                            size="sm"
                            className="h-8 text-xs"
                            onClick={() =>
                              openNewOrder(
                                [
                                  {
                                    product_id: s.product_id,
                                    product_name: s.name,
                                    quantity: s.suggested_qty,
                                    unit_cost: s.best_cost || s.last_cost,
                                  },
                                ],
                                s.best_supplier || "",
                              )
                            }
                          >
                            Gerar Pedido
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {/* ABA 3: COMPARAÇÃO DE CUSTOS & CUSTO MÉDIO */}
      {effectiveTab === "custos" && (
        <div className="rounded-2xl border bg-card overflow-hidden">
          <div className="p-4 border-b flex items-center gap-2 text-sm font-bold">
            <Scale className="h-4 w-4 text-primary" />
            Comparativo de Custos por Fornecedor & Custo Médio Ponderado Atual
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left">Produto</th>
                  <th className="px-4 py-3 text-right">Custo Médio Atual</th>
                  <th className="px-4 py-3 text-right">Menor Custo</th>
                  <th className="px-4 py-3 text-right">Maior Custo</th>
                  <th className="px-4 py-3 text-right">Último Custo</th>
                  <th className="px-4 py-3 text-left">Fornecedor + Econômico</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {!(analytics?.comparisons || []).length ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-sm text-muted-foreground"
                    >
                      Registre pedidos de compra para comparar custos entre fornecedores.
                    </td>
                  </tr>
                ) : (
                  (analytics?.comparisons || []).map((c) => (
                    <tr key={c.product_id}>
                      <td className="px-4 py-3 font-semibold">{c.product_name}</td>
                      <td className="px-4 py-3 text-right font-bold text-primary">
                        {brl(c.current_avg_cost)}
                      </td>
                      <td className="px-4 py-3 text-right text-emerald-500 font-semibold">
                        {brl(c.min_cost)}
                      </td>
                      <td className="px-4 py-3 text-right text-rose-500">{brl(c.max_cost)}</td>
                      <td className="px-4 py-3 text-right">{brl(c.last_cost)}</td>
                      <td className="px-4 py-3 text-xs font-medium">{c.best_supplier}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ABA 4: CONTAS A PAGAR */}
      {effectiveTab === "pagar" && (
        <div className="rounded-2xl border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left">Fornecedor</th>
                  <th className="px-4 py-3 text-left">Documento / Ref.</th>
                  <th className="px-4 py-3 text-left">Vencimento</th>
                  <th className="px-4 py-3 text-right">Valor</th>
                  <th className="px-4 py-3 text-left">Situação</th>
                  <th className="px-4 py-3 text-right">Baixa</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {payables.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-sm text-muted-foreground"
                    >
                      Nenhuma conta a pagar lançada.
                    </td>
                  </tr>
                ) : (
                  payables.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-semibold">{p.supplier_name}</td>
                      <td className="px-4 py-3 text-xs">
                        {p.document_number || p.description || "—"}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {p.due_date ? p.due_date.split("-").reverse().join("/") : "À vista"}
                      </td>
                      <td className="px-4 py-3 text-right font-bold">{brl(p.amount)}</td>
                      <td className="px-4 py-3">
                        <Badge variant={p.paid ? "secondary" : "destructive"}>
                          {p.paid ? "Pago" : "Em Aberto"}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {!p.paid && canPay && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 text-xs"
                            onClick={() => handlePayPayable(p.id)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-emerald-500" />
                            Dar Baixa
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {/* ABA 5: CADASTRO DE FORNECEDORES */}
      {effectiveTab === "fornecedores" && (
        <div className="rounded-2xl border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left">Fornecedor</th>
                  <th className="px-4 py-3 text-left">CNPJ</th>
                  <th className="px-4 py-3 text-left">Contato / Telefone</th>
                  <th className="px-4 py-3 text-left">Condição Pagto.</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {suppliers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-10 text-center text-sm text-muted-foreground"
                    >
                      Nenhum fornecedor cadastrado.
                      {canEditSuppliers && (
                        <>
                          {" "}
                          Clique em <strong>Novo Fornecedor</strong>.
                        </>
                      )}
                    </td>
                  </tr>
                ) : (
                  suppliers.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3">
                        <div className="font-semibold">{s.name}</div>
                        {s.category && (
                          <div className="text-xs text-muted-foreground">{s.category}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">{s.cnpj ? formatCnpjBR(s.cnpj) : "—"}</td>
                      <td className="px-4 py-3 text-xs">
                        <div>{s.phone ? formatPhoneBR(s.phone) : "—"}</div>
                        {s.contact_name && (
                          <div className="text-muted-foreground">Vendedor: {s.contact_name}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">{s.payment_terms || "—"}</td>
                      <td className="px-4 py-3 text-right">
                        {canEditSuppliers && (
                          <Button variant="ghost" size="sm" onClick={() => openEditSupplier(s)}>
                            <Edit3 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Novo/Editar Fornecedor */}
      <Dialog open={supModalOpen} onOpenChange={(o) => !savingSup && setSupModalOpen(o)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{supForm.id ? "Editar Fornecedor" : "Cadastrar Fornecedor"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveSupplier} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="text-xs font-medium">Razão Social / Nome *</label>
                <Input
                  value={supForm.name}
                  onChange={(e) => setSupForm({ ...supForm, name: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="text-xs font-medium">Nome Fantasia</label>
                <Input
                  value={supForm.trade_name}
                  onChange={(e) => setSupForm({ ...supForm, trade_name: e.target.value })}
                />
              </div>
              <div>
                <label className="text-xs font-medium">CNPJ / CPF</label>
                <Input
                  value={supForm.cnpj}
                  onChange={(e) =>
                    setSupForm({ ...supForm, cnpj: maskCpfCnpjInput(e.target.value) })
                  }
                  inputMode="numeric"
                  placeholder="00.000.000/0001-00"
                />
              </div>
              <div>
                <label className="text-xs font-medium">Telefone / WhatsApp</label>
                <Input
                  value={supForm.phone}
                  onChange={(e) =>
                    setSupForm({ ...supForm, phone: maskPhoneInput(e.target.value) })
                  }
                  inputMode="tel"
                  placeholder="(11) 99999-9999"
                />
              </div>
              <div>
                <label className="text-xs font-medium">Vendedor / Contato</label>
                <Input
                  value={supForm.contact_name}
                  onChange={(e) => setSupForm({ ...supForm, contact_name: e.target.value })}
                />
              </div>
              <div>
                <label className="text-xs font-medium">Prazo / Condição de Pagamento</label>
                <Input
                  value={supForm.payment_terms}
                  onChange={(e) => setSupForm({ ...supForm, payment_terms: e.target.value })}
                  placeholder="Ex: 28/56 dias, PIX na entrega"
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSupModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={savingSup}>
                {savingSup ? "Salvando..." : "Salvar Fornecedor"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modais de Pedido de Compra & Conferência/Devolução */}
      <PurchaseOrderModal
        open={poModalOpen}
        onClose={() => setPoModalOpen(false)}
        suppliers={suppliers}
        initialItems={draftItems}
        initialSupplierName={draftSupplier}
      />

      <ReceivePurchaseModal order={selectedOrder} onClose={() => setSelectedOrder(null)} />
    </div>
  );
}
