import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import { useEffect, useMemo, useState } from "react";
import { Bike, CheckCircle2, ChefHat, PackageCheck, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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
import { getSegmentDefinition } from "@/config/business-segments";
import {
  SegmentOrderRecord,
  SegmentOrderStatus,
  createSegmentOrder,
  getCompanySegmentConfig,
  listSegmentOrders,
  updateSegmentOrderStatus,
} from "@/services/segment-orders.service";
import { brl, errMsg, formatPhoneBR, maskPhoneInput } from "@/utils/format";
import { usePermissions } from "@/hooks/usePermissions";
import { PageLoadingSkeleton } from "@/components/PageFeedback";

export const Route = createFileRoute("/_authenticated/operacao")({
  head: () => ({ meta: [{ title: "Operação do Segmento — NexaPDV" }] }),
  component: () => (
    <FeatureGate module="operacoes">
      <SegmentOperationPage />
    </FeatureGate>
  ),
});

const STATUS_LABELS: Record<SegmentOrderStatus, string> = {
  pending: "Aguardando / Aberto",
  preparing: "Em Preparo / Produção",
  ready: "Pronto",
  out_for_delivery: "Saiu p/ Entrega",
  completed: "Concluído / Entregue",
  cancelled: "Cancelado",
};

function SegmentOperationPage() {
  const navigate = useNavigate();
  const { licenseCanWrite } = usePermissions();
  const [loading, setLoading] = useState(true);
  const [segmentId, setSegmentId] = useState("meal_prep");
  const [orders, setOrders] = useState<SegmentOrderRecord[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("active");
  const [modalOpen, setModalOpen] = useState(false);

  // Formulário Novo Pedido / Comanda / Marmita / Produção
  const [referenceLabel, setReferenceLabel] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryMode, setDeliveryMode] = useState<"pickup" | "delivery" | "table">("pickup");
  const [sizeOrVariant, setSizeOrVariant] = useState("M");
  const [itemsSummary, setItemsSummary] = useState("");
  const [totalAmount, setTotalAmount] = useState("");
  const [notes, setNotes] = useState("");

  const segmentDef = useMemo(() => getSegmentDefinition(segmentId), [segmentId]);
  const isMarmita = segmentDef.id === "meal_prep";
  const isBar = segmentDef.id === "bars_cellars";
  const isBakery = segmentDef.id === "bakeries";

  async function loadAll() {
    try {
      setLoading(true);
      const [cfg, list] = await Promise.all([getCompanySegmentConfig(), listSegmentOrders()]);

      if (
        !cfg.enabled_modules.includes("segment_ops") ||
        !getSegmentDefinition(cfg.business_segment).operationNavTitle
      ) {
        toast.error("Este módulo não faz parte do segmento contratado pela sua empresa.");
        navigate({ to: "/pdv" });
        return;
      }

      setSegmentId(cfg.business_segment);
      setOrders(list);
      if (cfg.business_segment === "bars_cellars") {
        setDeliveryMode("table");
      } else if (cfg.business_segment === "meal_prep") {
        setDeliveryMode("delivery");
      }
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  const stats = useMemo(() => {
    const active = orders.filter((o) => !["completed", "cancelled"].includes(o.status));
    const preparing = orders.filter((o) => o.status === "preparing").length;
    const delivery = active.filter((o) => o.delivery_mode === "delivery").length;
    const activeTotal = active.reduce((acc, o) => acc + o.total_amount, 0);
    return { activeCount: active.length, preparing, delivery, activeTotal };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (statusFilter === "active") return !["completed", "cancelled"].includes(o.status);
      if (statusFilter === "completed") return o.status === "completed";
      return true;
    });
  }, [orders, statusFilter]);

  async function handleCreateOrder(e: React.FormEvent) {
    e.preventDefault();
    if (!referenceLabel.trim() || !itemsSummary.trim()) {
      toast.error("Informe a identificação e os itens do pedido.");
      return;
    }
    try {
      await createSegmentOrder({
        segment: segmentDef.id,
        order_type: segmentDef.operationOrderType || "marmita",
        reference_label: referenceLabel,
        customer_name: customerName,
        customer_phone: customerPhone,
        delivery_address: deliveryAddress,
        delivery_mode: deliveryMode,
        size_or_variant: isMarmita ? sizeOrVariant : undefined,
        items_summary: itemsSummary,
        total_amount: Number(totalAmount.replace(",", ".")) || 0,
        notes,
      });
      toast.success("Registro criado com sucesso!");
      setModalOpen(false);
      setReferenceLabel("");
      setCustomerName("");
      setCustomerPhone("");
      setDeliveryAddress("");
      setItemsSummary("");
      setTotalAmount("");
      setNotes("");
      await loadAll();
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  async function handleAdvanceStatus(id: string, nextStatus: SegmentOrderStatus) {
    try {
      await updateSegmentOrderStatus(id, nextStatus);
      toast.success(`Status atualizado: ${STATUS_LABELS[nextStatus]}`);
      await loadAll();
    } catch (err) {
      toast.error(errMsg(err));
    }
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-3xl font-bold uppercase tracking-tight">
              {segmentDef.operationNavTitle || "Operação Especializada"}
            </h1>
            <Badge variant="outline">{segmentDef.label}</Badge>
          </div>
          <p className="text-sm text-muted-foreground">{segmentDef.description}</p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={loadAll} disabled={loading}>
            <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
          <Button size="sm" disabled={!licenseCanWrite} onClick={() => setModalOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            {isMarmita
              ? "Novo Pedido de Marmita"
              : isBar
                ? "Abrir Mesa / Comanda"
                : isBakery
                  ? "Nova Ordem de Produção"
                  : "Novo Pedido"}
          </Button>
        </div>
      </div>

      {/* Resumo Operacional */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase text-muted-foreground">Em Andamento</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.activeCount}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase text-muted-foreground">
              Em Preparo / Produção
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-500">{stats.preparing}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase text-muted-foreground">Para Entrega</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-500">{stats.delivery}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs uppercase text-muted-foreground">
              Valor em Aberto
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-500">{brl(stats.activeTotal)}</div>
          </CardContent>
        </Card>
      </div>

      {/* Filtros */}
      <div className="flex gap-2">
        <Button
          size="sm"
          variant={statusFilter === "active" ? "default" : "outline"}
          onClick={() => setStatusFilter("active")}
        >
          Em Andamento ({stats.activeCount})
        </Button>
        <Button
          size="sm"
          variant={statusFilter === "completed" ? "default" : "outline"}
          onClick={() => setStatusFilter("completed")}
        >
          Concluídos
        </Button>
        <Button
          size="sm"
          variant={statusFilter === "all" ? "default" : "outline"}
          onClick={() => setStatusFilter("all")}
        >
          Todos
        </Button>
      </div>
      {loading && orders.length === 0 && <PageLoadingSkeleton rows={4} cards={3} />}
      {/* Cards de Pedidos / Comandas / Marmitas */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {!loading && filteredOrders.length === 0 ? (
          <Card className="md:col-span-2 xl:col-span-3">
            <CardContent className="py-10 text-center text-muted-foreground">
              Nenhum registro encontrado neste filtro.
            </CardContent>
          </Card>
        ) : (
          filteredOrders.map((order) => (
            <Card key={order.id} className="flex flex-col justify-between">
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{order.reference_label}</CardTitle>
                    <CardDescription>
                      {order.customer_name || "Cliente não informado"}
                      {order.customer_phone ? ` · ${formatPhoneBR(order.customer_phone)}` : ""}
                    </CardDescription>
                  </div>
                  <Badge variant={order.status === "completed" ? "secondary" : "default"}>
                    {STATUS_LABELS[order.status]}
                  </Badge>
                </div>
              </CardHeader>

              <CardContent className="space-y-3 text-sm">
                <div className="flex flex-wrap gap-1.5">
                  {order.size_or_variant && (
                    <Badge variant="outline">Tamanho: {order.size_or_variant}</Badge>
                  )}
                  <Badge variant="outline">
                    {order.delivery_mode === "delivery"
                      ? "Entrega"
                      : order.delivery_mode === "table"
                        ? "Mesa / Local"
                        : "Retirada"}
                  </Badge>
                </div>

                <div className="rounded-md bg-muted/50 p-2.5 text-xs whitespace-pre-line">
                  {order.items_summary}
                </div>

                {order.delivery_address && (
                  <div className="text-xs text-muted-foreground">
                    <strong>Endereço:</strong> {order.delivery_address}
                  </div>
                )}

                {order.notes && (
                  <div className="text-xs text-amber-500">
                    <strong>Obs:</strong> {order.notes}
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t">
                  <span className="font-bold text-base text-emerald-500">
                    {brl(order.total_amount)}
                  </span>

                  <div className="flex flex-wrap gap-1.5">
                    {order.status === "pending" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!licenseCanWrite}
                        onClick={() => handleAdvanceStatus(order.id, "preparing")}
                      >
                        <ChefHat className="mr-1 h-3.5 w-3.5" /> Preparar
                      </Button>
                    )}
                    {order.status === "preparing" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!licenseCanWrite}
                        onClick={() => handleAdvanceStatus(order.id, "ready")}
                      >
                        <PackageCheck className="mr-1 h-3.5 w-3.5" /> Pronto
                      </Button>
                    )}
                    {order.status === "ready" && order.delivery_mode === "delivery" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!licenseCanWrite}
                        onClick={() => handleAdvanceStatus(order.id, "out_for_delivery")}
                      >
                        <Bike className="mr-1 h-3.5 w-3.5" /> Saiu Entrega
                      </Button>
                    )}
                    {!["completed", "cancelled"].includes(order.status) && (
                      <Button
                        size="sm"
                        disabled={!licenseCanWrite}
                        onClick={() => handleAdvanceStatus(order.id, "completed")}
                      >
                        <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> Concluir
                      </Button>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>
      {/* Modal Novo Registro */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {isMarmita
                ? "Novo Pedido de Marmita"
                : isBar
                  ? "Nova Comanda / Mesa"
                  : "Novo Lançamento Operacional"}
            </DialogTitle>
            <DialogDescription>
              Preencha os dados para acompanhar o preparo e a entrega.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateOrder} className="space-y-3">
            <div>
              <Label>Identificação *</Label>
              <Input
                placeholder={segmentDef.operationPlaceholder || "Ex: Pedido #01"}
                value={referenceLabel}
                onChange={(e) => setReferenceLabel(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Modalidade</Label>
                <Select
                  value={deliveryMode}
                  onValueChange={(v: string) =>
                    setDeliveryMode(v as "pickup" | "delivery" | "table")
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pickup">Retirada no Balcão</SelectItem>
                    <SelectItem value="delivery">Entrega (Delivery)</SelectItem>
                    <SelectItem value="table">Mesa / Consumo Local</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {isMarmita && (
                <div>
                  <Label>Tamanho da Marmita</Label>
                  <Select value={sizeOrVariant} onValueChange={setSizeOrVariant}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="P">Pequena (P)</SelectItem>
                      <SelectItem value="M">Média (M)</SelectItem>
                      <SelectItem value="G">Grande (G)</SelectItem>
                      <SelectItem value="Fitness">Fitness / Low Carb</SelectItem>
                      <SelectItem value="Executiva">Executiva</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Nome do Cliente</Label>
                <Input
                  placeholder="Opcional"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                />
              </div>
              <div>
                <Label>Telefone / WhatsApp</Label>
                <Input
                  placeholder="(11) 99999-9999"
                  value={customerPhone}
                  inputMode="tel"
                  onChange={(e) => setCustomerPhone(maskPhoneInput(e.target.value))}
                />
              </div>
            </div>

            {deliveryMode === "delivery" && (
              <div>
                <Label>Endereço de Entrega</Label>
                <Input
                  placeholder="Rua, número, bairro e referência"
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                />
              </div>
            )}

            <div>
              <Label>Itens / Cardápio / Composição *</Label>
              <Input
                placeholder={
                  isMarmita
                    ? "Ex: 2x Marmita G (Arroz, feijão, bife acebolado, fritas)"
                    : "Descreva os itens do pedido"
                }
                value={itemsSummary}
                onChange={(e) => setItemsSummary(e.target.value)}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Valor Total (R$)</Label>
                <Input
                  inputMode="decimal"
                  placeholder="0,00"
                  value={totalAmount}
                  onChange={(e) => setTotalAmount(e.target.value)}
                />
              </div>
              <div>
                <Label>Observações</Label>
                <Input
                  placeholder="Ex: Sem cebola, troco p/ 50"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit">Salvar Pedido</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
