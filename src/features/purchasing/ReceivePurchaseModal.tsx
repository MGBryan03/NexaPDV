import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PackageCheck, RotateCcw } from "lucide-react";
import {
  receivePurchaseOrder,
  registerPurchaseReturn,
  type PurchaseOrderItemRecord,
  type PurchaseOrderRecord,
} from "@/services/purchasing.service";
import { canReceiveOrder, maxReturnable, remainingToReceive } from "@/lib/purchasing-rules";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { brl, errMsg } from "@/utils/format";
import { usePermissions } from "@/hooks/usePermissions";
import { toast } from "sonner";

const STATUS_LABEL: Record<PurchaseOrderRecord["status"], string> = {
  draft: "Rascunho (aguardando aprovação)",
  ordered: "Aprovado — aguardando recebimento",
  partially_received: "Recebido parcialmente",
  received: "Recebido no Estoque",
  returned: "Devolvido ao fornecedor",
  cancelled: "Cancelado",
};

function parseQty(value: string): number {
  return Number(value.replace(",", "."));
}

export function ReceivePurchaseModal({
  order,
  onClose,
}: {
  order: PurchaseOrderRecord | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  // Receber/devolver = estoque/fornecedores/produtos; custo/total só
  // para quem vê custos. Financeiro consulta sem movimentar estoque.
  const { canViewCosts, canMoveStock, canManageProducts, canManageSuppliers, licenseCanWrite } =
    usePermissions();
  const canReceive = licenseCanWrite && (canMoveStock || canManageSuppliers || canManageProducts);
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceKey, setInvoiceKey] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [processing, setProcessing] = useState(false);
  // Quantidade a receber neste recebimento, por item (parcial permitido).
  const [receiveQtys, setReceiveQtys] = useState<Record<string, string>>({});
  const [justification, setJustification] = useState("");
  // Chaves de idempotência: uma por tentativa, reutilizadas em retry para o
  // banco reconhecer o reenvio e não duplicar estoque/conta a pagar.
  const [receiptKey, setReceiptKey] = useState(() => crypto.randomUUID());
  const [returnKey, setReturnKey] = useState(() => crypto.randomUUID());

  const [returnItem, setReturnItem] = useState<PurchaseOrderItemRecord | null>(null);
  const [returnQty, setReturnQty] = useState("1");
  const [returnReason, setReturnReason] = useState("Produto avariado / divergência na entrega");

  const lastOrderIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!order || lastOrderIdRef.current === order.id) return;
    lastOrderIdRef.current = order.id;
    setInvoiceNumber(order.invoice_number || "");
    setInvoiceKey(order.invoice_key || "");
    setDueDate(order.due_date || "");
    setJustification("");
    setReturnItem(null);
    setReceiptKey(crypto.randomUUID());
    setReturnKey(crypto.randomUUID());
    setReceiveQtys(
      Object.fromEntries((order.items || []).map((it) => [it.id, String(remainingToReceive(it))])),
    );
  }, [order]);

  const receiveLines = useMemo(
    () =>
      (order?.items || [])
        .map((it) => ({
          purchase_order_item_id: it.id,
          quantity: parseQty(receiveQtys[it.id] ?? "0"),
        }))
        .filter((line) => line.quantity > 0),
    [order, receiveQtys],
  );

  const totalToReceive = useMemo(() => {
    const costById = new Map((order?.items || []).map((it) => [it.id, it.unit_cost]));
    return receiveLines.reduce(
      (acc, line) => acc + line.quantity * (costById.get(line.purchase_order_item_id) || 0),
      0,
    );
  }, [order, receiveLines]);

  const hasOverReceipt = (order?.items || []).some((it) => {
    const qty = parseQty(receiveQtys[it.id] ?? "0");
    return qty > 0 && it.received_quantity + qty > it.quantity;
  });

  if (!order) return null;

  function invalidatePurchasing() {
    qc.invalidateQueries({ queryKey: ["purchase-orders"] });
    qc.invalidateQueries({ queryKey: ["supplier-payables"] });
    qc.invalidateQueries({ queryKey: ["purchasing-analytics"] });
    qc.invalidateQueries({ queryKey: ["products"] });
  }

  async function handleConfirmReceive() {
    setProcessing(true);
    try {
      const result = await receivePurchaseOrder({
        order: order!,
        items: receiveLines,
        receiptKey,
        invoice_number: invoiceNumber || order!.invoice_number || "",
        invoice_key: invoiceKey || order!.invoice_key || "",
        due_date: dueDate || order!.due_date || null,
        divergence_justification: justification || undefined,
      });
      toast.success(
        result.status === "received"
          ? "Mercadorias recebidas! Estoque e Custo Médio atualizados."
          : "Recebimento parcial registrado! Estoque e Custo Médio atualizados pela quantidade recebida.",
      );
      invalidatePurchasing();
      onClose();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setProcessing(false);
    }
  }

  async function handleConfirmReturn(e: React.FormEvent) {
    e.preventDefault();
    if (!returnItem) return;
    setProcessing(true);
    try {
      const result = await registerPurchaseReturn({
        order: order!,
        item: returnItem,
        returnQty: parseQty(returnQty),
        reason: returnReason,
        returnKey,
      });
      toast.success(
        result.unapplied_credit_amount > 0
          ? `Devolução registrada! Crédito de ${brl(result.credit_amount)} (${brl(result.unapplied_credit_amount)} como crédito do fornecedor).`
          : "Devolução registrada! Estoque e Conta a Pagar ajustados.",
      );
      setReturnItem(null);
      invalidatePurchasing();
      onClose();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setProcessing(false);
    }
  }

  const showReceiveForm = canReceiveOrder(order.status) && canReceive;

  return (
    <Dialog open={Boolean(order)} onOpenChange={(o) => !processing && !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Pedido #{order.order_number} — {order.supplier_name}
            <Badge variant={order.status === "received" ? "default" : "secondary"}>
              {STATUS_LABEL[order.status]}
            </Badge>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Tabela de Itens do Pedido */}
          <div className="rounded-xl border overflow-hidden">
            <table className="w-full text-xs">
              <thead className="border-b bg-muted/40 uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 text-left">Produto</th>
                  <th className="px-3 py-2 text-right">Pedido</th>
                  <th className="px-3 py-2 text-right">Recebido</th>
                  <th className="px-3 py-2 text-right">Devolvido</th>
                  {showReceiveForm && <th className="px-3 py-2 text-right">Receber agora</th>}
                  {canViewCosts && <th className="px-3 py-2 text-right">Custo Unit.</th>}
                  {canViewCosts && <th className="px-3 py-2 text-right">Total</th>}
                  <th className="px-3 py-2 text-right">Devolução</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(order.items || []).map((it) => (
                  <tr key={it.id}>
                    <td className="px-3 py-2 font-medium">{it.product_name}</td>
                    <td className="px-3 py-2 text-right">{it.quantity}</td>
                    <td className="px-3 py-2 text-right">{it.received_quantity || 0}</td>
                    <td className="px-3 py-2 text-right text-rose-500">
                      {it.returned_quantity || 0}
                    </td>
                    {showReceiveForm && (
                      <td className="px-3 py-2 text-right">
                        <Input
                          value={receiveQtys[it.id] ?? ""}
                          onChange={(e) =>
                            setReceiveQtys((prev) => ({ ...prev, [it.id]: e.target.value }))
                          }
                          inputMode="decimal"
                          className="h-7 w-20 text-right text-xs ml-auto"
                          aria-label={`Quantidade a receber de ${it.product_name}`}
                        />
                      </td>
                    )}
                    {canViewCosts && <td className="px-3 py-2 text-right">{brl(it.unit_cost)}</td>}
                    {canViewCosts && (
                      <td className="px-3 py-2 text-right font-bold">
                        {brl(it.quantity * it.unit_cost)}
                      </td>
                    )}
                    <td className="px-3 py-2 text-right">
                      {maxReturnable(it) > 0 && canReceive && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 text-[11px]"
                          onClick={() => {
                            setReturnItem(it);
                            setReturnQty("1");
                            setReturnKey(crypto.randomUUID());
                          }}
                        >
                          <RotateCcw className="h-3 w-3 mr-1" />
                          Devolver
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Formulário de Devolução (se acionado) */}
          {returnItem && (
            <form
              onSubmit={handleConfirmReturn}
              className="rounded-xl border border-rose-500/40 bg-rose-500/5 p-3.5 space-y-2.5"
            >
              <div className="text-xs font-bold text-rose-500">
                Registrar Devolução ao Fornecedor: {returnItem.product_name} (máximo{" "}
                {maxReturnable(returnItem)})
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <Input
                  value={returnQty}
                  onChange={(e) => setReturnQty(e.target.value)}
                  placeholder="Qtd. devolver"
                  className="h-9 text-xs"
                />
                <Input
                  value={returnReason}
                  onChange={(e) => setReturnReason(e.target.value)}
                  placeholder="Motivo da devolução"
                  className="h-9 text-xs sm:col-span-2"
                />
                <Button
                  type="submit"
                  variant="destructive"
                  size="sm"
                  disabled={processing}
                  className="h-9"
                >
                  Confirmar Devolução
                </Button>
              </div>
            </form>
          )}

          {/* Conferência & Entrada Automática no Estoque */}
          {showReceiveForm && (
            <div className="rounded-xl border bg-muted/30 p-4 space-y-3">
              <div className="text-xs font-bold uppercase text-primary">
                Conferência de Documento de Entrada & Estoque
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div>
                  <label className="text-[11px] text-muted-foreground">
                    Nº Nota Fiscal / Recibo
                  </label>
                  <Input
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder={order.invoice_number || "Ex: NF 12345"}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-muted-foreground">Vencimento Fatura</label>
                  <Input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] text-muted-foreground">Chave NF-e (opcional)</label>
                  <Input
                    value={invoiceKey}
                    onChange={(e) => setInvoiceKey(e.target.value)}
                    placeholder="44 dígitos"
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              {hasOverReceipt && (
                <div>
                  <label className="text-[11px] font-semibold text-amber-600">
                    Recebimento acima do autorizado — justificativa obrigatória
                  </label>
                  <Input
                    value={justification}
                    onChange={(e) => setJustification(e.target.value)}
                    placeholder="Ex: fornecedor enviou 2 un a mais, conferido na NF"
                    className="h-9 text-xs"
                  />
                </div>
              )}

              <p className="text-xs text-muted-foreground">
                A entrada no estoque e o custo médio são atualizados só pela quantidade recebida
                agora.
                {canViewCosts && (
                  <>
                    {" "}
                    Será lançada automaticamente uma conta a pagar de{" "}
                    <strong>{brl(totalToReceive)}</strong> (valor efetivamente recebido).
                  </>
                )}
              </p>

              <Button
                type="button"
                disabled={processing || receiveLines.length === 0}
                onClick={handleConfirmReceive}
                className="w-full font-bold"
              >
                <PackageCheck className="h-4 w-4 mr-1.5" />
                {processing
                  ? "Processando Entrada..."
                  : "Confirmar Recebimento (Dar Entrada no Estoque & Atualizar Custo Médio)"}
              </Button>
            </div>
          )}

          {order.status === "draft" && (
            <p className="text-xs text-muted-foreground">
              Pedido em rascunho: aprove o pedido na lista para autorizar a aquisição e liberar o
              recebimento. Nenhum estoque foi movimentado.
            </p>
          )}
          {order.status === "cancelled" && order.cancellation_reason && (
            <p className="text-xs text-muted-foreground">
              Cancelado{order.received_amount > 0 ? " (saldo não recebido)" : ""}:{" "}
              {order.cancellation_reason}
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
