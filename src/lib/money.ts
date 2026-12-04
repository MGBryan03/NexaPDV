/**
 * Biblioteca de Precisão Monetária do NexaERP / NexaPDV (Fase 32)
 * Todas as somas, subtrações, rateios de desconto e cálculos de margem
 * operam em centavos inteiros (ou milésimos no peso) para eliminar erros de ponto flutuante.
 */

export function toCents(amount: number | string | null | undefined): number {
  const num = typeof amount === "string" ? Number(amount.replace(",", ".")) : Number(amount ?? 0);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100);
}

export function fromCents(cents: number): number {
  if (!Number.isFinite(cents)) return 0;
  return Math.round(cents) / 100;
}

export function roundMoney(amount: number | string | null | undefined): number {
  return fromCents(toCents(amount));
}

export function addMoney(...values: Array<number | string | null | undefined>): number {
  const sumCents = values.reduce<number>((acc, val) => acc + toCents(val), 0);
  return fromCents(sumCents);
}

export function subMoney(a: number | string | null | undefined, b: number | string | null | undefined): number {
  return fromCents(toCents(a) - toCents(b));
}

/**
 * Calcula o valor exato de um item vendido por unidade ou por peso (ex: 0.350 kg * R$ 49,90)
 */
export function calcLineTotal(unitPrice: number, quantity: number): number {
  const priceCents = toCents(unitPrice);
  const qtyMilli = Math.round((Number(quantity || 0) + Number.EPSILON) * 1000);
  return fromCents(Math.round((priceCents * qtyMilli) / 1000));
}

/**
 * Rateia um desconto global proporcionalmente entre itens garantindo que a soma das parcelas
 * seja 100% idêntica ao desconto total (sem sobra de 1 centavo)
 */
export function allocateDiscountCents(lineTotalsCents: number[], totalDiscountCents: number): number[] {
  const subtotal = lineTotalsCents.reduce((a, b) => a + b, 0);
  if (subtotal <= 0 || totalDiscountCents <= 0 || lineTotalsCents.length === 0) {
    return lineTotalsCents.map(() => 0);
  }
  const cappedDiscount = Math.min(totalDiscountCents, subtotal);
  const allocated = lineTotalsCents.map((line) => Math.floor((line * cappedDiscount) / subtotal));
  let remainder = cappedDiscount - allocated.reduce((a, b) => a + b, 0);

  for (let i = 0; i < allocated.length && remainder > 0; i++) {
    if (lineTotalsCents[i] > allocated[i]) {
      allocated[i] += 1;
      remainder -= 1;
    }
  }
  return allocated;
}

export interface MarginAnalysis {
  netRevenue: number;
  cmvCost: number;
  grossProfit: number;
  marginPercent: number;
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

  return {
    netRevenue: fromCents(revCents),
    cmvCost: fromCents(costCents),
    grossProfit: fromCents(profitCents),
    marginPercent,
    isLoss: costCents > 0 && profitCents < 0,
  };
}
