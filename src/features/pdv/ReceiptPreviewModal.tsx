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
  buildThermalReceiptHtml,
  downloadReceiptPdf,
  executeReceiptPrint,
  formatReceiptNumber,
  resolvePaperWidth,
  type PrintableReceiptPayload,
} from "@/services/receipt.service";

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
  // Mesma geração da impressão definitiva: a prévia não tem layout
  // paralelo, fonte diferente nem calibração divergente.
  const previewHtml = buildThermalReceiptHtml(data, settings);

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

        {/* Pré-visualização = mesmo HTML enviado à impressora. */}
        <div className="flex justify-center rounded-xl bg-neutral-900/80 p-4 border overflow-auto">
          <iframe
            title={`Pré-visualização do cupom ${effectiveWidth}`}
            srcDoc={previewHtml}
            sandbox=""
            className="bg-white shadow-2xl"
            style={{ width: effectiveWidth, height: "560px", border: 0 }}
          />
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
