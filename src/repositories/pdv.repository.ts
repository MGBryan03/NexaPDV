import { supabase } from "@/integrations/supabase/client";
import type { FinalizeSaleItemInput, FinalizeSaleResult, PaymentMethod } from "@/types/database";

export async function finalizeSaleRpc(params: {
  items: FinalizeSaleItemInput[];
  payment: PaymentMethod;
  amountPaid: number;
  discount: number;
  idempotencyKey: string;
  customerName: string;
  customerAddress: string;
  customerPhone: string;
}): Promise<FinalizeSaleResult> {
  const { data, error } = await supabase.rpc("checkout_sale_v2", {
    _items: params.items.map((i) => ({
      id: i.product_id,
      qty: Number(i.quantity || 1),
      ...(typeof i.price === "number" ? { price: i.price } : {}),
    })),
    _payments: [
      {
        method: params.payment,
        amount: Number(params.amountPaid || 0),
      },
    ],
    _discount: Number(params.discount || 0),
    _idempotency_key: params.idempotencyKey,
    _client_operation_id: params.idempotencyKey,
    _customer_name: params.customerName || undefined,
    _customer_address: params.customerAddress || undefined,
    _customer_phone: params.customerPhone || undefined,
  });

  if (error) throw error;

  const row = Array.isArray(data) ? data[0] : data;
  if (!row?.sale_id) throw new Error("Falha ao receber confirmação da venda.");

  return {
    id: row.sale_id,
    number: Number(row.number || 1),
    created_at: new Date().toISOString(),
  };
}
