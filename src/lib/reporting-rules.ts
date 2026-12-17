// Regras puras dos relatórios com definição única (38.17).
// O banco é a autoridade (get_commercial_indicators /
// get_dashboard_indicators / vw_commercial_sale_facts, migration 38.7);
// estas funções espelham a regra para testes e formatação, sem decidir
// nada sozinhas. Dashboard e relatório de vendas leem os MESMOS
// indicadores: mesmo período/filtros/critérios = mesmo número.

import { roundMoney } from "@/lib/financial-rules";

export interface PaymentByMethod {
  method: string;
  received_amount: number;
  refunded_amount: number;
  net_received_amount: number;
  transactions: number;
}

export interface DailyPoint {
  date: string;
  net_revenue: number;
  sales_count: number;
  expenses: number;
}

export interface HourlyPoint {
  hour: number;
  net_revenue: number;
  sales_count: number;
}

export interface ProductProfitability {
  product_id: string | null;
  product_name: string;
  category: string;
  quantity: number;
  revenue: number;
  cmv_cost: number | null;
  gross_profit: number | null;
  has_estimated_cost: boolean;
}

export interface OperatorIndicator {
  operator_id: string | null;
  channel: "presencial" | "online";
  operator_name: string;
  sales_count: number;
  net_revenue: number;
  avg_ticket: number;
}

export interface CustomerIndicator {
  customer_name: string;
  customer_phone: string | null;
  channel: "presencial" | "online";
  purchases: number;
  total_spent: number;
  last_purchase_at: string;
}

export interface CommercialIndicators {
  period: { from: string; to: string; timezone: string; opening: string; closing: string };
  gross_revenue: number;
  discounts: number;
  refunds_deduction: number;
  net_revenue: number;
  presencial_net_revenue: number;
  online_gross_revenue: number;
  online_net_revenue: number;
  online_orders_count: number;
  sales_count: number;
  presencial_sales_count: number;
  avg_ticket: number;
  cancelled_count: number;
  cancelled_amount: number;
  refunds_count: number;
  refunds_money_amount: number;
  cmv_cost: number | null;
  cmv_known_cost: number | null;
  cmv_estimated_amount: number | null;
  estimated_cost_sales_count: number;
  gross_profit: number | null;
  margin_pct: number | null;
  markup_pct: number | null;
  expenses: number;
  fixed_expenses: number;
  variable_expenses: number;
  taxes: number;
  other_income: number;
  card_fees: number;
  payments_by_method: PaymentByMethod[];
  daily_series: DailyPoint[];
  hourly_series: HourlyPoint[];
  products: ProductProfitability[];
  operators: OperatorIndicator[];
  customers: CustomerIndicator[];
  inventory: {
    as_of: string;
    active_skus: number;
    physical_units: number;
    available_units: number;
    reserved_units: number;
    damaged_units: number;
    in_transit_units: number;
    stock_value_cost: number | null;
    available_value_cost: number | null;
    available_value_price: number;
    negative_available_skus: number;
  };
  purchases: {
    received_amount: number | null;
    received_units: number;
    received_entries: number;
    ordered_amount: number | null;
  };
  receivables: {
    as_of: string;
    open_amount: number;
    overdue_amount: number;
    overdue_count: number;
    card_open_amount: number;
    supplier_overdue_amount: number;
    legacy_unbilled_remaining_amount: number;
  };
  stagnant_products: Array<{
    product_id: string;
    product_name: string;
    stock: number;
    cost: number | null;
    total_cost: number | null;
    days_since_last_sale: number | null;
  }>;
  cash_drawer: {
    cash_sales: number;
    suprimentos: number;
    sangrias: number;
    cash_refunds: number;
    title_receipts: number;
    title_payments: number;
    inflows: number;
    outflows: number;
    net_movement: number;
  };
  previous?: CommercialIndicators;
}

export type DashboardPeriod = "today" | "7d" | "30d" | "month";

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Abertura/fechamento dos períodos do dashboard (espelha
 * get_dashboard_indicators, que resolve "hoje" no fuso da empresa):
 * período [de, até] inclusivo e anterior comparável imediatamente antes.
 */
export function dashboardPeriodRange(
  period: DashboardPeriod,
  todayIso: string,
): { from: string; to: string; prevFrom: string; prevTo: string } {
  if (period === "today") {
    const prev = addDaysIso(todayIso, -1);
    return { from: todayIso, to: todayIso, prevFrom: prev, prevTo: prev };
  }
  if (period === "7d") {
    return {
      from: addDaysIso(todayIso, -6),
      to: todayIso,
      prevFrom: addDaysIso(todayIso, -13),
      prevTo: addDaysIso(todayIso, -7),
    };
  }
  if (period === "month") {
    const from = `${todayIso.slice(0, 8)}01`;
    const prevTo = addDaysIso(from, -1);
    return { from, to: todayIso, prevFrom: `${prevTo.slice(0, 8)}01`, prevTo };
  }
  return {
    from: addDaysIso(todayIso, -29),
    to: todayIso,
    prevFrom: addDaysIso(todayIso, -59),
    prevTo: addDaysIso(todayIso, -30),
  };
}

/** Data local (YYYY-MM-DD) de um instante no fuso informado. */
export function localDateInTimezone(instantIso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(instantIso));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Instante UTC da abertura (00:00 local) de uma data no fuso da empresa. */
export function zonedDateStartUtcIso(isoDate: string, timeZone: string): string {
  let guess = new Date(`${isoDate}T00:00:00Z`).getTime();
  for (let i = 0; i < 3; i++) {
    const local = localDateInTimezone(new Date(guess).toISOString(), timeZone);
    const diffDays =
      (new Date(`${isoDate}T00:00:00Z`).getTime() - new Date(`${local}T00:00:00Z`).getTime()) /
      86400000;
    if (diffDays === 0) {
      // Ajusta a hora local para 00:00 usando o deslocamento observado.
      const hourParts = new Intl.DateTimeFormat("en-GB", {
        timeZone,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23",
      }).formatToParts(new Date(guess));
      const get = (type: string) => Number(hourParts.find((p) => p.type === type)?.value ?? 0);
      const secondsIntoDay = get("hour") * 3600 + get("minute") * 60 + get("second");
      if (secondsIntoDay === 0) break;
      guess -= secondsIntoDay * 1000;
    } else {
      guess += diffDays * 86400000;
    }
  }
  return new Date(guess).toISOString();
}

export interface SaleFactLike {
  channel: "presencial" | "online";
  grossAmount: number;
  discountAmount: number;
  /** Devoluções do pedido online (deduzem no período do pagamento). */
  onlineRefundsAmount?: number;
  countsInSalesCount: boolean;
}

/**
 * Faturamento líquido oficial: bruto - descontos - devoluções do período.
 * Venda parcialmente devolvida conta pelo líquido (nunca some, nunca entra
 * cheia); online pago entra identificado pelo canal.
 */
export function netRevenueFromFacts(
  facts: SaleFactLike[],
  presencialRefundsInPeriod: number,
): {
  grossRevenue: number;
  discounts: number;
  refundsDeduction: number;
  netRevenue: number;
  salesCount: number;
  avgTicket: number;
  onlineNetRevenue: number;
} {
  const grossRevenue = roundMoney(facts.reduce((a, f) => a + f.grossAmount, 0));
  const discounts = roundMoney(facts.reduce((a, f) => a + f.discountAmount, 0));
  const onlineRefunds = facts
    .filter((f) => f.channel === "online")
    .reduce((a, f) => a + (f.onlineRefundsAmount ?? 0), 0);
  const refundsDeduction = roundMoney(presencialRefundsInPeriod + onlineRefunds);
  const netRevenue = roundMoney(grossRevenue - discounts - refundsDeduction);
  const salesCount = facts.filter((f) => f.countsInSalesCount).length;
  const onlineNetRevenue = roundMoney(
    facts
      .filter((f) => f.channel === "online")
      .reduce((a, f) => a + f.grossAmount - (f.onlineRefundsAmount ?? 0), 0),
  );
  return {
    grossRevenue,
    discounts,
    refundsDeduction,
    netRevenue,
    salesCount,
    avgTicket: salesCount > 0 ? roundMoney(netRevenue / salesCount) : 0,
    onlineNetRevenue,
  };
}

export interface AppliedPaymentLike {
  method: string;
  amount: number;
  status?: string | null;
}

/**
 * Recebimentos por modalidade real: valor aplicado de cada pagamento
 * (venda dividida aparece em cada modalidade), sem fiado e sem cobrança
 * gerada sem evidência; reembolso deduz na modalidade do reembolso.
 */
export function aggregatePaymentsByMethod(
  payments: AppliedPaymentLike[],
  refunds: Array<{ method: string; amount: number }>,
): PaymentByMethod[] {
  const byMethod = new Map<string, PaymentByMethod>();
  const entry = (method: string) => {
    const cur = byMethod.get(method) ?? {
      method,
      received_amount: 0,
      refunded_amount: 0,
      net_received_amount: 0,
      transactions: 0,
    };
    byMethod.set(method, cur);
    return cur;
  };
  for (const p of payments) {
    if (p.method === "fiado") continue;
    if (p.status && !["manual_registered", "provider_confirmed"].includes(p.status)) continue;
    const cur = entry(p.method);
    cur.received_amount = roundMoney(cur.received_amount + p.amount);
    cur.transactions += 1;
  }
  for (const r of refunds) {
    const cur = entry(r.method);
    cur.refunded_amount = roundMoney(cur.refunded_amount + r.amount);
  }
  for (const cur of byMethod.values()) {
    cur.net_received_amount = roundMoney(cur.received_amount - cur.refunded_amount);
  }
  return Array.from(byMethod.values()).sort(
    (a, b) => b.net_received_amount - a.net_received_amount,
  );
}

/** Inadimplência: saldo restante de títulos de clientes vencidos (due < hoje). */
export function overdueReceivables(
  titles: Array<{ amount: number; settledAmount?: number; paid: boolean; dueDate: string }>,
  todayIso: string,
): { overdueAmount: number; overdueCount: number; openAmount: number } {
  let overdueAmount = 0;
  let overdueCount = 0;
  let openAmount = 0;
  for (const t of titles) {
    if (t.paid) continue;
    const remaining = Math.max(t.amount - (t.settledAmount ?? 0), 0);
    openAmount += remaining;
    if (t.dueDate < todayIso) {
      overdueAmount += remaining;
      overdueCount += 1;
    }
  }
  return {
    overdueAmount: roundMoney(overdueAmount),
    overdueCount,
    openAmount: roundMoney(openAmount),
  };
}

function deltaPct(current: number, previous: number): number | null {
  // QA 17/12: anterior zero não é "+100%" — é sem base de comparação.
  if (previous <= 0) return current > 0 ? null : 0;
  return roundMoney(((current - previous) / previous) * 100);
}

/** Núcleo do dashboard a partir dos indicadores oficiais. */
export function dashboardCoreFromIndicators(current: CommercialIndicators) {
  const previous = current.previous;
  return {
    revenue: current.net_revenue,
    revenueDeltaPct: previous ? deltaPct(current.net_revenue, previous.net_revenue) : null,
    grossProfit: current.gross_profit ?? 0,
    grossProfitDeltaPct: previous
      ? deltaPct(current.gross_profit ?? 0, previous.gross_profit ?? 0)
      : null,
    marginPct: current.margin_pct ?? 0,
    markupPct: current.markup_pct ?? 0,
    salesCount: current.sales_count,
    salesCountDelta: previous ? current.sales_count - previous.sales_count : 0,
    avgTicket: current.avg_ticket,
    avgTicketDeltaPct: previous ? deltaPct(current.avg_ticket, previous.avg_ticket) : null,
  };
}

/**
 * Resumo do relatório de vendas a partir dos MESMOS indicadores do
 * dashboard: o faturamento líquido é idêntico nos dois para o mesmo
 * período (consistência 38.17).
 */
export function salesReportSummaryFromIndicators(ind: CommercialIndicators) {
  return {
    grossRevenue: ind.gross_revenue,
    discounts: ind.discounts,
    refundsDeduction: ind.refunds_deduction,
    netRevenue: ind.net_revenue,
    onlineNetRevenue: ind.online_net_revenue,
    salesCount: ind.sales_count,
    avgTicket: ind.avg_ticket,
  };
}
