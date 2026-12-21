import { useState } from "react";
import { toast } from "sonner";
import { Printer, FileDown, CheckCircle2, AlertTriangle, RotateCcw } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { ReceiptSettings } from "@/repositories/receipt.repository";
import { registerReceiptPrint } from "@/repositories/receipt.repository";
import {
  downloadReceiptPdf,
  executeReceiptPrint,
  formatReceiptNumber,
  resolvePaperWidth,
  type PrintableReceiptPayload,
} from "@/services/receipt.service";
import { brl, dateTime, PAYMENT_LABEL } from "@/utils/format";

export function ReceiptPreviewModal({
  open,
  onOpenChange,
  data,
  settings,
  printError,
  onPrinted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: PrintableReceiptPayload | null;
  settings: ReceiptSettings;
  printError?: string | null;
  onPrinted?: (newCopyCount: number) => void;
}) {
  const [printing, setPrinting] = useState(false);

  if (!data) return null;

  const effectiveWidth = resolvePaperWidth(settings);
  const is58 = effectiveWidth === "58mm";
  const formattedNum = formatReceiptNumber(data.receiptNumber);
  const methodLabel =
    (PAYMENT_LABEL as Record<string, string>)[data.method] || data.method.toUpperCase();

  async function handlePrint(forceSecondCopy = false) {
    if (!data) return;
    setPrinting(true);
    try {
      let copyCount = data.copyNumber || 1;
      if (data.saleId && !data.offlineOperationId) {
        try {
          copyCount = await registerReceiptPrint(data.saleId);
        } catch {
          copyCount = forceSecondCopy ? copyCount + 1 : copyCount;
        }
      } else if (forceSecondCopy) {
        copyCount = 2;
      }

      const payloadToPrint: PrintableReceiptPayload = {
        ...data,
        isSecondCopy: forceSecondCopy || data.isSecondCopy || copyCount > 1,
        copyNumber: copyCount,
      };

      const res = await executeReceiptPrint(payloadToPrint, settings);
      if (!res.ok) {
        toast.error(res.error || "Não foi possível imprimir o cupom.");
        return;
      }

      toast.success(
        data.offlineOperationId
          ? `Comprovante provisório offline (operação ${data.offlineOperationId.slice(0, 8)}) enviado para impressão!`
          : payloadToPrint.isSecondCopy
            ? `2ª via do cupom #${formattedNum} enviada para impressão!`
            : `Cupom #${formattedNum} enviado para impressão!`,
      );
      onPrinted?.(copyCount);
    } finally {
      setPrinting(false);
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between gap-2 pr-6">
            <DialogTitle className="uppercase">Cupom #{formattedNum}</DialogTitle>
            <Badge variant="outline" className="font-mono text-[11px]">
              Impressão Térmica {effectiveWidth}
            </Badge>
          </div>
        </DialogHeader>

        {printError ? (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            <div>
              <div className="font-bold">Venda salva, mas a impressão falhou:</div>
              <div>{printError}</div>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              {data.offlineOperationId
                ? "Venda salva localmente, aguardando sincronização. Pagamento registrado manualmente, pendente de conferência; documento fiscal pendente online."
                : "Venda confirmada e salva no banco. Reimprimir não duplica a venda."}
            </span>
          </div>
        )}

        {/* Pré-visualização fiel do papel térmico (POS-58mm ou 80mm) */}
        <div className="flex justify-center rounded-xl bg-neutral-900/80 p-4 border">
          <div
            className="bg-white text-black font-mono shadow-2xl p-4 transition-all"
            style={{
              width: is58 ? "230px" : "305px",
              fontSize: is58 ? "11px" : "12px",
              lineHeight: 1.35,
            }}
          >
            <div className="text-center space-y-0.5">
              {settings.logo_url && (
                <img
                  src={settings.logo_url}
                  alt="Logo"
                  className="mx-auto max-h-10 object-contain mb-1"
                />
              )}
              <div className="font-bold text-sm uppercase">
                {settings.store_name || "SUA EMPRESA"}
              </div>
              {settings.phone && <div className="text-[10px]">Tel: {settings.phone}</div>}
              {settings.pix_key && (
                <div className="text-[10px] font-bold">Pix: {settings.pix_key}</div>
              )}
              {settings.address && <div className="text-[10px]">{settings.address}</div>}
              {settings.city && <div className="text-[10px] uppercase">{settings.city}</div>}
              {settings.cnpj && <div className="text-[10px]">CNPJ: {settings.cnpj}</div>}
              <div className="text-[10px] pt-1">Cupom não fiscal</div>
              {data.createdAt && <div className="text-[10px]">{dateTime(data.createdAt)}</div>}
              <div className="font-bold">
                {data.offlineOperationId ? (
                  <>
                    Comprovante provisório offline
                    <br />
                    <span className="text-[9px] break-all">Operação {data.offlineOperationId}</span>
                  </>
                ) : (
                  `Venda #${formattedNum}`
                )}
              </div>
            </div>

            {(data.isSecondCopy || (data.copyNumber && data.copyNumber > 1)) && (
              <div className="my-2 border border-black text-center font-bold text-[10px] py-0.5">
                *** SEGUNDA VIA ***
              </div>
            )}

            {(data.customerName?.trim() ||
              data.customerAddress?.trim() ||
              data.customerPhone?.trim()) && (
              <>
                <div className="border-t border-dashed border-black my-2" />
                <div className="text-[10px] space-y-0.5">
                  {data.customerName?.trim() && (
                    <div>
                      Cliente:{" "}
                      <span className="font-bold uppercase">{data.customerName.trim()}</span>
                    </div>
                  )}
                  {data.customerPhone?.trim() && <div>Tel: {data.customerPhone.trim()}</div>}
                  {data.customerAddress?.trim() && (
                    <div>
                      Endereço: <span className="uppercase">{data.customerAddress.trim()}</span>
                    </div>
                  )}
                </div>
              </>
            )}

            <div className="border-t border-dashed border-black my-2" />

            <div className="space-y-1.5">
              {data.items.map((it, i) => (
                <div key={i}>
                  <div className="font-bold uppercase break-words">{it.name}</div>
                  <div className="flex justify-between">
                    <span>
                      {it.qty} x {brl(it.price)}
                    </span>
                    <span>{brl(it.qty * it.price)}</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-dashed border-black my-2" />

            <div className="space-y-0.5">
              <div className="flex justify-between">
                <span>Subtotal</span>
                <span>{brl(data.subtotal)}</span>
              </div>
              {(data.discount || 0) > 0 && (
                <div className="flex justify-between">
                  <span>Desconto</span>
                  <span>- {brl(data.discount!)}</span>
                </div>
              )}
              {(data.surcharge || 0) > 0 && (
                <div className="flex justify-between">
                  <span>Acréscimo</span>
                  <span>+ {brl(data.surcharge!)}</span>
                </div>
              )}
              {(data.deliveryFee || 0) > 0 && (
                <div className="flex justify-between">
                  <span>Taxa Entrega</span>
                  <span>+ {brl(data.deliveryFee!)}</span>
                </div>
              )}
              {(data.serviceFee || 0) > 0 && (
                <div className="flex justify-between">
                  <span>Taxa Serviço</span>
                  <span>+ {brl(data.serviceFee!)}</span>
                </div>
              )}
            </div>

            <div className="flex justify-between font-bold text-sm mt-1">
              <span>TOTAL</span>
              <span>{brl(data.total)}</span>
            </div>

            <div className="border-t border-dashed border-black my-2" />

            <div className="space-y-0.5 text-[11px]">
              <div className="flex justify-between">
                <span>Pagamento</span>
                <span className="font-bold uppercase">{methodLabel}</span>
              </div>
              {data.amountPaid !== undefined && (
                <div className="flex justify-between">
                  <span>Valor pago</span>
                  <span>{brl(data.amountPaid)}</span>
                </div>
              )}
              {data.change !== undefined && (
                <div className="flex justify-between">
                  <span>Troco</span>
                  <span>{brl(data.change)}</span>
                </div>
              )}
            </div>

            <div className="border-t border-dashed border-black my-2" />

            <div className="text-center mt-2">
              <div className="font-bold">
                {settings.footer_message || "Obrigado e volte sempre!"}
              </div>

              {!is58 && settings.show_barcode && (
                <div className="my-2 flex justify-center">
                  <div className="flex h-8 items-stretch gap-[1.5px]">
                    {Array.from({ length: 34 }).map((_, idx) => (
                      <span
                        key={idx}
                        className="bg-black inline-block"
                        style={{ width: idx % 3 === 0 ? "2.5px" : "1px" }}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div className="text-[9px] text-neutral-600 mt-1">Documento sem valor fiscal</div>
            </div>
          </div>
        </div>

        <DialogFooter className="flex-wrap gap-2 sm:justify-between">
          <Button
            type="button"
            variant="outline"
            onClick={() => downloadReceiptPdf(data, settings)}
          >
            <FileDown className="h-4 w-4 mr-1.5" />
            Salvar PDF
          </Button>

          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={printing}
              onClick={() => handlePrint(true)}
            >
              <RotateCcw className="h-4 w-4 mr-1.5" />
              Imprimir 2ª Via
            </Button>

            <Button type="button" disabled={printing} onClick={() => handlePrint(false)}>
              <Printer className="h-4 w-4 mr-1.5" />
              {printing ? "Imprimindo..." : "Imprimir Agora"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
