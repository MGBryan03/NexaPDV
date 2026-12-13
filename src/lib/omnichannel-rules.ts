/**
 * Regras puras de pedidos externos / White Label (38.9/38.10/38.11),
 * espelhando as RPCs da migration phase38_5. A validação definitiva é
 * sempre a do banco (lock + máquina de estados + idempotência
 * transacional); aqui ela serve para a UI falhar cedo, com a mesma
 * semântica, e para os testes unitários.
 *
 * Decisões registradas:
 * - ERP é a fonte oficial de estoque e preço: o preço do item é a regra do
 *   canal no ERP (channel_price -> online_price -> price); `unit_price`
 *   declarado pelo chamador é só conferência e divergência é rejeitada.
 * - Pagamento online sem evidência nunca nasce confirmado: `paid` exige
 *   evidência do provedor (provider + reference + amount) ou confirmação
 *   manual auditada do operador.
 * - `segment_orders` é comanda operacional fora do motor comercial: status
 *   único com máquina mínima, sem estoque/pagamento do núcleo.
 */

export type OmnichannelOrderStatus =
  | "received"
  | "awaiting_payment"
  | "confirmed"
  | "preparing"
  | "ready"
  | "out_for_delivery"
  | "completed"
  | "cancelled"
  | "refunded";

export type OmnichannelPaymentStatus =
  "pending" | "authorized" | "paid" | "partially_refunded" | "refunded" | "failed";

export type OmnichannelStockStatus =
  "none" | "reserved" | "committed" | "deducted" | "partially_returned" | "returned" | "released";

export type OmnichannelDeliveryStatus =
  "pending" | "packing" | "ready" | "dispatched" | "delivered" | "returned" | "cancelled";

export interface OmnichannelDimensions {
  order_status: OmnichannelOrderStatus;
  payment_status: OmnichannelPaymentStatus;
  stock_status: OmnichannelStockStatus;
  delivery_status: OmnichannelDeliveryStatus;
}

export type OmnichannelTransitionTarget =
  "confirmed" | "preparing" | "ready" | "out_for_delivery" | "completed" | "cancelled" | "refunded";

export const OMNICHANNEL_ORDER_STATUS_LABELS: Record<OmnichannelOrderStatus, string> = {
  received: "Recebido",
  awaiting_payment: "Aguardando pagamento",
  confirmed: "Confirmado",
  preparing: "Em separação",
  ready: "Pronto",
  out_for_delivery: "Em transporte",
  completed: "Concluído",
  cancelled: "Cancelado",
  refunded: "Estornado",
};

export const OMNICHANNEL_PAYMENT_STATUS_LABELS: Record<OmnichannelPaymentStatus, string> = {
  pending: "Pendente",
  authorized: "Autorizado",
  paid: "Pago",
  partially_refunded: "Estorno parcial",
  refunded: "Estornado",
  failed: "Falhou",
};

export const OMNICHANNEL_STOCK_STATUS_LABELS: Record<OmnichannelStockStatus, string> = {
  none: "Sem movimentação",
  reserved: "Reservado",
  committed: "Comprometido",
  deducted: "Baixado",
  partially_returned: "Devolvido parcial",
  returned: "Devolvido",
  released: "Reserva liberada",
};

export const OMNICHANNEL_DELIVERY_STATUS_LABELS: Record<OmnichannelDeliveryStatus, string> = {
  pending: "Pendente",
  packing: "Em separação",
  ready: "Pronto",
  dispatched: "Em transporte",
  delivered: "Entregue",
  returned: "Devolvido",
  cancelled: "Cancelada",
};

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Transições permitidas da dimensão pedido, com as compensações das outras
 * dimensões conferidas (mesma tabela da RPC): confirmar não declara pago,
 * despachar/concluir exigem pago + baixado, cancelar após despacho é
 * proibido (vira devolução).
 */
export function evaluateOmnichannelTransition(
  current: OmnichannelDimensions,
  target: OmnichannelTransitionTarget,
  options: { paidAmount?: number; partialCancel?: boolean } = {},
): { allowed: boolean; reason?: string } {
  const paid = current.payment_status === "paid" || current.payment_status === "partially_refunded";
  const deducted =
    current.stock_status === "deducted" || current.stock_status === "partially_returned";

  if (options.partialCancel) {
    if (target !== "cancelled" && target !== "refunded") {
      return { allowed: false, reason: "cancel_items só é aceito em cancelamento." };
    }
    if (
      !["received", "awaiting_payment", "confirmed", "preparing", "ready"].includes(
        current.order_status,
      )
    ) {
      return {
        allowed: false,
        reason: `Pedido ${current.order_status} não aceita cancelamento parcial (após despacho é devolução).`,
      };
    }
    return { allowed: true };
  }

  switch (target) {
    case "confirmed":
      return ["received", "awaiting_payment"].includes(current.order_status)
        ? { allowed: true }
        : { allowed: false, reason: `Pedido ${current.order_status} não pode ser confirmado.` };
    case "preparing":
      return current.order_status === "confirmed"
        ? { allowed: true }
        : {
            allowed: false,
            reason: `Separação exige pedido confirmado (atual: ${current.order_status}).`,
          };
    case "ready":
      return current.order_status === "preparing"
        ? { allowed: true }
        : {
            allowed: false,
            reason: `Pronto exige pedido em separação (atual: ${current.order_status}).`,
          };
    case "out_for_delivery":
      if (current.order_status !== "ready") {
        return {
          allowed: false,
          reason: `Despacho exige pedido pronto (atual: ${current.order_status}).`,
        };
      }
      if (!paid || !deducted) {
        return {
          allowed: false,
          reason: `Despacho exige pagamento confirmado e estoque baixado (pagamento: ${current.payment_status}, estoque: ${current.stock_status}).`,
        };
      }
      return { allowed: true };
    case "completed":
      if (current.order_status !== "out_for_delivery") {
        return {
          allowed: false,
          reason: `Conclusão exige pedido em transporte (atual: ${current.order_status}).`,
        };
      }
      if (!paid || !deducted) {
        return {
          allowed: false,
          reason: `Conclusão exige pagamento confirmado e estoque baixado (pagamento: ${current.payment_status}, estoque: ${current.stock_status}).`,
        };
      }
      return { allowed: true };
    case "cancelled":
    case "refunded":
      if (
        !["received", "awaiting_payment", "confirmed", "preparing", "ready"].includes(
          current.order_status,
        )
      ) {
        return {
          allowed: false,
          reason: `Pedido ${current.order_status} não pode ser cancelado (após despacho é devolução).`,
        };
      }
      if (target === "refunded" && Number(options.paidAmount || 0) <= 0) {
        return {
          allowed: false,
          reason: "Pedido sem pagamento confirmado não é estornado; use cancelled.",
        };
      }
      return { allowed: true };
    default:
      return { allowed: false, reason: `Status de destino inválido: ${String(target)}.` };
  }
}

/** Próximas transições que a UI pode oferecer para o estado atual. */
export function allowedOmnichannelTransitions(
  current: OmnichannelDimensions,
  paidAmount = 0,
): OmnichannelTransitionTarget[] {
  const targets: OmnichannelTransitionTarget[] = [
    "confirmed",
    "preparing",
    "ready",
    "out_for_delivery",
    "completed",
    "cancelled",
  ];
  return targets.filter(
    (target) =>
      target !== current.order_status &&
      evaluateOmnichannelTransition(current, target, { paidAmount }).allowed,
  );
}

/**
 * Preço do canal definido no ERP (38.9): mapping do canal, senão
 * online_price, senão preço presencial. O preço declarado pelo chamador é
 * conferência: divergência acima de meio centavo é rejeitada.
 */
export function channelPrice(input: {
  channelPrice?: number | null;
  onlinePrice?: number | null;
  posPrice?: number | null;
}): number {
  return Number(input.channelPrice ?? input.onlinePrice ?? input.posPrice ?? 0);
}

export function evaluateDeclaredPrice(
  declaredPrice: number | null | undefined,
  erpChannelPrice: number,
): { allowed: boolean; reason?: string } {
  if (declaredPrice === null || declaredPrice === undefined) return { allowed: true };
  if (Math.abs(Number(declaredPrice) - erpChannelPrice) > 0.005) {
    return {
      allowed: false,
      reason: `Preço declarado ${Number(declaredPrice).toFixed(2)} diverge do preço do canal no ERP ${erpChannelPrice.toFixed(2)}.`,
    };
  }
  return { allowed: true };
}

export interface PaymentEvidence {
  provider?: string;
  reference?: string;
  amount?: number;
  method?: string;
  source?: string;
}

/**
 * Pagamento honesto: `paid` declaratório sem evidência é rejeitado; com
 * evidência, o valor confere com o total calculado pelo ERP.
 */
export function evaluatePaymentEvidence(input: {
  declaredPaymentStatus?: string | null;
  evidence?: PaymentEvidence | null;
  orderTotal: number;
  manualByOperator?: boolean;
}): { allowed: boolean; paid: boolean; reason?: string } {
  const evidence = input.evidence;
  const hasEvidence =
    evidence !== null &&
    evidence !== undefined &&
    typeof evidence === "object" &&
    Object.keys(evidence).length > 0;

  if (!hasEvidence) {
    if (input.declaredPaymentStatus === "paid") {
      return {
        allowed: false,
        paid: false,
        reason:
          "payment_status=paid exige payment_evidence (provedor, referência e valor). Sem evidência o pedido nasce pendente.",
      };
    }
    return { allowed: true, paid: false };
  }

  if (evidence.source === "manual") {
    if (!input.manualByOperator) {
      return {
        allowed: false,
        paid: false,
        reason:
          "Confirmação manual só pode ser feita pelo operador do ERP; a integração deve enviar a evidência do provedor.",
      };
    }
  } else if (
    !evidence.provider?.trim() ||
    !evidence.reference?.trim() ||
    evidence.amount === undefined
  ) {
    return {
      allowed: false,
      paid: false,
      reason: "Evidência de pagamento exige provider, reference e amount.",
    };
  }

  const amount = Number(evidence.amount ?? input.orderTotal);
  if (Math.abs(amount - input.orderTotal) > 0.01) {
    return {
      allowed: false,
      paid: false,
      reason: `Valor da evidência ${amount.toFixed(2)} diverge do total do pedido ${input.orderTotal.toFixed(2)} calculado pelo ERP.`,
    };
  }
  return { allowed: true, paid: true };
}

/**
 * JSON canônico para o hash de idempotência (38.10): chaves ordenadas
 * recursivamente, para o mesmo payload com ordem/espaçamento diferente não
 * gerar falso conflito. Espelhado na edge function (Deno não importa src/).
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value) ?? "null";
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}

export type IdempotencyDecision = "process" | "replay" | "conflict";

/**
 * Decisão de idempotência (38.10): mesma chave + mesmo hash = replay do
 * resultado anterior (cenário "pedido registrado, e-commerce sem
 * resposta"); mesma chave + hash diferente = conflito; chave expirada ou
 * ausente = processa (o external_order_id continua protegendo o pedido).
 */
export function evaluateIdempotency(input: {
  existingHash?: string | null;
  requestHash: string;
  expiresAt?: string | null;
  now?: Date;
}): IdempotencyDecision {
  if (!input.existingHash) return "process";
  if (input.expiresAt) {
    const now = input.now ?? new Date();
    if (new Date(input.expiresAt).getTime() <= now.getTime()) return "process";
  }
  return input.existingHash === input.requestHash ? "replay" : "conflict";
}

export interface PartialCancelItem {
  quantity: number;
  cancelledQuantity: number;
  totalPrice: number;
}

/**
 * Cancelamento parcial (38.11): recalcula subtotal/total pelo restante e o
 * estorno devido (total anterior - total novo; cancelando tudo, o frete
 * também volta). Item inválido é erro, nunca ignorado.
 */
export function evaluatePartialCancel(input: {
  items: PartialCancelItem[];
  cancelQuantities: number[];
  discountAmount: number;
  shippingAmount: number;
  oldTotal: number;
}): {
  allowed: boolean;
  reason?: string;
  newSubtotal: number;
  newTotal: number;
  refundAmount: number;
  allCancelled: boolean;
} {
  const invalid = (reason: string) => ({
    allowed: false,
    reason,
    newSubtotal: 0,
    newTotal: 0,
    refundAmount: 0,
    allCancelled: false,
  });

  if (input.items.length !== input.cancelQuantities.length) {
    return invalid("Itens de cancelamento não correspondem aos itens do pedido.");
  }

  let newSubtotal = 0;
  let allCancelled = true;
  for (let i = 0; i < input.items.length; i++) {
    const item = input.items[i];
    const cancelQty = Number(input.cancelQuantities[i] || 0);
    const remaining = item.quantity - item.cancelledQuantity;
    if (cancelQty < 0 || cancelQty > remaining) {
      return invalid(`Quantidade a cancelar ${cancelQty} supera o restante ${remaining} do item.`);
    }
    const remainingAfter = remaining - cancelQty;
    if (remainingAfter > 0) allCancelled = false;
    newSubtotal += item.quantity > 0 ? (item.totalPrice * remainingAfter) / item.quantity : 0;
  }

  newSubtotal = round2(newSubtotal);
  const newTotal = allCancelled
    ? 0
    : round2(Math.max(0, newSubtotal - input.discountAmount + input.shippingAmount));
  return {
    allowed: true,
    newSubtotal,
    newTotal,
    refundAmount: round2(Math.max(input.oldTotal - newTotal, 0)),
    allCancelled,
  };
}

/** segment_orders: comanda operacional fora do motor comercial (38.11). */
export type SegmentOrderStatus =
  "pending" | "preparing" | "ready" | "out_for_delivery" | "completed" | "cancelled";

const SEGMENT_TRANSITIONS: Record<SegmentOrderStatus, SegmentOrderStatus[]> = {
  pending: ["preparing", "cancelled"],
  preparing: ["ready", "cancelled"],
  ready: ["out_for_delivery", "completed", "cancelled"],
  out_for_delivery: ["completed"],
  completed: [],
  cancelled: [],
};

export function evaluateSegmentOrderTransition(
  current: SegmentOrderStatus,
  target: SegmentOrderStatus,
): { allowed: boolean; reason?: string } {
  if (current === target) return { allowed: true };
  return SEGMENT_TRANSITIONS[current]?.includes(target)
    ? { allowed: true }
    : { allowed: false, reason: `Transição de comanda inválida: ${current} -> ${target}.` };
}
