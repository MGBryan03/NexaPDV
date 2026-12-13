// Regras puras de caixa/financeiro/DRE (38.14 + 38.16).
// O banco é a autoridade (get_cash_session_summary, RPCs de baixa,
// vw_managerial_dre_summary/get_dre_report); estas funções espelham a regra
// para pré-visualização e testes, sem decidir nada sozinhas.

export function roundMoney(value: number): number {
  return Math.round((Number(value) || 0) * 100) / 100;
}

export interface SalePaymentLike {
  method: string;
  amount: number;
}

/**
 * Dinheiro líquido que entrou na gaveta: só pagamentos em dinheiro
 * (sale_payments.amount já é líquido de troco). Venda dividida conta só a
 * parte em dinheiro; Pix/cartão/online nunca entram na gaveta.
 */
export function cashFromPayments(payments: SalePaymentLike[]): number {
  return roundMoney(
    payments
      .filter((p) => p.method === "dinheiro")
      .reduce((acc, p) => acc + Number(p.amount || 0), 0),
  );
}

export function paymentsByMethod(payments: SalePaymentLike[]): Record<string, number> {
  const byMethod: Record<string, number> = {};
  for (const p of payments) {
    byMethod[p.method] = roundMoney((byMethod[p.method] ?? 0) + Number(p.amount || 0));
  }
  return byMethod;
}

export interface ExpectedCashInput {
  openingAmount: number;
  /** Dinheiro líquido das vendas da sessão (inclui venda cancelada reembolsada). */
  cashSales: number;
  suprimento: number;
  sangria: number;
  /** Reembolsos em dinheiro que saíram da gaveta (estorno_venda). */
  cashRefunds: number;
  titleReceipts?: number;
  titlePayments?: number;
}

/**
 * Esperado na gaveta (exemplo da spec: 100 + 500 + 50 - 200 - 30 = 420).
 * Venda cancelada com reembolso em dinheiro entra no cashSales e sai no
 * cashRefunds (líquido zero) — excluir os dois contaria em dobro.
 */
export function expectedCash(input: ExpectedCashInput): number {
  return roundMoney(
    input.openingAmount +
      input.cashSales +
      input.suprimento -
      input.sangria -
      input.cashRefunds +
      (input.titleReceipts ?? 0) -
      (input.titlePayments ?? 0),
  );
}

export interface FinancialTitleLike {
  kind: "income" | "expense";
  amount: number;
  settledAmount?: number;
  paid: boolean;
  dueDate: string;
  source?: string | null;
}

export function remainingAmount(title: {
  amount: number;
  settledAmount?: number;
  paid: boolean;
}): number {
  if (title.paid && title.settledAmount === undefined) return 0;
  return roundMoney(Math.max(title.amount - (title.settledAmount ?? 0), 0));
}

/**
 * Transferência entre contas próprias é neutra: não é receita, não é
 * despesa, não entra no DRE nem no fluxo realizado — só muda onde o
 * dinheiro está.
 */
export function transferEffect(amount: number): {
  fromDelta: number;
  toDelta: number;
  revenue: number;
  expense: number;
  cashFlowNet: number;
} {
  const value = roundMoney(amount);
  return {
    fromDelta: -value,
    toDelta: value,
    revenue: 0,
    expense: 0,
    cashFlowNet: 0,
  };
}

export interface DreInput {
  grossRevenue: number;
  salesDiscounts: number;
  /** Devolução/estorno: dedução de receita, nunca despesa operacional. */
  refundsDeduction: number;
  otherIncome: number;
  taxes: number;
  /** CMV pelo custo histórico, líquido do retorno revendável. */
  cmv: number;
  fixedExpenses: number;
  variableExpenses: number;
  cardFees: number;
}

export interface DreResult {
  netRevenue: number;
  grossProfit: number;
  grossMarginPercent: number;
  netProfit: number;
  netMarginPercent: number;
}

export function computeDre(input: DreInput): DreResult {
  const netRevenue = roundMoney(
    input.grossRevenue -
      input.salesDiscounts -
      input.refundsDeduction -
      input.taxes +
      input.otherIncome,
  );
  const grossProfit = roundMoney(netRevenue - input.cmv);
  const netProfit = roundMoney(
    grossProfit - input.fixedExpenses - input.variableExpenses - input.cardFees,
  );
  return {
    netRevenue,
    grossProfit,
    grossMarginPercent: netRevenue > 0 ? roundMoney((grossProfit / netRevenue) * 100) : 0,
    netProfit,
    netMarginPercent: netRevenue > 0 ? roundMoney((netProfit / netRevenue) * 100) : 0,
  };
}

/** CMV histórico: quantidade líquida do retorno revendável x custo da venda. */
export function historicalCmv(
  items: Array<{ quantity: number; returnedResellableQty?: number; historicalUnitCost: number }>,
): number {
  return roundMoney(
    items.reduce(
      (acc, item) =>
        acc +
        Math.max(item.quantity - (item.returnedResellableQty ?? 0), 0) *
          Number(item.historicalUnitCost || 0),
      0,
    ),
  );
}

export interface ProjectionTitle {
  kind: "income" | "expense";
  amount: number;
  settledAmount?: number;
  paid: boolean;
  dueDate: string;
}

export interface ProjectionCard {
  netAmount: number;
  settledAmount?: number;
  settled: boolean;
  expectedDate: string;
  status?: string;
}

export interface ProjectionPoint {
  date: string;
  inflows: number;
  outflows: number;
  net: number;
  projectedBalance: number;
}

/**
 * Projeção (previsão, separada do fluxo realizado): títulos em aberto pelo
 * saldo restante; vencido entra hoje, nunca some da projeção.
 */
export function buildProjection(params: {
  daysAhead: number;
  initialBalance: number;
  titles: ProjectionTitle[];
  cardReceivables: ProjectionCard[];
  todayIso: string;
}): ProjectionPoint[] {
  const { daysAhead, initialBalance, titles, cardReceivables, todayIso } = params;
  const points: ProjectionPoint[] = [];
  let running = roundMoney(initialBalance);
  const today = new Date(`${todayIso}T00:00:00`);

  for (let i = 0; i <= daysAhead; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    const isoDate = d.toISOString().slice(0, 10);
    const effectiveDate = (due: string) => (due < todayIso ? todayIso : due);

    const titleInflows = titles
      .filter((t) => t.kind === "income" && effectiveDate(t.dueDate) === isoDate)
      .reduce((acc, t) => acc + remainingAmount(t), 0);
    const cardInflows = cardReceivables
      .filter(
        (c) => !c.settled && c.status !== "cancelled" && effectiveDate(c.expectedDate) === isoDate,
      )
      .reduce((acc, c) => acc + roundMoney(Math.max(c.netAmount - (c.settledAmount ?? 0), 0)), 0);
    const outflows = titles
      .filter((t) => t.kind === "expense" && effectiveDate(t.dueDate) === isoDate)
      .reduce((acc, t) => acc + remainingAmount(t), 0);

    const inflows = roundMoney(titleInflows + cardInflows);
    const net = roundMoney(inflows - outflows);
    running = roundMoney(running + net);
    points.push({
      date: isoDate,
      inflows,
      outflows: roundMoney(outflows),
      net,
      projectedBalance: running,
    });
  }
  return points;
}
