import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { checkUserStatus } from "@/lib/data";
import type { RefundItemInput, Sale, SaleReversalResult } from "@/types/database";
import type { ReversalKind } from "@/lib/reversal-rules";

export async function fetchCompanySales(): Promise<Sale[]> {
  const status = await checkUserStatus();
  if (status !== "ativo") return [];

  const companyId = await getCurrentCompanyId();
  if (!companyId) return [];

  const { data, error } = await supabase
    .from("sales")
    .select(
      `
      id,
      number,
      status,
      created_at,
      subtotal,
      total,
      total_amount,
      remaining_amount,
      payment_method,
      amount_paid,
      change_amount,
      discount,
      customer_id,
      customer_name,
      customer_address,
      customer_phone,
      sale_items (
        id,
        sale_id,
        product_id,
        product_name,
        variant_id,
        variant_name_snapshot,
        quantity,
        refunded_qty,
        unit_price,
        price,
        products (
          name
        )
      ),
      sale_payments (
        id,
        payment_method,
        method,
        amount,
        status,
        verified_by_provider
      ),
      sale_refunds (
        id,
        refund_type,
        reversal_kind,
        gross_amount,
        receivable_reduction_amount,
        refund_method,
        refund_status,
        fiscal_status,
        refunded_amount,
        refund_reason,
        created_at,
        sale_refund_items (
          sale_item_id,
          product_id,
          variant_id,
          quantity,
          unit_price,
          effective_unit_price,
          subtotal,
          returned_to_stock,
          condition,
          products (
            name
          )
        ),
        sale_refund_allocations (
          id,
          method,
          amount,
          status,
          cash_movement_id,
          financial_entry_id,
          card_receivable_reduction_amount
        )
      )
    `,
    )
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data || []).map((row) => ({
    ...row,
    status: row.status as Sale["status"],
    payment_method: row.payment_method as Sale["payment_method"],
    sale_refunds: (row.sale_refunds || []) as Sale["sale_refunds"],
  }));
}

/**
 * Fluxo único de reversão (38.15): cancelamento, devolução e estorno
 * financeiro passam por reverse_sale_tx, que autoriza pelo modo do cargo,
 * calcula o valor proporcional ao pago e aplica os efeitos do método.
 */
export async function executeSaleReversalRpc(params: {
  saleId: string;
  kind: ReversalKind;
  reason: string;
  managerPin?: string;
  items: RefundItemInput[] | null;
  refundMethod?: string | null;
  refundAmount?: number | null;
  idempotencyKey: string;
}): Promise<SaleReversalResult> {
  const { data, error } = await supabase.rpc("reverse_sale_tx", {
    _sale_id: params.saleId,
    _kind: params.kind,
    _reason: params.reason,
    _manager_pin: params.managerPin || undefined,
    _items: params.items ?? undefined,
    _refund_method: params.refundMethod ?? undefined,
    _refund_amount: params.refundAmount ?? undefined,
    _idempotency_key: params.idempotencyKey,
  });

  if (error) throw error;
  // PIN inválido retorna ok=false (contador do rate-limit precisa commitar).
  const result = data as unknown as SaleReversalResult & {
    ok?: boolean;
    error?: string;
  };
  if (result?.ok === false) {
    throw new Error(result.error || "PIN do gerente inválido. Autorização negada.");
  }
  return result;
}
