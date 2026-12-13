import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PackageCheck, RotateCcw } from "lucide-react";
import {
  receivePurchaseOrder,
  registerPurchaseReturn,
  type PurchaseOrderItemRecord,
  type PurchaseOrderRecord,
} from "@/services/purchasing.service";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { brl, errMsg } from "@/utils/format";
import { toast } from "sonner";

export function ReceivePurchaseModal({
  order,
  onClose,
}: {
  order: PurchaseOrderRecord | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [invoiceNumber, setInvoiceNumber] = useState(order?.invoice_number || "");
  const [invoiceKey, setInvoiceKey] = useState(order?.invoice_key || "");
  const [dueDate, setDueDate] = useState(order?.due_date || "");
  const [createPayable, setCreatePayable] = useState(true);
  const [processing, setProcessing] = useState(false);

  const [returnItem, setReturnItem] = useState<PurchaseOrderItemRecord | null>(null);
  const [returnQty, setReturnQty] = useState("1");
  const [returnReason, setReturnReason] = useState("Produto avariado / divergência na entrega");

  if (!order) return null;

  async function handleConfirmReceive() {
    setProcessing(true);
    try {
      await receivePurchaseOrder({
        order: order!,
        invoice_number: invoiceNumber || order!.invoice_number || "",
        invoice_key: invoiceKey || order!.invoice_key || "",
        due_date: dueDate || order!.due_date || null,
        createPayable,
      });
      toast.success("Mercadorias recebidas! Estoque e Custo Médio atualizados automaticamente.");
      qc.invalidateQueries({ queryKey: ["purchase-orders"] });
      qc.invalidateQueries({ queryKey: ["supplier-payables"] });
      qc.invalidateQueries({ queryKey: ["purchasing-analytics"] });
      qc.invalidateQueries({ queryKey: ["products"] });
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
      await registerPurchaseReturn({
        order: order!,
        item: returnItem,
        returnQty: Number(returnQty.replace(",", ".")),
        reason: returnReason,
      });
      toast.success("Devolução registrada! Estoque e Conta a Pagar ajustados.");
      setReturnItem(null);
      qc.invalidateQueries({ queryKey: ["purchase-orders"] });
      qc.invalidateQueries({ queryKey: ["supplier-payables"] });
      qc.invalidateQueries({ queryKey: ["products"] });
      onClose();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setProcessing(false);
    }
  }
  return (
    <Dialog open={Boolean(order)} onOpenChange={(o) => !processing && !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Pedido #{order.order_number} — {order.supplier_name}
            <Badge variant={order.status === "received" ? "default" : "secondary"}>
              {order.status === "received" ? "Recebido no Estoque" : "Aguardando Recebimento"}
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
                  <th className="px-3 py-2 text-right">Devolvido</th>
                  <th className="px-3 py-2 text-right">Custo Unit.</th>
                  <th className="px-3 py-2 text-right">Total</th>
                  {order.status === "received" && (
                    <th className="px-3 py-2 text-right">Devolução</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y">
                {(order.items || []).map((it) => (
                  <tr key={it.id}>
                    <td className="px-3 py-2 font-medium">{it.product_name}</td>
                    <td className="px-3 py-2 text-right">{it.quantity}</td>
                    <td className="px-3 py-2 text-right text-rose-500">
                      {it.returned_quantity || 0}
                    </td>
                    <td className="px-3 py-2 text-right">{brl(it.unit_cost)}</td>
                    <td className="px-3 py-2 text-right font-bold">
                      {brl(it.quantity * it.unit_cost)}
                    </td>
                    {order.status === "received" && (
                      <td className="px-3 py-2 text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 text-[11px]"
                          onClick={() => {
                            setReturnItem(it);
                            setReturnQty("1");
                          }}
                        >
                          <RotateCcw className="h-3 w-3 mr-1" />
                          Devolver
                        </Button>
                      </td>
                    )}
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
                Registrar Devolução ao Fornecedor: {returnItem.product_name}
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
          {order.status !== "received" && (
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

              <label className="flex items-center gap-2 text-xs cursor-pointer">
                <input
                  type="checkbox"
                  checked={createPayable}
                  onChange={(e) => setCreatePayable(e.target.checked)}
                />
                Lançar automaticamente <strong>{brl(order.total_amount)}</strong> em{" "}
                <strong>Contas a Pagar</strong>.
              </label>

              <Button
                type="button"
                disabled={processing}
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
        </div>
      </DialogContent>
    </Dialog>
  );
}
