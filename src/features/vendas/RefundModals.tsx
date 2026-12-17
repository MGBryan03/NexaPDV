import { useEffect, useMemo, useRef, useState } from "react";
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
import { requestSaleReversal } from "@/services/sales.service";
import {
  computeReversalGrossValue,
  normalizeAuthorizationMode,
  refundMethodCap,
  splitReceivableAndRefund,
  type ItemCondition,
  type ReversalKind,
} from "@/lib/reversal-rules";
import { brl, dateTime, errMsg, PAYMENT_LABEL } from "@/utils/format";
import type { SaleRefund, SaleWithSummary } from "@/types/database";

const KIND_LABEL: Record<ReversalKind, string> = {
  cancelamento: "Cancelamento",
  devolucao: "Devolução",
  estorno_financeiro: "Estorno financeiro",
};

const CONDITION_LABEL: Record<ItemCondition, string> = {
  revendavel: "Revendável (volta ao disponível)",
  danificado: "Danificado (volta ao avariado)",
  sem_retorno: "Sem retorno",
};

function refundKindLabel(refund: SaleRefund): string {
  if (refund.reversal_kind) return KIND_LABEL[refund.reversal_kind];
  return refund.refund_type === "integral" ? "Estorno integral" : "Estorno parcial";
}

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
            Registro de Reversões — Venda #{sale?.number ?? ""}
          </DialogTitle>
        </DialogHeader>

        {sale && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/40 p-3 text-center text-sm">
              <div>
                <div className="text-xs text-muted-foreground">Total Original</div>
                <div className="font-bold">{brl(sale.total ?? sale.total_amount)}</div>
              </div>
              <div>
                <div className="text-xs text-destructive">Revertido</div>
                <div className="font-bold text-destructive">-{brl(sale.total_reversed_gross)}</div>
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
                      {refundKindLabel(r)} #{idx + 1} — {dateTime(r.created_at)}
                    </span>
                    <span className="font-bold text-destructive">
                      -{brl(r.gross_amount ?? r.refunded_amount)}
                    </span>
                  </div>
                  <div className="text-xs text-muted-foreground space-y-0.5">
                    <div>
                      <strong>Motivo:</strong> {r.refund_reason}
                    </div>
                    <div>
                      Reembolso: {brl(r.refunded_amount)}
                      {r.refund_method
                        ? ` via ${(PAYMENT_LABEL as Record<string, string>)[r.refund_method] || r.refund_method}`
                        : ""}
                      {Number(r.receivable_reduction_amount) > 0
                        ? ` · conta a receber reduzida em ${brl(Number(r.receivable_reduction_amount))}`
                        : ""}
                    </div>
                    {r.refund_status && r.refund_status !== "completed" && (
                      <div className="text-amber-500">Status do reembolso: {r.refund_status}</div>
                    )}
                    {r.fiscal_status && r.fiscal_status.endsWith("_pendente") && (
                      <div className="text-amber-500">
                        Fiscal pendente: {r.fiscal_status.replaceAll("_", " ")}
                      </div>
                    )}
                  </div>
                  <div className="border-t pt-2 space-y-1">
                    {(r.sale_refund_items || []).map((ri, i) => (
                      <div key={i} className="flex justify-between text-xs">
                        <span>
                          {ri.quantity}x {ri.products?.name || "Produto"}{" "}
                          <span className="text-muted-foreground">
                            (
                            {ri.condition
                              ? CONDITION_LABEL[ri.condition]
                              : ri.returned_to_stock
                                ? "voltou ao estoque"
                                : "sem retorno ao estoque"}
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

interface SaleReversalModalProps {
  sale: SaleWithSummary | null;
  cancelSaleMode?: string;
  refundSaleMode?: string;
  onClose: () => void;
  onSuccess: () => void;
}

/**
 * Fluxo único de reversão (38.15): cancelamento comercial, devolução de
 * mercadoria (condição por item) e estorno financeiro, com método de
 * reembolso e autorização conforme o modo do cargo. O valor é proporcional
 * ao efetivamente pago; o banco recalcula e aplica os efeitos.
 */
export function SaleReversalModal({
  sale,
  cancelSaleMode,
  refundSaleMode,
  onClose,
  onSuccess,
}: SaleReversalModalProps) {
  const [kind, setKind] = useState<ReversalKind>("devolucao");
  const [selectedQtys, setSelectedQtys] = useState<Record<string, number>>({});
  const [conditions, setConditions] = useState<Record<string, ItemCondition>>({});
  const [reason, setReason] = useState("");
  const [managerPin, setManagerPin] = useState("");
  const [refundMethod, setRefundMethod] = useState<string>("automatico");
  const [refundAmount, setRefundAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const submittingRef = useRef(false);
  const attemptedRef = useRef(false);

  const authMode = normalizeAuthorizationMode(
    kind === "cancelamento" ? cancelSaleMode : refundSaleMode,
  );
  const needsPin = authMode === "pin";

  useEffect(() => {
    if (!sale) return;
    setKind(normalizeAuthorizationMode(refundSaleMode) !== "none" ? "devolucao" : "cancelamento");
    setReason("");
    setManagerPin("");
    setRefundMethod("automatico");
    setRefundAmount("");
    setIdempotencyKey(crypto.randomUUID());
    attemptedRef.current = false;
    const qtys: Record<string, number> = {};
    const conds: Record<string, ItemCondition> = {};
    (sale.sale_items || []).forEach((si) => {
      qtys[si.id] = 0;
      conds[si.id] = "revendavel";
    });
    setSelectedQtys(qtys);
    setConditions(conds);
  }, [sale, refundSaleMode]);

  // Depois de uma tentativa, mudar os dados gera nova chave (a antiga com
  // dados diferentes seria rejeitada pelo banco).
  useEffect(() => {
    if (attemptedRef.current) setIdempotencyKey(crypto.randomUUID());
  }, [kind, selectedQtys, conditions, reason, refundMethod, refundAmount]);

  const preview = useMemo(() => {
    if (!sale) return null;
    const items = sale.sale_items || [];
    const itemsSubtotal = items.reduce(
      (acc, si) => acc + Number(si.unit_price ?? si.price) * si.quantity,
      0,
    );
    const totalQuantity = items.reduce((acc, si) => acc + si.quantity, 0);
    const remainingQty = items.reduce(
      (acc, si) => acc + Math.max(si.quantity - (si.refunded_qty || 0), 0),
      0,
    );
    const returnedItems = items
      .map((si) => ({
        quantity:
          kind === "cancelamento"
            ? Math.max(si.quantity - (si.refunded_qty || 0), 0)
            : kind === "devolucao"
              ? selectedQtys[si.id] || 0
              : 0,
        unitPrice: Number(si.unit_price ?? si.price),
      }))
      .filter((item) => item.quantity > 0);
    const returnedQty = returnedItems.reduce((acc, item) => acc + item.quantity, 0);
    const saleTotal = Number(sale.total ?? sale.total_amount) || 0;
    const gross =
      kind === "estorno_financeiro"
        ? Math.min(
            Number(refundAmount.replace(",", ".")) || 0,
            Math.max(saleTotal - sale.total_reversed_gross, 0),
          )
        : computeReversalGrossValue({
            saleTotal,
            itemsSubtotal,
            totalQuantity,
            returnedItems,
            priorGrossReversed: sale.total_reversed_gross,
            completesSale: remainingQty > 0 && returnedQty >= remainingQty,
          });

    const paidByMethod: Record<string, number> = {};
    (sale.sale_payments || []).forEach((payment) => {
      const method = payment.payment_method || payment.method || "";
      if (!method || method === "fiado" || payment.status === "charge_generated") return;
      paidByMethod[method] = (paidByMethod[method] || 0) + Number(payment.amount || 0);
    });
    const paidEffective = Object.values(paidByMethod).reduce((acc, v) => acc + v, 0);
    const priorByMethod: Record<string, number> = {};
    (sale.sale_refunds || []).forEach((refund) => {
      (refund.sale_refund_allocations || []).forEach((allocation) => {
        priorByMethod[allocation.method] =
          (priorByMethod[allocation.method] || 0) + Number(allocation.amount || 0);
      });
    });
    const outstanding = Math.max(Number(sale.remaining_amount) || 0, 0);
    const split = splitReceivableAndRefund({
      grossValue: gross,
      outstandingReceivable: outstanding,
      paidEffective,
      priorMoneyRefunded: sale.total_refunded,
    });
    const methodCap =
      refundMethod === "automatico"
        ? null
        : refundMethodCap({
            method: refundMethod,
            paidByMethod,
            priorRefundedByMethod: priorByMethod,
            paidEffective,
            priorMoneyRefunded: sale.total_refunded,
          });
    return { gross, ...split, methodCap, returnedQty };
  }, [sale, kind, selectedQtys, refundAmount, refundMethod]);

  async function handleConfirm() {
    if (submittingRef.current || busy || !sale || !preview) return;
    if (reason.trim().length < 3) {
      return void toast.error("Informe a justificativa (mínimo 3 caracteres).");
    }
    if (needsPin && !/^\d{4,8}$/.test(managerPin.trim())) {
      return void toast.error("Digite o PIN do gerente (4 a 8 dígitos).");
    }
    if (kind === "devolucao" && preview.returnedQty <= 0) {
      return void toast.error("Selecione pelo menos 1 item para a devolução.");
    }
    if (kind === "estorno_financeiro" && preview.gross <= 0) {
      return void toast.error("Informe o valor do estorno financeiro.");
    }
    if (preview.methodCap !== null && preview.moneyRefund > preview.methodCap + 0.009) {
      return void toast.error(
        `Reembolso de ${brl(preview.moneyRefund)} maior que o recebido nessa modalidade (${brl(preview.methodCap)}).`,
      );
    }

    const items =
      kind === "estorno_financeiro"
        ? null
        : (sale.sale_items || [])
            .map((si) => ({
              sale_item_id: si.id,
              quantity:
                kind === "cancelamento"
                  ? Math.max(si.quantity - (si.refunded_qty || 0), 0)
                  : selectedQtys[si.id] || 0,
              condition: conditions[si.id] || "revendavel",
            }))
            .filter((item) => item.quantity > 0);

    submittingRef.current = true;
    attemptedRef.current = true;
    setBusy(true);
    try {
      const result = await requestSaleReversal({
        saleId: sale.id,
        kind,
        reason,
        managerPin: needsPin ? managerPin : undefined,
        items,
        refundMethod: refundMethod === "automatico" ? null : refundMethod,
        refundAmount:
          kind === "estorno_financeiro" ? Number(refundAmount.replace(",", ".")) || null : null,
        idempotencyKey,
      });
      toast.success(
        `${KIND_LABEL[kind]} registrado: revertido ${brl(result.gross_amount)}, ` +
          `reembolso ${brl(result.refunded_amount)}` +
          (result.receivable_reduction_amount > 0
            ? `, conta a receber -${brl(result.receivable_reduction_amount)}`
            : "") +
          ".",
      );
      (result.warnings || []).forEach((warning) => toast.warning(warning));
      if (result.refund_status === "pending_provider") {
        toast.warning("Estorno pendente de confirmação do provedor de pagamento.");
      }
      if (result.refund_status === "pending_cash") {
        toast.warning("Reembolso em dinheiro ficou pendente: nenhum caixa aberto.");
      }
      onSuccess();
      onClose();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  }

  const availableKinds: ReversalKind[] = [
    ...(normalizeAuthorizationMode(cancelSaleMode) !== "none"
      ? (["cancelamento"] as ReversalKind[])
      : []),
    ...(normalizeAuthorizationMode(refundSaleMode) !== "none"
      ? (["devolucao", "estorno_financeiro"] as ReversalKind[])
      : []),
  ];

  return (
    <Dialog
      open={!!sale}
      onOpenChange={(open) => {
        if (!busy && !open) onClose();
      }}
    >
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl uppercase">
            Reversão — Venda #{sale?.number ?? ""}
          </DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-3 gap-2">
          {availableKinds.map((option) => (
            <Button
              key={option}
              type="button"
              variant={kind === option ? "default" : "secondary"}
              onClick={() => setKind(option)}
            >
              {KIND_LABEL[option]}
            </Button>
          ))}
        </div>

        {kind !== "estorno_financeiro" && sale && (
          <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
            <div className="text-xs font-bold uppercase text-muted-foreground">
              {kind === "cancelamento"
                ? "Itens que retornam (condição por item):"
                : "Selecione os itens e a condição de cada um:"}
            </div>
            {(sale.sale_items || []).map((si) => {
              const available = Math.max(si.quantity - (si.refunded_qty || 0), 0);
              if (available <= 0) return null;
              const current = kind === "cancelamento" ? available : selectedQtys[si.id] || 0;
              return (
                <div key={si.id} className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex-1 truncate">
                    {si.products?.name || si.product_name || "Produto"}
                    {si.variant_name_snapshot ? ` (${si.variant_name_snapshot})` : ""}{" "}
                    <span className="text-xs text-muted-foreground">
                      (restam {available} · {brl(Number(si.unit_price ?? si.price))})
                    </span>
                  </span>
                  {kind === "devolucao" && (
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setSelectedQtys((prev) => ({
                            ...prev,
                            [si.id]: Math.max(current - 1, 0),
                          }))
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
                  )}
                  <select
                    className="h-9 rounded-md border bg-background px-2 text-xs"
                    value={conditions[si.id] || "revendavel"}
                    onChange={(e) =>
                      setConditions((prev) => ({
                        ...prev,
                        [si.id]: e.target.value as ItemCondition,
                      }))
                    }
                  >
                    <option value="revendavel">{CONDITION_LABEL.revendavel}</option>
                    <option value="danificado">{CONDITION_LABEL.danificado}</option>
                  </select>
                </div>
              );
            })}
          </div>
        )}

        {kind === "estorno_financeiro" && (
          <div className="space-y-1">
            <label className="text-xs font-semibold uppercase text-muted-foreground">
              Valor do estorno (sem retorno de mercadoria) *
            </label>
            <Input
              inputMode="decimal"
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
              placeholder="Ex: 25,00"
            />
          </div>
        )}

        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold uppercase text-muted-foreground">
              Método de reembolso
            </label>
            <select
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              value={refundMethod}
              onChange={(e) => setRefundMethod(e.target.value)}
            >
              <option value="automatico">Automático (mesma modalidade da venda)</option>
              <option value="dinheiro">Dinheiro (saída da gaveta)</option>
              <option value="pix">Pix</option>
              <option value="debito">Cartão de débito</option>
              <option value="credito">Cartão de crédito</option>
              <option value="transferencia">Transferência</option>
              <option value="credito_cliente">Crédito do cliente</option>
            </select>
            {preview?.methodCap !== null && preview && (
              <div className="text-xs text-muted-foreground">
                Saldo reembolsável nessa modalidade: {brl(preview.methodCap)}
              </div>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold uppercase text-muted-foreground">
              Justificativa *
            </label>
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ex: Cliente desistiu, produto danificado, cobrança duplicada..."
            />
          </div>

          {needsPin && (
            <div className="space-y-1">
              <label className="text-xs font-semibold uppercase text-muted-foreground">
                PIN do Gerente *
              </label>
              <Input
                type="password"
                autoComplete="off"
                inputMode="numeric"
                value={managerPin}
                onChange={(e) => setManagerPin(e.target.value)}
                placeholder="Digite o PIN definido em Configurar Empresa"
              />
            </div>
          )}

          {preview && (
            <div className="grid grid-cols-3 gap-2 rounded-lg border bg-muted/40 p-3 text-center text-sm">
              <div>
                <div className="text-xs text-muted-foreground">Valor revertido</div>
                <div className="font-bold">{brl(preview.gross)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Conta a receber</div>
                <div className="font-bold">-{brl(preview.receivableReduction)}</div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Reembolso</div>
                <div className="font-bold text-destructive">{brl(preview.moneyRefund)}</div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            size="lg"
            variant="destructive"
            className="w-full"
            disabled={busy}
            onClick={handleConfirm}
          >
            {busy ? "Processando reversão..." : `Confirmar ${KIND_LABEL[kind]}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Compatibilidade: o modal antigo de estorno é o fluxo único de reversão. */
export function NewRefundModal(props: SaleReversalModalProps) {
  return <SaleReversalModal {...props} />;
}
