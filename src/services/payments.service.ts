import { supabase } from "@/integrations/supabase/client";
import type { PaymentSplitItem } from "@/repositories/payments.repository";

export interface CheckoutSaleV2Input {
  items: { id: string; qty: number; price: number }[];
  payments: PaymentSplitItem[];
  discount?: number;
  surcharge?: number;
  delivery_fee?: number;
  service_fee?: number;
  split_people?: number;
  allow_partial?: boolean;
  idempotency_key: string;
  customer_name?: string;
  customer_address?: string;
  customer_phone?: string;
}

export async function checkoutSaleV2(input: CheckoutSaleV2Input) {
  const safePayments = Array.isArray(input.payments) ? input.payments : [];
  const safeItems = Array.isArray(input.items) ? input.items : [];

  const { data, error } = await supabase.rpc("checkout_sale_v2", {
    _items: safeItems.map((i) => ({
      id: i.id,
      qty: Number(i.qty || 1),
      price: Number(i.price || 0),
    })),
    _payments: safePayments.map((p) => ({
      method: p.method,
      amount: Number(p.amount || 0),
    })),
    _discount: Number(input.discount || 0),
    _surcharge: Number(input.surcharge || 0),
    _delivery_fee: Number(input.delivery_fee || 0),
    _service_fee: Number(input.service_fee || 0),
    _split_people: Number(input.split_people || 1),
    _allow_partial: Boolean(input.allow_partial),
    _idempotency_key: input.idempotency_key,
    _customer_name: input.customer_name || null,
    _customer_address: input.customer_address || null,
    _customer_phone: input.customer_phone || null,
  });

  if (error) throw error;

  const row = Array.isArray(data) ? data[0] : data;
  return {
    sale_id: row?.sale_id || row?.id || "",
    number: Number(row?.number || row?.sale_number || 1),
  };
}

export const ADVANCED_PAYMENT_LABELS: Record<string, string> = {
  dinheiro: "Dinheiro",
  pix: "PIX",
  credito: "Cartão de Crédito",
  debito: "Cartão de Débito",
  vale_alimentacao: "Vale Alimentação",
  vale_refeicao: "Vale Refeição",
  fiado: "Fiado / Crediário",
  transferencia: "Transferência / TED",
  multiplo: "Pagamento Múltiplo",
};
