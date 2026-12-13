import { fetchCompanySales, executeSaleRefundRpc } from "@/repositories/sales.repository";
import { processRefundSchema } from "@/schemas/pdv.schema";
import { brl, roundMoney } from "@/utils/format";
import type { RefundItemInput, Sale, SaleRefund, SaleWithSummary } from "@/types/database";
import type { ReceiptData } from "@/components/Receipt";

export async function listSalesWithSummary(): Promise<SaleWithSummary[]> {
  const rawSales = await fetchCompanySales();
  return rawSales.map(formatSaleSummary);
}

export function formatSaleSummary(sale: Sale): SaleWithSummary {
  const itemsDescription =
    sale.sale_items && sale.sale_items.length > 0
      ? sale.sale_items.map((si) => `${si.quantity}x ${si.products?.name || "Produto"}`).join(", ")
      : "Nenhum item";

  const refunds = sale.sale_refunds || [];
  const totalRefunded = roundMoney(
    refunds.reduce((acc, r) => acc + (Number(r.refunded_amount) || 0), 0),
  );
  const totalAmount = roundMoney(Number(sale.total_amount) || 0);
  const netTotal = roundMoney(Math.max(totalAmount - totalRefunded, 0));

  return {
    ...sale,
    total_amount: totalAmount,
    total_refunded: totalRefunded,
    net_total: netTotal,
    items_summary: itemsDescription,
    sale_refunds: refunds,
  };
}

export async function requestSaleRefund(input: {
  saleId: string;
  mode: "integral" | "parcial";
  reason: string;
  managerPin: string;
  returnToStock: boolean;
  items: RefundItemInput[] | null;
  idempotencyKey: string;
}) {
  const validated = processRefundSchema.parse(input);

  return await executeSaleRefundRpc({
    saleId: validated.saleId,
    reason: validated.reason,
    managerPin: validated.managerPin,
    items: validated.mode === "parcial" ? validated.items : null,
    returnToStock: validated.returnToStock,
    idempotencyKey:
      (validated as { idempotencyKey?: string }).idempotencyKey ||
      input.idempotencyKey ||
      crypto.randomUUID(),
  });
}

export function buildSaleReprintReceipt(s: SaleWithSummary): ReceiptData {
  const items = s.sale_items || [];
  const refunds = s.sale_refunds || [];
  const subtotal = roundMoney(
    items.reduce((acc, item) => acc + Number(item.price) * item.quantity, 0),
  );
  const total = Number(s.total_amount) || 0;
  const refunded = Number(s.total_refunded) || 0;
  const netTotal = roundMoney(Math.max(total - refunded, 0));
  const paid = Number(s.amount_paid) || 0;
  const change = roundMoney(Math.max(paid - total, 0));

  const receiptItems = items.map((i) => ({
    name: i.products?.name || "Produto",
    qty: i.quantity,
    unit: Number(i.price),
    total: roundMoney(Number(i.price) * i.quantity),
  }));

  refunds.forEach((r) => {
    (r.sale_refund_items || []).forEach((ri) => {
      receiptItems.push({
        name: `[ESTORNO] ${ri.products?.name || "Produto"}`,
        qty: ri.quantity,
        unit: -Number(ri.unit_price),
        total: -Number(ri.subtotal),
      });
    });
  });

  const reasonsText = refunds
    .map((r) => r.refund_reason)
    .filter(Boolean)
    .join(" | ");

  return {
    number: s.number ?? 0,
    created_at: s.created_at,
    items: receiptItems,
    subtotal,
    discount: Number(s.discount) || 0,
    total: refunded > 0 ? netTotal : total,
    payment: s.payment_method,
    paid,
    change,
    customer_name: s.customer_name ?? undefined,
    customer_address:
      (reasonsText ? `Estorno (${brl(refunded)}): ${reasonsText}` : s.customer_address) ??
      undefined,
    customer_phone: s.customer_phone ?? undefined,
  };
}

export function buildRefundVoucherReceipt(s: SaleWithSummary, r: SaleRefund): ReceiptData {
  const refundItems = (r.sale_refund_items || []).map((ri) => ({
    name: `[DEVOLVIDO] ${ri.products?.name || "Produto"}`,
    qty: ri.quantity,
    unit: Number(ri.unit_price),
    total: Number(ri.subtotal),
  }));

  return {
    number: s.number ?? 0,
    created_at: r.created_at,
    items: refundItems,
    subtotal: Number(r.refunded_amount),
    discount: 0,
    total: Number(r.refunded_amount),
    payment: s.payment_method,
    paid: Number(r.refunded_amount),
    change: 0,
    customer_name: s.customer_name || "Comprovante de Estorno",
    customer_address: `Motivo: ${r.refund_reason}`,
    customer_phone: s.customer_phone ?? undefined,
  };
}

export async function cancelSaleRecord(saleId: string, reason: string) {
  const { supabase } = await import("@/integrations/supabase/client");
  const { error } = await supabase.rpc("cancel_sale", {
    _sale_id: saleId,
    _reason: reason.trim(),
  });
  if (error) throw error;
}
