import { supabase } from "@/integrations/supabase/client";
import { assertFeatureAccess } from "@/lib/feature-guard";
import type { PaymentSplitItem } from "@/repositories/payments.repository";

export interface CheckoutSaleV2Input {
  items: { id: string; variant_id?: string | null; qty: number; price: number }[];
  payments: PaymentSplitItem[];
  discount?: number;
  surcharge?: number;
  delivery_fee?: number;
  service_fee?: number;
  split_people?: number;
  allow_partial?: boolean;
  /**
   * Identificador permanente da operação (38.6): o mesmo UUID na tentativa
   * online, na fila offline e em retries. `idempotency_key` é o mesmo valor.
   */
  client_operation_id: string;
  customer_id?: string | null;
  customer_name?: string;
  customer_address?: string;
  customer_phone?: string;
  /** Sessão de caixa do operador, validada no servidor (38.5). */
  cash_session_id?: string | null;
  terminal_id?: string | null;
  /** Sincronização offline: terminal provisionado + autorização assinada. */
  offline_terminal_id?: string;
  offline_created_at?: string;
  offline_auth_jti?: string | null;
  receivable_due_days?: number;
}

export interface CheckoutSaleV2Result {
  sale_id: string;
  number: number;
  receipt_number: number | null;
  /** true quando o servidor devolveu a venda já registrada desta operação. */
  idempotent_replay: boolean;
  total: number;
  amount_applied: number;
  change_amount: number;
  remaining_amount: number;
}

export async function checkoutSaleV2(input: CheckoutSaleV2Input): Promise<CheckoutSaleV2Result> {
  await assertFeatureAccess("pdv", { allowOfflineQueue: true });
  const safePayments = Array.isArray(input.payments) ? input.payments : [];
  const safeItems = Array.isArray(input.items) ? input.items : [];
  const operationId = input.client_operation_id?.trim();
  if (!operationId) {
    throw new Error("Identificador permanente da operação (client_operation_id) é obrigatório.");
  }

  const { data, error } = await supabase.rpc("checkout_sale_v2", {
    _items: safeItems.map((i) => ({
      id: i.id,
      variant_id: i.variant_id || undefined,
      qty: Number(i.qty || 1),
      price: Number(i.price || 0),
    })),
    _payments: safePayments.map((p) => ({
      method: p.method,
      amount: Number(p.amount || 0),
      installments: Math.max(1, Math.trunc(Number(p.installments || 1))),
      // Estado honesto: registro manual do operador ou cobrança gerada.
      // Confirmação de provedor nunca é declarada pelo cliente.
      status: p.status === "charge_generated" ? "charge_generated" : "manual_registered",
      reference_code: p.reference_code || undefined,
      brand: p.brand || undefined,
    })),
    _discount: Number(input.discount || 0),
    _surcharge: Number(input.surcharge || 0),
    _delivery_fee: Number(input.delivery_fee || 0),
    _service_fee: Number(input.service_fee || 0),
    _split_people: Number(input.split_people || 1),
    _allow_partial: Boolean(input.allow_partial),
    _idempotency_key: operationId,
    _customer_name: input.customer_name || undefined,
    _customer_address: input.customer_address || undefined,
    _customer_phone: input.customer_phone || undefined,
    _client_operation_id: operationId,
    _offline_terminal_id: input.offline_terminal_id || undefined,
    _offline_created_at: input.offline_created_at || undefined,
    _cash_session_id: input.cash_session_id || undefined,
    _terminal_id: input.terminal_id || undefined,
    _customer_id: input.customer_id || undefined,
    _offline_auth_jti: input.offline_auth_jti || undefined,
    _receivable_due_days: input.receivable_due_days ?? 30,
  });

  if (error) throw error;

  const row = Array.isArray(data) ? data[0] : data;
  return {
    sale_id: row?.sale_id || "",
    number: Number(row?.number || 1),
    receipt_number: row?.receipt_number != null ? Number(row.receipt_number) : null,
    idempotent_replay: Boolean(row?.idempotent_replay),
    total: Number(row?.total || 0),
    amount_applied: Number(row?.amount_applied || 0),
    change_amount: Number(row?.change_amount || 0),
    remaining_amount: Number(row?.remaining_amount || 0),
  };
}

export const ADVANCED_PAYMENT_LABELS: Record<string, string> = {
  dinheiro: "Dinheiro",
  pix: "Pix estático (confirmação manual)",
  credito: "Cartão de Crédito",
  debito: "Cartão de Débito",
  vale_alimentacao: "Vale Alimentação",
  vale_refeicao: "Vale Refeição",
  fiado: "Fiado / Crediário",
  transferencia: "Transferência / TED",
  multiplo: "Pagamento Múltiplo",
};
