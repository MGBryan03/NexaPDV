import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import { useEffect, useMemo, useState } from "react";
import { Globe, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  OMNICHANNEL_DELIVERY_STATUS_LABELS,
  OMNICHANNEL_ORDER_STATUS_LABELS,
  OMNICHANNEL_PAYMENT_STATUS_LABELS,
  OMNICHANNEL_STOCK_STATUS_LABELS,
  allowedOmnichannelTransitions,
  type OmnichannelTransitionTarget,
} from "@/lib/omnichannel-rules";
import {
  confirmOmnichannelPaymentManual,
  listOmnichannelOrders,
  transitionOmnichannelOrder,
  type OmnichannelOrderRecord,
} from "@/services/omnichannel-orders.service";
import { brl, dateTime, errMsg } from "@/utils/format";
import { PageLoadingSkeleton } from "@/components/PageFeedback";
import { usePermissions } from "@/hooks/usePermissions";

export const Route = createFileRoute("/_authenticated/pedidos-online")({
  head: () => ({ meta: [{ title: "Pedidos Online — NexaPDV" }] }),
  component: () => (
    <FeatureGate module="nexacommerce">
      <OmnichannelOrdersPage />
    </FeatureGate>
  ),
});

const TRANSITION_LABELS: Record<OmnichannelTransitionTarget, string> = {
  confirmed: "Confirmar",
  preparing: "Separar",
  ready: "Pronto",
  out_for_delivery: "Despachar",
  completed: "Concluir entrega",
  cancelled: "Cancelar",
  refunded: "Estornar",
};

function OmnichannelOrdersPage() {
  const { licenseCanWrite } = usePermissions();
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [orders, setOrders] = useState<OmnichannelOrderRecord[]>([]);
  const [filter, setFilter] = useState<"active" | "all">("active");
  const [partialQty, setPartialQty] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState<string | null>(null);

  async function loadAll() {
    try {
      setLoading(true);
      setLoadError(null);
      setOrders(await listOmnichannelOrders());
    } catch (e) {
      setLoadError(errMsg(e));
      toast.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  const visible = useMemo(
    () =>
      orders.filter(
        (o) => filter === "all" || !["completed", "cancelled", "refunded"].includes(o.order_status),
      ),
    [orders, filter],
  );

  async function handleTransition(
    order: OmnichannelOrderRecord,
    target: OmnichannelTransitionTarget,
  ) {
    try {
      setBusyId(order.id);
      await transitionOmnichannelOrder({
        orderId: order.id,
        target,
        reason: "Operação pelo ERP (Pedidos Online)",
      });
      toast.success(`Pedido #${order.order_number}: ${TRANSITION_LABELS[target]}`);
      await loadAll();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleManualPayment(order: OmnichannelOrderRecord) {
    try {
      setBusyId(order.id);
      await confirmOmnichannelPaymentManual({
        orderId: order.id,
        amount: order.total_amount,
        method: order.payment_method,
      });
      toast.success(
        `Pagamento do pedido #${order.order_number} confirmado manualmente (registrado como manual).`,
      );
      await loadAll();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handlePartialCancel(order: OmnichannelOrderRecord) {
    const cancelItems = order.items
      .map((item) => ({
        product_id: item.product_id,
        quantity: Number((partialQty[`${order.id}:${item.id}`] || "").replace(",", ".")) || 0,
      }))
      .filter((item) => item.quantity > 0);
    if (cancelItems.length === 0) {
      toast.error("Informe a quantidade a cancelar em ao menos um item.");
      return;
    }
    try {
      setBusyId(order.id);
      await transitionOmnichannelOrder({
        orderId: order.id,
        target: "cancelled",
        reason: "Cancelamento parcial pelo ERP (Pedidos Online)",
        cancelItems,
      });
      toast.success(`Cancelamento parcial do pedido #${order.order_number} registrado.`);
      setPartialQty({});
      await loadAll();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Globe className="h-7 w-7" />
            <h1 className="text-3xl font-bold uppercase tracking-tight">Pedidos Online</h1>
          </div>
          <p className="text-sm text-muted-foreground">
            Pedidos do e-commerce White Label com as 4 dimensões: pedido, pagamento, estoque e
            entrega. Pagamento só é confirmado com evidência do provedor ou confirmação manual
            auditada — nunca por declaração do canal.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant={filter === "active" ? "default" : "outline"}
            size="sm"
            onClick={() => setFilter("active")}
          >
            Em andamento
          </Button>
          <Button
            variant={filter === "all" ? "default" : "outline"}
            size="sm"
            onClick={() => setFilter("all")}
          >
            Todos
          </Button>
          <Button variant="outline" size="sm" onClick={loadAll} disabled={loading}>
            <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
        </div>
      </div>

      {loading && orders.length === 0 && <PageLoadingSkeleton rows={4} cards={2} />}
      {!loading && loadError && (
        <Card>
          <CardContent className="py-10 text-center text-sm space-y-3">
            <p className="text-destructive">Não foi possível carregar os pedidos: {loadError}</p>
            <Button variant="outline" size="sm" onClick={loadAll}>
              Tentar novamente
            </Button>
          </CardContent>
        </Card>
      )}
      {visible.length === 0 && !loading && !loadError && (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground space-y-2">
            <p>Nenhum pedido online {filter === "active" ? "em andamento" : "registrado"}.</p>
            <p>
              Pedidos chegam pela loja White Label/integração do plano Enterprise. Confira a conexão
              em Integrações &amp; API.
            </p>
          </CardContent>
        </Card>
      )}

      {visible.map((order) => {
        const transitions = allowedOmnichannelTransitions(order, order.paid_amount);
        const canPartialCancel =
          transitions.includes("cancelled") &&
          order.items.some((item) => item.quantity > item.cancelled_quantity);
        return (
          <Card key={order.id}>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base">
                  Pedido #{order.order_number} · {order.external_order_id}
                </CardTitle>
                <span className="text-lg font-bold">{brl(order.total_amount)}</span>
              </div>
              <CardDescription>
                {order.customer_name} · {order.channel} · {dateTime(order.created_at)}
                {order.refund_pending_amount > 0 &&
                  ` · estorno pendente de evidência: ${brl(order.refund_pending_amount)}`}
              </CardDescription>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <Badge>Pedido: {OMNICHANNEL_ORDER_STATUS_LABELS[order.order_status]}</Badge>
                <Badge variant="secondary">
                  Pagamento: {OMNICHANNEL_PAYMENT_STATUS_LABELS[order.payment_status]}
                  {order.payment_confirmation_source === "manual_registered" ? " (manual)" : ""}
                </Badge>
                <Badge variant="outline">
                  Estoque: {OMNICHANNEL_STOCK_STATUS_LABELS[order.stock_status]}
                </Badge>
                <Badge variant="outline">
                  Entrega: {OMNICHANNEL_DELIVERY_STATUS_LABELS[order.delivery_status]}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <ul className="space-y-1 text-sm">
                {order.items.map((item) => {
                  const remaining = item.quantity - item.cancelled_quantity;
                  return (
                    <li key={item.id} className="flex flex-wrap items-center gap-2">
                      <span className="flex-1">
                        {remaining} × {item.product_name}
                        {item.sku ? ` (${item.sku})` : ""} — {brl(item.unit_price)}
                        {item.cancelled_quantity > 0 && ` · cancelado: ${item.cancelled_quantity}`}
                      </span>
                      {canPartialCancel && remaining > 0 && (
                        <Input
                          className="h-8 w-24"
                          inputMode="decimal"
                          placeholder="Qtd. cancelar"
                          value={partialQty[`${order.id}:${item.id}`] || ""}
                          onChange={(e) =>
                            setPartialQty((prev) => ({
                              ...prev,
                              [`${order.id}:${item.id}`]: e.target.value,
                            }))
                          }
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap gap-2">
                {transitions.map((target) => (
                  <Button
                    key={target}
                    size="sm"
                    variant={target === "cancelled" ? "destructive" : "default"}
                    disabled={busyId === order.id || !licenseCanWrite}
                    onClick={() => handleTransition(order, target)}
                  >
                    {TRANSITION_LABELS[target]}
                  </Button>
                ))}
                {canPartialCancel && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyId === order.id || !licenseCanWrite}
                    onClick={() => handlePartialCancel(order)}
                  >
                    Cancelar itens informados
                  </Button>
                )}
                {["pending", "authorized", "failed"].includes(order.payment_status) &&
                  !["cancelled", "refunded", "completed"].includes(order.order_status) && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busyId === order.id || !licenseCanWrite}
                      onClick={() => handleManualPayment(order)}
                    >
                      Confirmar pagamento manual ({brl(order.total_amount)})
                    </Button>
                  )}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
