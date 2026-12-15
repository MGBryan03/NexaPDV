import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { assertFeatureAccess } from "@/lib/feature-guard";
import type {
  OmnichannelDeliveryStatus,
  OmnichannelOrderStatus,
  OmnichannelPaymentStatus,
  OmnichannelStockStatus,
  OmnichannelTransitionTarget,
} from "@/lib/omnichannel-rules";

/**
 * Pedidos omnichannel (e-commerce White Label) no ERP (38.11).
 * Leitura tenant pela RLS; toda operação passa pelas RPCs da máquina de
 * estados (permissão validada no banco), nunca por update direto.
 */

export interface OmnichannelOrderItemRecord {
  id: string;
  product_id: string;
  sku: string | null;
  product_name: string;
  unit: string;
  quantity: number;
  cancelled_quantity: number;
  unit_price: number;
  discount_amount: number;
  total_price: number;
  cost_price: number | null;
}

export interface OmnichannelOrderRecord {
  id: string;
  order_number: number;
  company_id: string;
  integration_provider: string;
  channel: string;
  external_order_id: string;
  customer_name: string;
  customer_phone: string | null;
  customer_email: string | null;
  subtotal: number;
  discount_amount: number;
  shipping_amount: number;
  total_amount: number;
  paid_amount: number;
  refund_pending_amount: number;
  payment_method: string;
  payment_status: OmnichannelPaymentStatus;
  payment_confirmation_source: string | null;
  order_status: OmnichannelOrderStatus;
  delivery_status: OmnichannelDeliveryStatus;
  stock_status: OmnichannelStockStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
  items: OmnichannelOrderItemRecord[];
}

export async function listOmnichannelOrders(): Promise<OmnichannelOrderRecord[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { data, error } = await supabase
    .from("omnichannel_orders")
    .select("*, items:omnichannel_order_items(*)")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) throw error;
  return ((data || []) as unknown as OmnichannelOrderRecord[]).map((order) => ({
    ...order,
    subtotal: Number(order.subtotal || 0),
    discount_amount: Number(order.discount_amount || 0),
    shipping_amount: Number(order.shipping_amount || 0),
    total_amount: Number(order.total_amount || 0),
    paid_amount: Number(order.paid_amount || 0),
    refund_pending_amount: Number(order.refund_pending_amount || 0),
    items: (order.items || []).map((item) => ({
      ...item,
      quantity: Number(item.quantity || 0),
      cancelled_quantity: Number(item.cancelled_quantity || 0),
      unit_price: Number(item.unit_price || 0),
      discount_amount: Number(item.discount_amount || 0),
      total_price: Number(item.total_price || 0),
      cost_price: item.cost_price === null ? null : Number(item.cost_price),
    })),
  }));
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Transição da máquina de estados com chave de idempotência própria da
 * tentativa: retry (duplo clique/rede) não cancela nem avança 2x.
 */
export async function transitionOmnichannelOrder(params: {
  orderId: string;
  target: OmnichannelTransitionTarget;
  reason?: string;
  cancelItems?: Array<{ product_id: string; quantity: number }>;
}): Promise<Record<string, unknown>> {
  // Cancelar/estornar pedido anterior é reconciliação (preservado mesmo
  // com licença suspensa); avançar o pedido é operação comercial nova.
  if (params.target !== "cancelled" && params.target !== "refunded") {
    await assertFeatureAccess("nexacommerce");
  }
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const idempotencyKey = `erp:${crypto.randomUUID()}`;
  const requestHash = await sha256Hex(
    JSON.stringify({
      order_id: params.orderId,
      target: params.target,
      cancel_items: params.cancelItems ?? null,
    }),
  );

  const { data, error } = await supabase.rpc("transition_omnichannel_order_tx", {
    p_company_id: companyId,
    p_order_id: params.orderId,
    p_new_status: params.target,
    p_reason: params.reason?.trim() || undefined,
    p_cancel_items: params.cancelItems ?? undefined,
    p_actor: "erp",
    p_idempotency_key: idempotencyKey,
    p_request_hash: requestHash,
  });

  if (error) throw new Error(error.message);
  return (data || {}) as Record<string, unknown>;
}

/**
 * Confirmação manual do recebimento pelo operador (ex.: Pix conferido na
 * conta, pagamento na entrega): registrada como manual_registered com o
 * ator, nunca como confirmação de provedor.
 */
export async function confirmOmnichannelPaymentManual(params: {
  orderId: string;
  amount: number;
  method: string;
}): Promise<Record<string, unknown>> {
  await assertFeatureAccess("nexacommerce");
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const idempotencyKey = `erp:${crypto.randomUUID()}`;
  const requestHash = await sha256Hex(
    JSON.stringify({ order_id: params.orderId, manual_amount: params.amount }),
  );

  const { data, error } = await supabase.rpc("confirm_omnichannel_payment_tx", {
    p_company_id: companyId,
    p_order_id: params.orderId,
    p_evidence: {
      source: "manual",
      provider: "manual",
      reference: `manual:${params.orderId}`,
      amount: params.amount,
      method: params.method,
    },
    p_actor: "erp",
    p_idempotency_key: idempotencyKey,
    p_request_hash: requestHash,
  });

  if (error) throw new Error(error.message);
  return (data || {}) as Record<string, unknown>;
}
