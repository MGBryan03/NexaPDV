import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { checkUserStatus } from "@/lib/data";
import type { RefundItemInput, Sale } from "@/types/database";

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
      total_amount,
      payment_method,
      amount_paid,
      discount,
      customer_name,
      customer_address,
      customer_phone,
      sale_items (
        id,
        sale_id,
        product_id,
        quantity,
        refunded_qty,
        price,
        products (
          name
        )
      ),
      sale_refunds (
        id,
        refund_type,
        refunded_amount,
        refund_reason,
        created_at,
        sale_refund_items (
          sale_item_id,
          product_id,
          quantity,
          unit_price,
          subtotal,
          returned_to_stock,
          products (
            name
          )
        )
      )
    `,
    )
    .eq("company_id", companyId)
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data || []) as unknown as Sale[];
}

export async function executeSaleRefundRpc(params: {
  saleId: string;
  reason: string;
  managerPin: string;
  items: RefundItemInput[] | null;
  returnToStock: boolean;
  idempotencyKey: string;
}) {
  const { data, error } = await supabase.rpc("process_sale_refund", {
    _sale_id: params.saleId,
    _reason: params.reason,
    _manager_pin: params.managerPin,
    _items: params.items ?? undefined,
    _return_to_stock: params.returnToStock,
    _idempotency_key: params.idempotencyKey,
  });

  if (error) throw error;
  return data;
}
