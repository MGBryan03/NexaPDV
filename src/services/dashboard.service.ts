import { PAYMENT_LABEL } from "@/utils/format";
import { dashboardCoreFromIndicators, type DashboardPeriod } from "@/lib/reporting-rules";
import { fetchDashboardIndicators } from "@/services/reporting.service";

export type { DashboardPeriod };

export interface DashboardMetrics {
  /** Faturamento líquido oficial (38.17): bruto - descontos - devoluções. */
  revenue: number;
  revenueDeltaPct: number | null;
  grossRevenue: number;
  refundsDeduction: number;
  onlineNetRevenue: number;
  grossProfit: number;
  grossProfitDeltaPct: number | null;
  marginPct: number;
  markupPct: number;
  /** Vendas legadas sem snapshot de custo: CMV estimado, explicitado. */
  estimatedCostSalesCount: number;
  cmvEstimatedAmount: number;
  salesCount: number;
  salesCountDelta: number;
  avgTicket: number;
  avgTicketDeltaPct: number | null;
  cashBalance: number;
  cashInflows: number;
  cashOutflows: number;
  chartSeries: { label: string; fullLabel: string; value: number; count: number }[];
  paymentBreakdown: { method: string; label: string; total: number; pct: number; color: string }[];
  topProducts: { id: string; name: string; qty: number; revenue: number; profit: number }[];
  stagnantProducts: {
    id: string;
    name: string;
    stock: number;
    cost: number;
    totalCost: number;
    daysSinceLastSale: number | null;
  }[];
  operators: { id: string; name: string; salesCount: number; revenue: number; avgTicket: number }[];
  peakHours: { hourLabel: string; count: number; revenue: number }[];
}

const PAYMENT_COLORS: Record<string, string> = {
  pix: "#3b82f6",
  dinheiro: "#22c55e",
  debito: "#f97316",
  credito: "#eab308",
  vale_alimentacao: "#a855f7",
  vale_refeicao: "#ec4899",
  fiado: "#ef4444",
  online: "#06b6d4",
};

/**
 * Dashboard consome SOMENTE os indicadores oficiais do banco (38.17):
 * mesmo número do relatório de vendas para o mesmo período, devolução
 * parcial pelo líquido, online pago incluído e identificado, pagamentos
 * pela modalidade real aplicada e período no fuso da empresa.
 */
export async function fetchDashboardMetrics(period: DashboardPeriod): Promise<DashboardMetrics> {
  const ind = await fetchDashboardIndicators(period);
  const core = dashboardCoreFromIndicators(ind);

  const dayNames = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  let chartSeries: DashboardMetrics["chartSeries"];
  if (period === "today") {
    chartSeries = [];
    for (let h = 8; h <= 23; h += 2) {
      const bucket = ind.hourly_series.filter((p) => p.hour >= h && p.hour < h + 2);
      chartSeries.push({
        label: `${String(h).padStart(2, "0")}h`,
        fullLabel: `${String(h).padStart(2, "0")}:00 - ${String(h + 2).padStart(2, "0")}:00`,
        value: bucket.reduce((acc, p) => acc + p.net_revenue, 0),
        count: bucket.reduce((acc, p) => acc + p.sales_count, 0),
      });
    }
  } else {
    chartSeries = ind.daily_series.map((p) => {
      const d = new Date(`${p.date}T00:00:00Z`);
      const day = String(d.getUTCDate()).padStart(2, "0");
      const month = String(d.getUTCMonth() + 1).padStart(2, "0");
      return {
        label: period === "7d" ? dayNames[d.getUTCDay()] : `${day}/${month}`,
        fullLabel: `${dayNames[d.getUTCDay()]}, ${day}/${month}`,
        value: p.net_revenue,
        count: p.sales_count,
      };
    });
  }

  const totalReceived = ind.payments_by_method.reduce((acc, p) => acc + p.net_received_amount, 0);
  const paymentBreakdown = ind.payments_by_method.map((p) => ({
    method: p.method,
    label: (PAYMENT_LABEL as Record<string, string>)[p.method] || p.method.toUpperCase(),
    total: p.net_received_amount,
    pct: totalReceived > 0 ? Number(((p.net_received_amount / totalReceived) * 100).toFixed(1)) : 0,
    color: PAYMENT_COLORS[p.method] || "#10b981",
  }));

  // QA 17/12: cadastros duplicados do mesmo produto não podem duplicar o
  // ranking; agrupa por nome normalizado (o alerta de duplicidade fica em Produtos).
  const topByName = new Map<
    string,
    { id: string; name: string; qty: number; revenue: number; profit: number }
  >();
  for (const p of ind.products) {
    const key = p.product_name.trim().toLowerCase();
    const cur = topByName.get(key);
    if (cur) {
      cur.qty += p.quantity;
      cur.revenue += p.revenue;
      cur.profit += p.gross_profit ?? 0;
    } else {
      topByName.set(key, {
        id: p.product_id ?? p.product_name,
        name: p.product_name,
        qty: p.quantity,
        revenue: p.revenue,
        profit: p.gross_profit ?? 0,
      });
    }
  }
  const topProducts = [...topByName.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 6);
  const soldNames = new Set(ind.products.map((p) => p.product_name.trim().toLowerCase()));
  const soldIds = new Set(ind.products.map((p) => p.product_id).filter(Boolean));
  const stagnantProducts = ind.stagnant_products
    .filter(
      (p) => !soldIds.has(p.product_id) && !soldNames.has(p.product_name.trim().toLowerCase()),
    )
    .slice(0, 6)
    .map((p) => ({
      id: p.product_id,
      name: p.product_name,
      stock: p.stock,
      cost: p.cost ?? 0,
      totalCost: p.total_cost ?? 0,
      daysSinceLastSale: p.days_since_last_sale,
    }));

  const operators = ind.operators.map((o) => ({
    id: o.operator_id ?? o.channel,
    name: o.operator_name.includes("@")
      ? o.operator_name.replace(/^(.).*(@.*)$/, "$1•••$2")
      : o.operator_name,
    salesCount: o.sales_count,
    revenue: o.net_revenue,
    avgTicket: o.avg_ticket,
  }));

  const peakHours = [...ind.hourly_series]
    .sort((a, b) => b.sales_count - a.sales_count)
    .slice(0, 5)
    .map((p) => ({
      hourLabel: `${String(p.hour).padStart(2, "0")}:00 às ${String((p.hour + 1) % 24).padStart(2, "0")}:00`,
      count: p.sales_count,
      revenue: p.net_revenue,
    }));

  return {
    ...core,
    grossRevenue: ind.gross_revenue,
    refundsDeduction: ind.refunds_deduction,
    onlineNetRevenue: ind.online_net_revenue,
    estimatedCostSalesCount: ind.estimated_cost_sales_count,
    cmvEstimatedAmount: ind.cmv_estimated_amount ?? 0,
    // Movimento líquido da gaveta no período (sem saldo inicial): não é
    // faturamento — venda Pix/cartão/online não entra aqui (38.14).
    cashBalance: ind.cash_drawer.net_movement,
    cashInflows: ind.cash_drawer.inflows,
    cashOutflows: ind.cash_drawer.outflows,
    chartSeries,
    paymentBreakdown,
    topProducts,
    stagnantProducts,
    operators,
    peakHours,
  };
}
