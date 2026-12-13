import { fetchCompanySales, executeSaleReversalRpc } from "@/repositories/sales.repository";
import { processRefundSchema, saleReversalSchema } from "@/schemas/pdv.schema";
import { brl, roundMoney } from "@/utils/format";
import type {
  RefundItemInput,
  Sale,
  SaleRefund,
  SaleReversalResult,
  SaleWithSummary,
} from "@/types/database";
import type { ItemCondition, ReversalKind } from "@/lib/reversal-rules";
import type { ReceiptData } from "@/components/Receipt";

export async function listSalesWithSummary(): Promise<SaleWithSummary[]> {
  const rawSales = await fetchCompanySales();
  return rawSales.map(formatSaleSummary);
}

export function formatSaleSummary(sale: Sale): SaleWithSummary {
  const itemsDescription =
    sale.sale_items && sale.sale_items.length > 0
      ? sale.sale_items
          .map(
            (si) =>
              `${si.quantity}x ${si.products?.name || si.product_name || "Produto"}${
                si.variant_name_snapshot ? ` (${si.variant_name_snapshot})` : ""
              }`,
          )
          .join(", ")
      : "Nenhum item";

  const refunds = sale.sale_refunds || [];
  const totalRefunded = roundMoney(
    refunds.reduce((acc, r) => acc + (Number(r.refunded_amount) || 0), 0),
  );
  const totalReversedGross = roundMoney(
    refunds.reduce((acc, r) => acc + (Number(r.gross_amount ?? r.refunded_amount) || 0), 0),
  );
  // Fonte oficial do total é sales.total (38.5); total_amount é espelho.
  const totalAmount = roundMoney(Number(sale.total ?? sale.total_amount) || 0);
  const netTotal = roundMoney(Math.max(totalAmount - totalReversedGross, 0));

  return {
    ...sale,
    total: totalAmount,
    total_amount: totalAmount,
    total_refunded: totalRefunded,
    total_reversed_gross: totalReversedGross,
    net_total: netTotal,
    items_summary: itemsDescription,
    sale_refunds: refunds,
  };
}

export interface SaleReversalInput {
  saleId: string;
  kind: ReversalKind;
  reason: string;
  managerPin?: string;
  items: Array<{
    sale_item_id: string;
    quantity: number;
    condition: ItemCondition;
  }> | null;
  refundMethod?: string | null;
  refundAmount?: number | null;
  idempotencyKey: string;
}

/** Fluxo único de reversão (38.15) — ver reverse_sale_tx no banco. */
export async function requestSaleReversal(input: SaleReversalInput): Promise<SaleReversalResult> {
  const validated = saleReversalSchema.parse(input);
  return executeSaleReversalRpc({
    saleId: validated.saleId,
    kind: validated.kind,
    reason: validated.reason,
    managerPin: validated.managerPin || undefined,
    items: validated.items,
    refundMethod: validated.refundMethod ?? null,
    refundAmount: validated.refundAmount ?? null,
    idempotencyKey: validated.idempotencyKey,
  });
}

/**
 * Compatibilidade: o estorno antigo é uma devolução no fluxo único, com o
 * booleano de retorno virando condição por item (não-revendável = avariado).
 */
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
  const condition: ItemCondition = validated.returnToStock ? "revendavel" : "danificado";
  return requestSaleReversal({
    saleId: validated.saleId,
    kind: "devolucao",
    reason: validated.reason,
    managerPin: validated.managerPin,
    items:
      validated.mode === "parcial"
        ? (validated.items || []).map((item) => ({ ...item, condition }))
        : null,
    refundMethod: null,
    idempotencyKey: input.idempotencyKey || crypto.randomUUID(),
  });
}

/** Cancelamento comercial pelo fluxo único (autorização pelo modo do cargo). */
export async function cancelSaleRecord(
  saleId: string,
  reason: string,
  managerPin?: string,
  refundMethod?: string | null,
) {
  return requestSaleReversal({
    saleId,
    kind: "cancelamento",
    reason,
    managerPin,
    items: null,
    refundMethod: refundMethod ?? null,
    idempotencyKey: crypto.randomUUID(),
  });
}

export function buildSaleReprintReceipt(s: SaleWithSummary): ReceiptData {
  const items = s.sale_items || [];
  const refunds = s.sale_refunds || [];
  const subtotal = roundMoney(
    items.reduce((acc, item) => acc + Number(item.unit_price ?? item.price) * item.quantity, 0),
  );
  const total = Number(s.total ?? s.total_amount) || 0;
  const refunded = Number(s.total_refunded) || 0;
  const netTotal = roundMoney(Math.max(total - Number(s.total_reversed_gross || 0), 0));
  const paid = Number(s.amount_paid) || 0;
  const change = roundMoney(Number(s.change_amount) || Math.max(paid - total, 0));

  const receiptItems = items.map((i) => ({
    name: i.products?.name || i.product_name || "Produto",
    qty: i.quantity,
    unit: Number(i.unit_price ?? i.price),
    total: roundMoney(Number(i.unit_price ?? i.price) * i.quantity),
  }));

  refunds.forEach((r) => {
    (r.sale_refund_items || []).forEach((ri) => {
      receiptItems.push({
        name: `[ESTORNO] ${ri.products?.name || "Produto"}`,
        qty: ri.quantity,
        unit: -Number(ri.effective_unit_price ?? ri.unit_price),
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
    unit: Number(ri.effective_unit_price ?? ri.unit_price),
    total: Number(ri.subtotal),
  }));

  return {
    number: s.number ?? 0,
    created_at: r.created_at,
    items: refundItems,
    subtotal: Number(r.gross_amount ?? r.refunded_amount),
    discount: 0,
    total: Number(r.refunded_amount),
    payment: r.refund_method || s.payment_method,
    paid: Number(r.refunded_amount),
    change: 0,
    customer_name: s.customer_name || "Comprovante de Estorno",
    customer_address: `Motivo: ${r.refund_reason}`,
    customer_phone: s.customer_phone ?? undefined,
  };
}
