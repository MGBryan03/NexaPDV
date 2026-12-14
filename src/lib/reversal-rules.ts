// Regras puras da reversão unificada (38.15): cancelamento comercial,
// devolução de mercadoria e estorno financeiro compartilham o mesmo cálculo.
// O banco (reverse_sale_tx) é a autoridade; estas funções espelham a regra
// para pré-visualização na tela e testes, sem decidir nada sozinhas.

export type ReversalKind = "cancelamento" | "devolucao" | "estorno_financeiro";
export type ItemCondition = "revendavel" | "danificado" | "sem_retorno";
export type AuthorizationMode = "direct" | "pin" | "none";

export function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

/** Normaliza os modos históricos do cargo (37.4: pin/direct; legado: all/auth_required). */
export function normalizeAuthorizationMode(raw: string | null | undefined): AuthorizationMode {
  const mode = String(raw || "none").toLowerCase();
  if (mode === "direct" || mode === "all") return "direct";
  if (mode === "pin" || mode === "auth_required") return "pin";
  return "none";
}

export interface ReversalItemInput {
  quantity: number;
  unitPrice: number;
}

/**
 * Valor bruto da reversão proporcional ao efetivamente cobrado: o desconto
 * (e acréscimo/entrega/serviço) da venda é rateado pelo fator total/subtotal
 * dos itens. Devolver item de venda com 50% de desconto reembolsa metade do
 * preço de tabela, nunca o preço cheio. Se a reversão completa a venda, o
 * valor é exatamente o saldo ainda não revertido (sem deriva de arredondamento).
 */
export function computeReversalGrossValue(params: {
  saleTotal: number;
  itemsSubtotal: number;
  totalQuantity: number;
  returnedItems: ReversalItemInput[];
  priorGrossReversed: number;
  completesSale: boolean;
}): number {
  const remainingGross = Math.max(roundMoney(params.saleTotal - params.priorGrossReversed), 0);
  if (params.completesSale) return remainingGross;

  const returnedSubtotal = params.returnedItems.reduce(
    (acc, item) => acc + item.quantity * item.unitPrice,
    0,
  );
  let raw: number;
  if (params.itemsSubtotal > 0) {
    raw = (returnedSubtotal * params.saleTotal) / params.itemsSubtotal;
  } else if (params.totalQuantity > 0) {
    // Itens gratuitos e total só de taxas: rateia pela quantidade.
    const returnedQty = params.returnedItems.reduce((acc, item) => acc + item.quantity, 0);
    raw = (returnedQty * params.saleTotal) / params.totalQuantity;
  } else {
    raw = 0;
  }
  // Quantidade/preço inválidos (negativos) nunca geram reversão negativa.
  return Math.max(0, Math.min(roundMoney(raw), remainingGross));
}

/**
 * Decompõe o valor bruto: primeiro extingue o saldo a receber ainda aberto
 * (fiado/parcial/cobrança gerada), o restante é dinheiro a devolver, limitado
 * ao efetivamente pago (líquido de troco) ainda não reembolsado.
 */
export function splitReceivableAndRefund(params: {
  grossValue: number;
  outstandingReceivable: number;
  paidEffective: number;
  priorMoneyRefunded: number;
}): { receivableReduction: number; moneyRefund: number; cappedByPaid: boolean } {
  const receivableReduction = roundMoney(
    Math.min(Math.max(params.grossValue, 0), Math.max(params.outstandingReceivable, 0)),
  );
  const wanted = Math.max(0, roundMoney(params.grossValue - receivableReduction));
  const refundable = Math.max(roundMoney(params.paidEffective - params.priorMoneyRefunded), 0);
  const moneyRefund = Math.min(wanted, refundable);
  return { receivableReduction, moneyRefund, cappedByPaid: moneyRefund < wanted - 0.009 };
}

/** Teto de reembolso por modalidade: não devolve em dinheiro o que entrou em Pix. */
export function refundMethodCap(params: {
  method: string;
  paidByMethod: Record<string, number>;
  priorRefundedByMethod: Record<string, number>;
  paidEffective: number;
  priorMoneyRefunded: number;
}): number {
  // Crédito na loja pode substituir qualquer modalidade (vira saldo do cliente).
  if (params.method === "credito_cliente") {
    return Math.max(roundMoney(params.paidEffective - params.priorMoneyRefunded), 0);
  }
  const paid = params.paidByMethod[params.method] ?? 0;
  const priorKnown = params.priorRefundedByMethod[params.method] ?? 0;
  const priorKnownTotal = Object.values(params.priorRefundedByMethod).reduce(
    (acc, value) => acc + value,
    0,
  );
  // Estornos legados sem modalidade registrada consomem primeiro as outras
  // modalidades; o que sobrar reduz o teto desta (leitura conservadora).
  const priorUnknown = Math.max(params.priorMoneyRefunded - priorKnownTotal, 0);
  const otherMethodsPaid = Math.max(params.paidEffective - paid, 0);
  const unknownAgainstThis = Math.max(priorUnknown - otherMethodsPaid, 0);
  return Math.max(roundMoney(paid - priorKnown - unknownAgainstThis), 0);
}

export interface RefundAllocation {
  method: string;
  amount: number;
}

/** Alocação automática: devolve em cada modalidade o que nela entrou (proporcional ao teto). */
export function autoAllocateRefund(params: {
  moneyRefund: number;
  paidByMethod: Record<string, number>;
  priorRefundedByMethod: Record<string, number>;
  paidEffective: number;
  priorMoneyRefunded: number;
}): RefundAllocation[] {
  const money = roundMoney(params.moneyRefund);
  if (money <= 0) return [];
  const caps = Object.keys(params.paidByMethod)
    .map((method) => ({
      method,
      cap: refundMethodCap({ ...params, method }),
    }))
    .filter((entry) => entry.cap > 0);
  const totalCap = caps.reduce((acc, entry) => acc + entry.cap, 0);
  if (totalCap <= 0) return [];

  const allocations: RefundAllocation[] = [];
  let allocated = 0;
  caps.forEach((entry, index) => {
    // A última modalidade absorve o resíduo de arredondamento, mas nunca
    // passa do próprio teto: pedir mais que o total dos tetos aloca só os
    // tetos (não devolve em Pix o que entrou em dinheiro).
    const amount =
      index === caps.length - 1
        ? Math.min(entry.cap, roundMoney(money - allocated))
        : Math.min(entry.cap, roundMoney((money * entry.cap) / totalCap));
    if (amount > 0) {
      allocations.push({ method: entry.method, amount });
      allocated = roundMoney(allocated + amount);
    }
  });
  return allocations;
}

/** Efeito de estoque por condição do item devolvido (38.15). */
export function stockEffectForCondition(condition: ItemCondition): {
  physicalDeltaPerUnit: number;
  damagedDeltaPerUnit: number;
  availableDeltaPerUnit: number;
  variantDeltaPerUnit: number;
} {
  switch (condition) {
    case "revendavel":
      // Volta ao físico e ao disponível (e ao saldo da variação).
      return {
        physicalDeltaPerUnit: 1,
        damagedDeltaPerUnit: 0,
        availableDeltaPerUnit: 1,
        variantDeltaPerUnit: 1,
      };
    case "danificado":
      // Volta ao físico como avariado: nunca ao disponível automaticamente,
      // e não ressuscita o saldo vendável da variação.
      return {
        physicalDeltaPerUnit: 1,
        damagedDeltaPerUnit: 1,
        availableDeltaPerUnit: 0,
        variantDeltaPerUnit: 0,
      };
    case "sem_retorno":
      return {
        physicalDeltaPerUnit: 0,
        damagedDeltaPerUnit: 0,
        availableDeltaPerUnit: 0,
        variantDeltaPerUnit: 0,
      };
  }
}

export type AllocationEffect =
  | "saida_gaveta"
  | "pendencia_caixa"
  | "estorno_financeiro_manual"
  | "pendencia_provedor"
  | "credito_cliente";

/** Efeito financeiro de cada alocação conforme método e estado do pagamento original. */
export function allocationEffect(params: {
  method: string;
  providerConfirmed: boolean;
  hasOpenCashSession: boolean;
}): AllocationEffect {
  if (params.method === "dinheiro") {
    return params.hasOpenCashSession ? "saida_gaveta" : "pendencia_caixa";
  }
  if (params.method === "credito_cliente") return "credito_cliente";
  // Pagamento confirmado pelo provedor não vira estorno manual silencioso:
  // fica pendente até o provedor confirmar a devolução.
  if (params.providerConfirmed) return "pendencia_provedor";
  return "estorno_financeiro_manual";
}

/** Pontos/cashback a reverter: proporcional ao valor bruto acumulado revertido. */
export function loyaltyReversalAmount(params: {
  earned: number;
  saleTotal: number;
  cumulativeGrossReversed: number;
  alreadyReversed: number;
}): number {
  if (params.earned <= 0 || params.saleTotal <= 0) return 0;
  const target =
    Math.round(
      ((params.earned * Math.min(params.cumulativeGrossReversed, params.saleTotal)) /
        params.saleTotal) *
        100,
    ) / 100;
  return Math.max(roundMoney(target - params.alreadyReversed), 0);
}
