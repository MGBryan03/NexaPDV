import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { requestSaleRefund } from "@/services/sales.service";
import { brl, dateTime, errMsg } from "@/utils/format";
import type { SaleRefund, SaleWithSummary } from "@/types/database";

interface RefundDetailsModalProps {
  sale: SaleWithSummary | null;
  onClose: () => void;
  onPrintVoucher: (sale: SaleWithSummary, refund: SaleRefund) => void;
}

export function RefundDetailsModal({ sale, onClose, onPrintVoucher }: RefundDetailsModalProps) {
  return (
    <Dialog
      open={!!sale}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-2xl uppercase">
            Registro de Estornos — Venda #{sale?.number ?? ""}
          </DialogTitle>
        </DialogHeader>

        {sale && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/40 p-3 text-center text-sm">
              <div>
                <div className="text-xs text-muted-foreground">Total Original</div>
                <div className="font-bold">{brl(sale.total_amount)}</div>
              </div>
              <div>
                <div className="text-xs text-destructive">Total Devolvido</div>
                <div className="font-bold text-destructive">-{brl(sale.total_refunded)}</div>
              </div>
              <div>
                <div className="text-xs text-emerald-500">Valor Líquido</div>
                <div className="font-bold text-emerald-500">{brl(sale.net_total)}</div>
              </div>
            </div>

            <div className="space-y-3 max-h-72 overflow-y-auto">
              {(sale.sale_refunds || []).map((r, idx) => (
                <div key={r.id} className="rounded-lg border p-3 space-y-2 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-bold uppercase text-xs">
                      Estorno #{idx + 1} ({r.refund_type}) — {dateTime(r.created_at)}
                    </span>
                    <span className="font-bold text-destructive">-{brl(r.refunded_amount)}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    <strong>Motivo:</strong> {r.refund_reason}
                  </div>
                  <div className="border-t pt-2 space-y-1">
                    {(r.sale_refund_items || []).map((ri, i) => (
                      <div key={i} className="flex justify-between text-xs">
                        <span>
                          {ri.quantity}x {ri.products?.name || "Produto"}{" "}
                          <span className="text-muted-foreground">
                            ({ri.returned_to_stock ? "voltou ao estoque" : "sem retorno ao estoque"}
                            )
                          </span>
                        </span>
                        <span className="font-mono">{brl(ri.subtotal)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="pt-1 text-right">
                    <Button size="sm" variant="outline" onClick={() => onPrintVoucher(sale, r)}>
                      <Printer className="h-3.5 w-3.5 mr-1.5" />
                      Imprimir Comprovante de Estorno
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface NewRefundModalProps {
  sale: SaleWithSummary | null;
  onClose: () => void;
  onSuccess: () => void;
}

export function NewRefundModal({ sale, onClose, onSuccess }: NewRefundModalProps) {
  const [refundMode, setRefundMode] = useState<"integral" | "parcial">("integral");
  const [selectedQtys, setSelectedQtys] = useState<Record<string, number>>({});
  const [reason, setReason] = useState("");
  const [managerPin, setManagerPin] = useState("");
  const [returnStock, setReturnStock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!sale) return;
    setRefundMode("integral");
    setReason("");
    setManagerPin("");
    setReturnStock(true);
    setIdempotencyKey(crypto.randomUUID());
    const initial: Record<string, number> = {};
    (sale.sale_items || []).forEach((si) => {
      initial[si.id] = 0;
    });
    setSelectedQtys(initial);
  }, [sale]);

  async function handleConfirm() {
    if (submittingRef.current || busy || !sale) return;

    const itemsPayload =
      refundMode === "parcial"
        ? Object.entries(selectedQtys)
            .filter(([_, qty]) => qty > 0)
            .map(([sale_item_id, quantity]) => ({ sale_item_id, quantity }))
        : null;

    submittingRef.current = true;
    setBusy(true);

    try {
      await requestSaleRefund({
        saleId: sale.id,
        mode: refundMode,
        reason,
        managerPin,
        returnToStock: returnStock,
        items: itemsPayload,
        idempotencyKey,
      });

      toast.success(
        refundMode === "integral"
          ? "Estorno integral registrado com sucesso!"
          : "Estorno parcial registrado com sucesso!",
      );
      onSuccess();
      onClose();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={!!sale}
      onOpenChange={(open) => {
        if (!busy && !open) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-2xl uppercase">
            Estorno — Venda #{sale?.number ?? ""}
          </DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant={refundMode === "integral" ? "default" : "secondary"}
            onClick={() => setRefundMode("integral")}
          >
            Estorno Integral
          </Button>
          <Button
            type="button"
            variant={refundMode === "parcial" ? "default" : "secondary"}
            onClick={() => setRefundMode("parcial")}
          >
            Estorno Parcial
          </Button>
        </div>

        {refundMode === "parcial" && sale && (
          <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
            <div className="text-xs font-bold uppercase text-muted-foreground">
              Selecione os itens para devolver:
            </div>
            {(sale.sale_items || []).map((si) => {
              const available = Math.max((si.quantity || 0) - (si.refunded_qty || 0), 0);
              if (available <= 0) return null;
              const current = selectedQtys[si.id] || 0;
              return (
                <div key={si.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex-1 truncate">
                    {si.products?.name || "Produto"}{" "}
                    <span className="text-xs text-muted-foreground">(restam {available})</span>
                  </span>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setSelectedQtys((prev) => ({ ...prev, [si.id]: Math.max(current - 1, 0) }))
                      }
                    >
                      -
                    </Button>
                    <span className="w-6 text-center font-mono">{current}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setSelectedQtys((prev) => ({
                          ...prev,
                          [si.id]: Math.min(current + 1, available),
                        }))
                      }
                    >
                      +
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold uppercase text-muted-foreground">
              Motivo do cancelamento *
            </label>
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ex: Cliente desistiu, produto trocado, erro de lançamento..."
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold uppercase text-muted-foreground">
              PIN do Gerente *
            </label>
            <Input
              type="password"
              inputMode="numeric"
              value={managerPin}
              onChange={(e) => setManagerPin(e.target.value)}
              placeholder="Digite o PIN definido em Configurar Empresa"
            />
          </div>

          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={returnStock}
              onChange={(e) => setReturnStock(e.target.checked)}
              className="h-4 w-4"
            />
            Devolver produtos ao estoque automaticamente
          </label>
        </div>

        <DialogFooter>
          <Button
            size="lg"
            variant="destructive"
            className="w-full"
            disabled={busy}
            onClick={handleConfirm}
          >
            {busy ? "Processando estorno..." : "Confirmar Estorno"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
