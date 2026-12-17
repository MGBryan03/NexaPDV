import { PageLoadingSkeleton } from "@/components/PageFeedback";
import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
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
import { RefundDetailsModal, SaleReversalModal } from "@/features/vendas/RefundModals";
import { formatSaleSummary } from "@/services/sales.service";
import type { Sale, SaleWithSummary } from "@/types/database";
import type { PrintableReceiptPayload } from "@/services/receipt.service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { brl, dateTime, errMsg, PAYMENT_LABEL } from "@/utils/format";

export const Route = createFileRoute("/_authenticated/vendas")({
  head: () => ({
    meta: [
      { title: "Histórico de Vendas — NexaPDV" },
      { name: "description", content: "Histórico de vendas." },
    ],
  }),
  component: () => (
    <FeatureGate module="pdv">
      <VendasPage />
    </FeatureGate>
  ),
});

interface SaleItemRow {
  id: string;
  sale_id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  refunded_qty: number;
  unit_price: number;
  price: number;
  variant_id?: string | null;
  variant_name_snapshot?: string | null;
  products?: { name: string } | null;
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
  customer_id?: string | null;
  total_amount?: number;
  remaining_amount?: number;
  sale_items?: SaleItemRow[];
  sale_payments?: Sale["sale_payments"];
  sale_refunds?: Sale["sale_refunds"];
}

function VendasPage() {
  const qc = useQueryClient();
  const { cancelSaleMode, refundSaleMode, fiscalIncluded, licenseCanWrite } = usePermissions();
  const canReverseSales = cancelSaleMode !== "none" || refundSaleMode !== "none";

  const { data: sales = [], isLoading } = useQuery({
    queryKey: ["sales"],
    queryFn: async () => {
      const companyId = await getCurrentCompanyId();
      if (!companyId) return [] as SaleRow[];
      const { data, error } = await supabase
        .from("sales")
        .select(
          "*, sale_items(*, products(name)), sale_payments(id, payment_method, method, amount, status, verified_by_provider), sale_refunds(id, refund_type, reversal_kind, gross_amount, receivable_reduction_amount, refund_method, refund_status, fiscal_status, refunded_amount, refund_reason, created_at, sale_refund_items(sale_item_id, product_id, variant_id, quantity, unit_price, effective_unit_price, subtotal, returned_to_stock, condition, products(name)), sale_refund_allocations(id, method, amount, status, cash_movement_id, financial_entry_id, card_receivable_reduction_amount))",
        )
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

  // Fiscal é só do superadmin Nexa: cliente não busca documentos nem
  // configurações fiscais ao abrir o histórico de vendas.
  const { data: fiscalDocs = [] } = useQuery({
    queryKey: ["fiscal-documents"],
    enabled: fiscalIncluded,
    queryFn: async () => {
      const companyId = await getCurrentCompanyId();
      if (!companyId) return [];
      return listFiscalDocuments(companyId);
    },
  });

  const { data: fiscalSettings } = useQuery({
    queryKey: ["fiscal-settings-vendas"],
    enabled: fiscalIncluded,
    queryFn: async () => {
      const companyId = await getCurrentCompanyId();
      if (!companyId) return null;
      return getFiscalSettings(companyId).catch(() => null);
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
    if (!fiscalIncluded) {
      return toast.error("Emissão fiscal indisponível: módulo em homologação.");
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
  const [reversalTarget, setReversalTarget] = useState<SaleWithSummary | null>(null);
  const [refundDetailsTarget, setRefundDetailsTarget] = useState<SaleWithSummary | null>(null);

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

  if (isLoading) return <PageLoadingSkeleton rows={6} cards={3} />;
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
              const splitMethods = Array.from(
                new Set(
                  (s.sale_payments || [])
                    .map((sp) => String(sp.payment_method || sp.method || ""))
                    .filter(Boolean),
                ),
              );
              const methodKey = String(s.payment_method || "dinheiro");
              const methodLabel =
                splitMethods.length > 0
                  ? splitMethods
                      .map((m) => (PAYMENT_LABEL as Record<string, string>)[m] || m)
                      .join(" + ")
                  : (PAYMENT_LABEL as Record<string, string>)[methodKey] || methodKey;

              return (
                <tr key={s.id} className="border-b last:border-0 hover:bg-muted/20">
                  <td className="p-3">
                    <div className="font-bold">Venda #{s.receipt_number || s.number || 1}</div>
                    <div className="text-xs font-mono text-muted-foreground">
                      Cupom #{receiptCode}
                      {s.number && s.receipt_number && s.number !== s.receipt_number
                        ? ` · registro interno #${s.number}`
                        : ""}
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
                    <Badge variant="outline">{methodLabel}</Badge>
                  </td>
                  <td className="text-right font-mono font-bold text-primary">
                    {brl(Number(s.total || 0))}
                  </td>
                  <td className="text-center">
                    {s.status === "completed" || s.status === "concluida" ? (
                      <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/30">
                        Concluída
                      </Badge>
                    ) : s.status === "parcialmente_cancelada" ||
                      s.status === "partially_refunded" ? (
                      <Badge className="bg-amber-500/20 text-amber-300 border-amber-500/30">
                        Parcialmente revertida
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
                      {s.status === "completed" &&
                        fiscalIncluded &&
                        (fiscalBySaleId.has(s.id) || fiscalSettings?.fiscal_enabled) && (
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

                      {(s.sale_refunds?.length ?? 0) > 0 && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setRefundDetailsTarget(formatSaleSummary(s as unknown as Sale))
                          }
                        >
                          Reversões
                        </Button>
                      )}
                      {(s.status === "completed" ||
                        s.status === "concluida" ||
                        s.status === "parcialmente_cancelada" ||
                        s.status === "partially_refunded") &&
                        canReverseSales &&
                        licenseCanWrite && (
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-destructive hover:text-destructive"
                            onClick={() =>
                              setReversalTarget(formatSaleSummary(s as unknown as Sale))
                            }
                          >
                            <XCircle className="h-4 w-4 mr-1" />
                            {cancelSaleMode === "pin" || refundSaleMode === "pin"
                              ? "Reverter (PIN gerente)"
                              : "Reverter"}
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

      <SaleReversalModal
        sale={reversalTarget}
        cancelSaleMode={cancelSaleMode}
        refundSaleMode={refundSaleMode}
        onClose={() => setReversalTarget(null)}
        onSuccess={() => {
          qc.invalidateQueries({ queryKey: ["sales"] });
          qc.invalidateQueries({ queryKey: ["products"] });
          qc.invalidateQueries({ queryKey: ["session-summary"] });
          qc.invalidateQueries({ queryKey: ["fiscal-documents"] });
        }}
      />

      <RefundDetailsModal
        sale={refundDetailsTarget}
        onClose={() => setRefundDetailsTarget(null)}
        onPrintVoucher={(sale) => {
          setRefundDetailsTarget(null);
          openSaleReceiptPreview(sale as unknown as SaleRow);
        }}
      />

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
