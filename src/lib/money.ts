export function toCents(amount: number | string | null | undefined): number {
  // String em formato pt-BR ("1.234,56"): o ponto Ã© separador de milhar e a
  // vÃ­rgula Ã© o decimal. Sem vÃ­rgula, o ponto Ã© decimal ("1234.56").
  const parsed =
    typeof amount === "string"
      ? Number(amount.includes(",") ? amount.replace(/\./g, "").replace(",", ".") : amount)
      : Number(amount ?? 0);
  const num = parsed;
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100);
}

export function fromCents(cents: number): number {
  if (!Number.isFinite(cents)) return 0;
  return Math.round(cents) / 100;
}

export function parseMoneyInput(
  value: string | number | null | undefined,
  options?: { allowNegative?: boolean },
): number {
  const parsed = roundMoney(value);
  if (!options?.allowNegative && parsed < 0) return 0;
  return parsed;
}
export function roundMoney(amount: number | string | null | undefined): number {
  return fromCents(toCents(amount));
}

export function addMoney(...values: Array<number | string | null | undefined>): number {
  const sumCents = values.reduce<number>((acc, val) => acc + toCents(val), 0);
  return fromCents(sumCents);
}

export function subMoney(
  a: number | string | null | undefined,
  b: number | string | null | undefined,
): number {
  return fromCents(toCents(a) - toCents(b));
}

export function calcLineTotal(unitPrice: number, quantity: number): number {
  const priceCents = toCents(unitPrice);
  const qtyMilli = Math.round((Number(quantity || 0) + Number.EPSILON) * 1000);
  return fromCents(Math.round((priceCents * qtyMilli) / 1000));
}

export function allocateDiscountCents(
  lineTotalsCents: number[],
  totalDiscountCents: number,
): number[] {
  // Linha negativa (ex.: devoluÃ§Ã£o na mesma venda) nÃ£o recebe desconto nem
  // entra na base do rateio; sem isso a alocaÃ§Ã£o dela ficaria negativa.
  const weights = lineTotalsCents.map((line) => Math.max(0, line));
  const subtotal = weights.reduce((a, b) => a + b, 0);
  if (subtotal <= 0 || totalDiscountCents <= 0 || lineTotalsCents.length === 0) {
    return lineTotalsCents.map(() => 0);
  }
  const cappedDiscount = Math.min(totalDiscountCents, subtotal);
  const allocated = weights.map((line) => Math.floor((line * cappedDiscount) / subtotal));
  let remainder = cappedDiscount - allocated.reduce((a, b) => a + b, 0);

  for (let i = 0; i < allocated.length && remainder > 0; i++) {
    const lineVal = lineTotalsCents[i] ?? 0;
    const allocVal = allocated[i] ?? 0;
    if (lineVal > allocVal) {
      allocated[i] = allocVal + 1;
      remainder -= 1;
    }
  }
  return allocated;
}

function round4(value: number): number {
  return Math.round((value + Number.EPSILON) * 10000) / 10000;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Custo mÃ©dio ponderado apÃ³s uma entrada valorada (38.8), espelhando a regra
 * do nÃºcleo SQL `apply_stock_movement_tx`: saldo anterior negativo tem peso
 * 0 e o resultado tem 4 casas. Ex.: 100 un a R$ 5 + 100 un a R$ 7 â†’ R$ 6.
 */
export function calculateWeightedAverageCost(
  currentStock: number,
  currentUnitCost: number,
  incomingQuantity: number,
  incomingUnitCost: number,
): number {
  const stock = Math.max(0, Number(currentStock || 0));
  const cost = Math.max(0, Number(currentUnitCost || 0));
  const inQty = Number(incomingQuantity || 0);
  const inCost = Math.max(0, Number(incomingUnitCost || 0));
  if (inQty <= 0) return round4(cost);
  if (stock + inQty <= 0) return round4(inCost);
  return round4((stock * cost + inQty * inCost) / (stock + inQty));
}

/**
 * Custo mÃ©dio apÃ³s uma saÃ­da valorada (ex.: devoluÃ§Ã£o ao fornecedor pelo
 * custo da compra original): remove quantidade x custo do valor em estoque e
 * recalcula a mÃ©dia do saldo restante, com piso 0. Sem saldo restante,
 * mantÃ©m o custo vigente. Espelha o ramo de delta negativo do nÃºcleo SQL.
 */
export function calculateAverageCostAfterRemoval(
  currentStock: number,
  currentUnitCost: number,
  removedQuantity: number,
  removedUnitCost: number,
): number {
  const stock = Number(currentStock || 0);
  const cost = Math.max(0, Number(currentUnitCost || 0));
  const outQty = Number(removedQuantity || 0);
  const outCost = Math.max(0, Number(removedUnitCost || 0));
  const remaining = stock - outQty;
  if (outQty <= 0 || stock <= 0 || remaining <= 0) return round4(cost);
  return round4(Math.max(0, stock * cost - outQty * outCost) / remaining);
}

export interface PricingAnalysis {
  unitCost: number;
  salePrice: number;
  unitProfit: number;
  /** Margem bruta: lucro / preÃ§o de venda. */
  marginPercent: number;
  /** Markup: lucro / custo. NÃ£o confundir com margem (38.8). */
  markupPercent: number;
  isLoss: boolean;
}

/**
 * Margem Ã— markup de um preÃ§o (38.8). Ex.: custo R$ 6, venda R$ 10 â†’
 * lucro R$ 4, margem 40%, markup 66,7%.
 */
export function analyzePricing(unitCost: number, salePrice: number): PricingAnalysis {
  const cost = Number(unitCost || 0);
  const price = Number(salePrice || 0);
  const profit = roundMoney(price - cost);
  return {
    unitCost: round4(cost),
    salePrice: roundMoney(price),
    unitProfit: profit,
    marginPercent: price > 0 ? round2((profit / price) * 100) : 0,
    markupPercent: cost > 0 ? round2((profit / cost) * 100) : 0,
    isLoss: profit < 0,
  };
}

/**
 * Custo unitÃ¡rio para CMV/margem de uma venda jÃ¡ realizada: o snapshot
 * histÃ³rico gravado no item (`sale_items.cost_price`, fase 36.9) Ã© a fonte
 * oficial â€” alterar o custo atual do produto nÃ£o muda resultado histÃ³rico
 * (38.8). O custo atual sÃ³ entra como estimativa quando nÃ£o hÃ¡ snapshot.
 */
export function resolveHistoricalUnitCost(
  costPriceSnapshot: number | null | undefined,
  currentUnitCost: number | null | undefined,
): number {
  if (costPriceSnapshot !== null && costPriceSnapshot !== undefined) {
    return Number(costPriceSnapshot || 0);
  }
  return Number(currentUnitCost || 0);
}

export interface MarginAnalysis {
  netRevenue: number;
  cmvCost: number;
  grossProfit: number;
  marginPercent: number;
  markupPercent: number;
  isLoss: boolean;
}

export function calculateItemMargin(
  netRevenue: number,
  unitCostAtSale: number,
  quantity: number,
): MarginAnalysis {
  const revCents = toCents(netRevenue);
  const costCents = toCents(calcLineTotal(unitCostAtSale, quantity));
  const profitCents = revCents - costCents;
  const marginPercent =
    revCents > 0 ? Math.round(((profitCents / revCents) * 100 + Number.EPSILON) * 100) / 100 : 0;
  const markupPercent =
    costCents > 0 ? Math.round(((profitCents / costCents) * 100 + Number.EPSILON) * 100) / 100 : 0;

  return {
    netRevenue: fromCents(revCents),
    cmvCost: fromCents(costCents),
    grossProfit: fromCents(profitCents),
    marginPercent,
    markupPercent,
    isLoss: costCents > 0 && profitCents < 0,
  };
}
