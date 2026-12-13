/**
 * Regras puras de compras (38.7), espelhando as validações das RPCs
 * transacionais `receive_purchase_order_tx` e `register_purchase_return_tx`.
 * A validação definitiva é sempre a do banco; aqui ela serve para a UI
 * falhar cedo, com a mesma mensagem, e para os testes unitários.
 */

export type PurchaseOrderStatus =
  "draft" | "ordered" | "partially_received" | "received" | "returned" | "cancelled";

export interface PurchaseItemQuantities {
  id: string;
  product_name: string;
  quantity: number;
  received_quantity: number;
  returned_quantity: number;
  unit_cost: number;
}

export interface ReceiptLineInput {
  purchase_order_item_id: string;
  quantity: number;
}

export interface ValidatedReceipt {
  lines: ReceiptLineInput[];
  /** Valor efetivamente recebido (base da conta a pagar). */
  totalReceived: number;
  /** true quando algum item ultrapassa o autorizado (exige justificativa). */
  hasOverReceipt: boolean;
  /** true quando, após este recebimento, todos os itens estarão recebidos. */
  completesOrder: boolean;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Quantidade ainda aguardando recebimento de um item (nunca negativa). */
export function remainingToReceive(item: PurchaseItemQuantities): number {
  return Math.max(0, Number(item.quantity || 0) - Number(item.received_quantity || 0));
}

/** Quantidade que ainda pode ser devolvida ao fornecedor. */
export function maxReturnable(item: PurchaseItemQuantities): number {
  return Math.max(0, Number(item.received_quantity || 0) - Number(item.returned_quantity || 0));
}

export function canReceiveOrder(status: PurchaseOrderStatus): boolean {
  return status === "ordered" || status === "partially_received";
}

export function canCancelOrder(status: PurchaseOrderStatus): boolean {
  return status === "draft" || status === "ordered" || status === "partially_received";
}

/**
 * Valida um recebimento (parcial ou integral). Lança Error com mensagem em
 * pt-BR idêntica à da RPC quando a regra é violada.
 */
export function validateReceipt(
  status: PurchaseOrderStatus,
  items: PurchaseItemQuantities[],
  lines: ReceiptLineInput[],
  divergenceJustification?: string | null,
): ValidatedReceipt {
  if (status === "draft") {
    throw new Error("Pedido ainda não aprovado: aprove o pedido antes de receber.");
  }
  if (status === "received") {
    throw new Error("Este pedido já foi recebido integralmente.");
  }
  if (!canReceiveOrder(status)) {
    throw new Error(`Pedido em status ${status} não pode ser recebido.`);
  }
  if (!lines.length) {
    throw new Error("Informe ao menos um item recebido.");
  }

  const itemById = new Map(items.map((it) => [it.id, it]));
  const aggregated = new Map<string, number>();
  for (const line of lines) {
    const qty = Number(line.quantity || 0);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new Error("Quantidade recebida deve ser maior que zero.");
    }
    if (!itemById.has(line.purchase_order_item_id)) {
      throw new Error(`Item ${line.purchase_order_item_id} não pertence a este pedido de compra.`);
    }
    aggregated.set(
      line.purchase_order_item_id,
      (aggregated.get(line.purchase_order_item_id) || 0) + qty,
    );
  }

  let totalReceived = 0;
  let hasOverReceipt = false;
  const receivedAfter = new Map<string, number>();
  for (const [itemId, qty] of aggregated) {
    const item = itemById.get(itemId)!;
    const after = Number(item.received_quantity || 0) + qty;
    receivedAfter.set(itemId, after);
    if (after > Number(item.quantity || 0)) {
      hasOverReceipt = true;
      if (!divergenceJustification?.trim()) {
        throw new Error(
          `Recebimento acima do autorizado para "${item.product_name}" (pedido ${item.quantity}, já recebido ${item.received_quantity}, recebendo ${qty}): informe a justificativa da divergência.`,
        );
      }
    }
    totalReceived += round2(qty * Number(item.unit_cost || 0));
  }

  const completesOrder = items.every(
    (it) =>
      (receivedAfter.get(it.id) ?? Number(it.received_quantity || 0)) >= Number(it.quantity || 0),
  );

  return {
    lines: Array.from(aggregated.entries()).map(([purchase_order_item_id, quantity]) => ({
      purchase_order_item_id,
      quantity,
    })),
    totalReceived: round2(totalReceived),
    hasOverReceipt,
    completesOrder,
  };
}

/** Valida uma devolução ao fornecedor e retorna o crédito gerado. */
export function validatePurchaseReturn(
  item: PurchaseItemQuantities,
  returnQty: number,
  reason: string,
): { quantity: number; creditAmount: number } {
  if (!reason?.trim()) {
    throw new Error("Informe o motivo da devolução ao fornecedor.");
  }
  const qty = Number(returnQty || 0);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new Error("Quantidade de devolução deve ser maior que zero.");
  }
  const max = maxReturnable(item);
  if (qty > max) {
    throw new Error(`Quantidade inválida para devolução (máximo disponível: ${max}).`);
  }
  return { quantity: qty, creditAmount: round2(qty * Number(item.unit_cost || 0)) };
}
