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
  const { data, error } = await supabase.rpc("finalize_sale", {
    _items: params.items,
    _payment: params.payment,
    _amount_paid: params.amountPaid,
    _discount: params.discount,
    _idempotency_key: params.idempotencyKey,
    _customer_name: params.customerName,
    _customer_address: params.customerAddress,
    _customer_phone: params.customerPhone,
  });

  if (error) throw error;

  const result = data as FinalizeSaleResult | null;
  if (!result) throw new Error("Falha ao receber confirmação da venda.");
  return result;
}