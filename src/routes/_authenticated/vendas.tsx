import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Search, XCircle, Printer, Eye } from "lucide-react";
import { FileCheck2, FilePlus2 } from "lucide-react";
import {
  getFiscalSettings,
  issueFiscalFromSale,
  listFiscalDocuments,
  printFiscalDanfe,
} from "@/services/fiscal.service";
import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { usePermissions } from "@/hooks/usePermissions";
import { DEFAULT_RECEIPT_SETTINGS, fetchReceiptSettings } from "@/repositories/receipt.repository";
import { ReceiptPreviewModal } from "@/features/pdv/ReceiptPreviewModal";
import type { PrintableReceiptPayload } from "@/services/receipt.service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { brl, dateTime, errMsg, PAYMENT_LABEL } from "@/utils/format";

export const Route = createFileRoute("/_authenticated/vendas")({
  head: () => ({
    meta: [
      { title: "Histórico de Vendas — NexaPDV" },
      { name: "description", content: "Histórico de vendas." },
    ],
  }),
  component: VendasPage,
});

interface SaleItemRow {
  id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  unit_price: number;
}

interface SaleRow {
  id: string;
  number: number;
  receipt_number?: number | null;
  print_count?: number;
  created_at: string;
  subtotal: number;
  discount: number;
  surcharge?: number;
  delivery_fee?: number;
  service_fee?: number;
  total: number;
  payment_method: string;
  amount_paid?: number;
  change_amount?: number;
  status: string;
  customer_name?: string | null;
  customer_address?: string | null;
  customer_phone?: string | null;
  sale_items?: SaleItemRow[];
}

function VendasPage() {
  const qc = useQueryClient();
  const { cancelSaleMode, hasPlanBusiness, fiscalIncluded } = usePermissions();
  const canCancelSales = cancelSaleMode !== "none";

  const { data: sales = [], isLoading } = useQuery({
    queryKey: ["sales"],
    queryFn: async () => {
      const companyId = await getCurrentCompanyId();
      if (!companyId) return [] as SaleRow[];
      const { data, error } = await supabase
        .from("sales")
        .select("*, sale_items(*)")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data || []) as SaleRow[];
    },
  });

  const { data: receiptSettingsData } = useQuery({
    queryKey: ["receipt-settings"],
    queryFn: fetchReceiptSettings,
  });
  const receiptSettings = receiptSettingsData || { company_id: "", ...DEFAULT_RECEIPT_SETTINGS };
  const [fiscalBusyId, setFiscalBusyId] = useState<string | null>(null);

  const { data: fiscalDocs = [] } = useQuery({
    queryKey: ["fiscal-documents"],
    queryFn: async () => {
      const companyId = await getCurrentCompanyId();
      if (!companyId) return [];
      return listFiscalDocuments(companyId);
    },
  });

  const fiscalBySaleId = useMemo(() => {
    const map = new Map<string, (typeof fiscalDocs)[number]>();
    fiscalDocs.forEach((d) => {
      if (d.sale_id && d.status === "authorized") map.set(d.sale_id, d);
    });
    return map;
  }, [fiscalDocs]);

  async function handleSaleFiscalAction(s: SaleRow) {
    if (!hasPlanBusiness || !fiscalIncluded) {
      return toast.error(
        "Emissão de NFC-e disponível a partir do Plano Business com Módulo Fiscal.",
      );
    }
    setFiscalBusyId(s.id);
    try {
      const companyId = await getCurrentCompanyId();
      if (!companyId) throw new Error("Empresa não identificada.");
      const settings = await getFiscalSettings(companyId);
      if (!settings.fiscal_enabled) {
        return toast.error("Ative o Módulo Fiscal antes de emitir NFC-e.");
      }
      const existing = fiscalBySaleId.get(s.id);
      const doc =
        existing ||
        (await issueFiscalFromSale({
          companyId,
          saleId: s.id,
          docModel: "65",
        }));
      qc.invalidateQueries({ queryKey: ["fiscal-documents"] });
      if (!existing) {
        toast.success(`NFC-e #${doc.doc_number} autorizada com sucesso!`);
      }
      await printFiscalDanfe(doc, settings);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setFiscalBusyId(null);
    }
  }

  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"all" | "completed" | "cancelled">("all");
  const [cancelTarget, setCancelTarget] = useState<SaleRow | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const [previewSale, setPreviewSale] = useState<PrintableReceiptPayload | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);

  const filtered = useMemo(
    () =>
      sales.filter((s) => {
        if (status !== "all" && s.status !== status) return false;
        const term = q.trim().toLowerCase();
        if (!term) return true;
        const itemsList = Array.isArray(s.sale_items) ? s.sale_items : [];
        return (
          String(s.number ?? "").includes(term) ||
          String(s.receipt_number ?? "").includes(term) ||
          (s.customer_name || "").toLowerCase().includes(term) ||
          itemsList.some((i) => (i.product_name || "").toLowerCase().includes(term))
        );
      }),
    [sales, q, status],
  );

  function openSaleReceiptPreview(s: SaleRow) {
    const receiptNum = Number(s.receipt_number || s.number || 1);
    const copyCount = Math.max(1, Number(s.print_count || 1));
    const itemsList = Array.isArray(s.sale_items) ? s.sale_items : [];

    setPreviewSale({
      saleId: s.id,
      receiptNumber: receiptNum,
      createdAt: s.created_at,
      items: itemsList.map((it) => ({
        name: it.product_name || "Produto",
        qty: Number(it.quantity || 1),
        price: Number(it.unit_price || 0),
      })),
      subtotal: Number(s.subtotal || 0),
      discount: Number(s.discount || 0),
      surcharge: Number(s.surcharge || 0),
      deliveryFee: Number(s.delivery_fee || 0),
      serviceFee: Number(s.service_fee || 0),
      total: Number(s.total || 0),
      method: s.payment_method || "dinheiro",
      amountPaid: Number(s.amount_paid || s.total || 0),
      change: Number(s.change_amount || 0),
      customerName: s.customer_name || undefined,
      customerAddress: s.customer_address || undefined,
      customerPhone: s.customer_phone || undefined,
      isSecondCopy: true,
      copyNumber: copyCount + 1,
    });
    setPreviewOpen(true);
  }

  async function handleCancel() {
    if (!canCancelSales) return toast.error("Seu cargo não tem permissão para cancelar vendas.");
    if (!cancelTarget) return;
    if (!reason.trim()) return toast.error("Informe o motivo do cancelamento");
    setBusy(true);
    try {
      const { error } = await supabase.rpc("cancel_sale", {
        _sale_id: cancelTarget.id,
        _reason: reason.trim(),
      });
      if (error) throw error;
      qc.invalidateQueries({ queryKey: ["sales"] });
      qc.invalidateQueries({ queryKey: ["products"] });
      qc.invalidateQueries({ queryKey: ["session-summary"] });
      toast.success(`Venda #${cancelTarget.number} cancelada e estoque estornado!`);
      setCancelTarget(null);
      setReason("");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  if (isLoading) return null;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold uppercase">Histórico de Vendas</h1>
          <p className="text-sm text-muted-foreground">
            Consulte vendas, emita 2ª via identificada, salve PDF ou faça estorno de estoque.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-64">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Nº venda, cupom, cliente ou item..."
              className="pl-9"
            />
          </div>
          {(["all", "completed", "cancelled"] as const).map((st) => (
            <Button
              key={st}
              size="sm"
              variant={status === st ? "default" : "outline"}
              onClick={() => setStatus(st)}
            >
              {st === "all" ? "Todas" : st === "completed" ? "Concluídas" : "Canceladas"}
            </Button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-muted-foreground">
            <tr>
              <th className="p-3">Venda / Cupom</th>
              <th>Data / Hora</th>
              <th>Cliente / Itens</th>
              <th>Pagamento</th>
              <th className="text-right">Total</th>
              <th className="text-center">Status</th>
              <th className="text-right p-3">Ações</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="p-8 text-center text-muted-foreground">
                  Nenhuma venda encontrada.
                </td>
              </tr>
            )}
            {filtered.map((s) => {
              const itemsList = Array.isArray(s.sale_items) ? s.sale_items : [];
              const receiptCode = String(s.receipt_number || s.number || 1).padStart(6, "0");
              const itemsCount = itemsList.reduce((acc, it) => acc + Number(it?.quantity || 0), 0);
              const methodKey = String(s.payment_method || "dinheiro");

              return (
                <tr key={s.id} className="border-b last:border-0 hover:bg-muted/20">
                  <td className="p-3">
                    <div className="font-bold">Venda #{s.number ?? 1}</div>
                    <div className="text-xs font-mono text-muted-foreground">
                      Cupom #{receiptCode}
                    </div>
                  </td>
                  <td className="text-xs">{s.created_at ? dateTime(s.created_at) : "—"}</td>
                  <td>
                    <div className="font-medium">{s.customer_name || "Consumidor Final"}</div>
                    <div className="text-xs text-muted-foreground truncate max-w-xs">
                      {itemsCount} {itemsCount === 1 ? "item" : "itens"}
                      {itemsList.length > 0
                        ? ` · ${itemsList.map((i) => i?.product_name || "Produto").join(", ")}`
                        : ""}
                    </div>
                  </td>
                  <td>
                    <Badge variant="outline">
                      {(PAYMENT_LABEL as Record<string, string>)[methodKey] || methodKey}
                    </Badge>
                  </td>
                  <td className="text-right font-mono font-bold text-primary">
                    {brl(Number(s.total || 0))}
                  </td>
                  <td className="text-center">
                    {s.status === "completed" ? (
                      <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/30">
                        Concluída
                      </Badge>
                    ) : (
                      <Badge variant="destructive">Cancelada</Badge>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => openSaleReceiptPreview(s)}
                        title="Pré-visualizar, salvar PDF ou imprimir 2ª via"
                      >
                        <Eye className="h-3.5 w-3.5 mr-1" />
                        <Printer className="h-3.5 w-3.5 mr-1" />
                        2ª Via / PDF
                      </Button>
                      {s.status === "completed" && hasPlanBusiness && fiscalIncluded && (
                        <Button
                          size="sm"
                          variant={fiscalBySaleId.has(s.id) ? "secondary" : "outline"}
                          disabled={fiscalBusyId === s.id}
                          onClick={() => handleSaleFiscalAction(s)}
                          title={
                            fiscalBySaleId.has(s.id)
                              ? "Imprimir DANFE NFC-e já autorizado"
                              : "Emitir NFC-e opcional para esta venda"
                          }
                        >
                          {fiscalBySaleId.has(s.id) ? (
                            <>
                              <FileCheck2 className="h-3.5 w-3.5 mr-1 text-emerald-400" />
                              DANFE NFC-e
                            </>
                          ) : (
                            <>
                              <FilePlus2 className="h-3.5 w-3.5 mr-1 text-amber-400" />
                              Emitir NFC-e
                            </>
                          )}
                        </Button>
                      )}

                      {s.status === "completed" && canCancelSales && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="text-destructive hover:text-destructive"
                          onClick={() => setCancelTarget(s)}
                        >
                          <XCircle className="h-4 w-4 mr-1" />
                          Cancelar
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Dialog
        open={Boolean(cancelTarget)}
        onOpenChange={(o) => {
          if (!o) setCancelTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="uppercase">Cancelar Venda #{cancelTarget?.number}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              O estoque dos itens será estornado automaticamente e o valor será abatido do caixa.
            </p>
            <Input
              placeholder="Motivo obrigatório do cancelamento..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCancelTarget(null)}>
              Voltar
            </Button>
            <Button type="button" variant="destructive" disabled={busy} onClick={handleCancel}>
              Confirmar Cancelamento
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ReceiptPreviewModal
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        data={previewSale}
        settings={receiptSettings}
        onPrinted={(newCopyCount) => {
          qc.invalidateQueries({ queryKey: ["sales"] });
          if (previewSale) {
            setPreviewSale({
              ...previewSale,
              isSecondCopy: true,
              copyNumber: newCopyCount,
            });
          }
        }}
      />
    </div>
  );
}
