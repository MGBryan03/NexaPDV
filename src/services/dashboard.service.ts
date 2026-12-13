import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { PAYMENT_LABEL } from "@/utils/format";
import { resolveHistoricalUnitCost } from "@/lib/money";

export type DashboardPeriod = "today" | "7d" | "30d" | "month";

export interface DashboardMetrics {
  revenue: number;
  revenueDeltaPct: number;
  grossProfit: number;
  grossProfitDeltaPct: number;
  marginPct: number;
  salesCount: number;
  salesCountDelta: number;
  avgTicket: number;
  avgTicketDeltaPct: number;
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
  multiplo: "#06b6d4",
};

function getPeriodBounds(period: DashboardPeriod): {
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
} {
  const now = new Date();
  const end = new Date(now);
  const start = new Date(now);

  if (period === "today") {
    start.setHours(0, 0, 0, 0);
    const prevStart = new Date(start);
    prevStart.setDate(prevStart.getDate() - 1);
    const prevEnd = new Date(start.getTime() - 1);
    return { start, end, prevStart, prevEnd };
  }

  if (period === "7d") {
    start.setDate(start.getDate() - 6);
    start.setHours(0, 0, 0, 0);
    const prevEnd = new Date(start.getTime() - 1);
    const prevStart = new Date(prevEnd);
    prevStart.setDate(prevStart.getDate() - 6);
    prevStart.setHours(0, 0, 0, 0);
    return { start, end, prevStart, prevEnd };
  }

  if (period === "month") {
    start.setDate(1);
    start.setHours(0, 0, 0, 0);
    const prevEnd = new Date(start.getTime() - 1);
    const prevStart = new Date(prevEnd.getFullYear(), prevEnd.getMonth(), 1, 0, 0, 0, 0);
    return { start, end, prevStart, prevEnd };
  }

  start.setDate(start.getDate() - 29);
  start.setHours(0, 0, 0, 0);
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd);
  prevStart.setDate(prevStart.getDate() - 29);
  prevStart.setHours(0, 0, 0, 0);
  return { start, end, prevStart, prevEnd };
}

function calcDeltaPct(current: number, previous: number): number {
  if (previous <= 0) return current > 0 ? 100 : 0;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}
export async function fetchDashboardMetrics(period: DashboardPeriod): Promise<DashboardMetrics> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) {
    throw new Error("Empresa não identificada.");
  }

  const { start, end, prevStart } = getPeriodBounds(period);
  const sixtyDaysAgo = new Date();
  sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);

  const fetchSince = prevStart < sixtyDaysAgo ? prevStart : sixtyDaysAgo;

  const [salesRes, productsRes, profilesRes, cashMovesRes, cashPaymentsRes] = await Promise.all([
    supabase
      .from("sales")
      .select(
        "id, total, subtotal, discount, payment_method, status, created_at, user_id, sale_items(product_id, product_name, quantity, unit_price, cost_price)",
      )
      .eq("company_id", companyId)
      .eq("status", "completed")
      .gte("created_at", fetchSince.toISOString())
      .order("created_at", { ascending: true }),
    supabase
      .from("products")
      .select("id, name, stock, cost, price, active")
      .eq("company_id", companyId)
      .eq("active", true),
    supabase.from("user_profiles").select("id, full_name, email").eq("company_id", companyId),
    supabase
      .from("cash_movements")
      .select("kind, amount, created_at, cash_sessions!inner(company_id)")
      .eq("cash_sessions.company_id", companyId)
      .gte("created_at", start.toISOString()),
    // Dinheiro líquido das vendas do período (definição oficial da gaveta,
    // 38.14): Pix/cartão/fiado não são saldo de caixa físico.
    supabase
      .from("sale_payments")
      .select("amount, method, payment_method, sales!inner(company_id, created_at)")
      .eq("sales.company_id", companyId)
      .gte("sales.created_at", start.toISOString())
      .lte("sales.created_at", end.toISOString()),
  ]);

  const allSales = (salesRes.data || []) as Array<{
    id: string;
    total: number;
    subtotal: number;
    discount: number;
    payment_method: string;
    status: string;
    created_at: string;
    user_id?: string | null;
    sale_items?: Array<{
      product_id: string;
      product_name: string;
      quantity: number;
      unit_price: number;
      cost_price: number | null;
    }>;
  }>;

  const products = (productsRes.data || []) as Array<{
    id: string;
    name: string;
    stock: number;
    cost: number;
    price: number;
    active: boolean;
  }>;

  const profiles = (profilesRes.data || []) as Array<{
    id: string;
    full_name?: string | null;
    email?: string | null;
  }>;

  const costMap = new Map<string, number>();
  products.forEach((p) => costMap.set(p.id, Number(p.cost || 0)));

  const profileMap = new Map<string, string>();
  profiles.forEach((u) => profileMap.set(u.id, u.full_name || u.email || "Operador"));

  const currentSales = allSales.filter((s) => {
    const d = new Date(s.created_at);
    return d >= start && d <= end;
  });

  const previousSales = allSales.filter((s) => {
    const d = new Date(s.created_at);
    return d >= prevStart && d < start;
  });

  function summarizeSales(list: typeof allSales) {
    let rev = 0;
    let totalCost = 0;
    for (const s of list) {
      rev += Number(s.total || 0);
      const items = Array.isArray(s.sale_items) ? s.sale_items : [];
      for (const it of items) {
        // CMV pelo snapshot histórico do item (38.8): mudar o custo atual
        // do produto não altera o lucro de vendas passadas.
        const unitCost = resolveHistoricalUnitCost(it.cost_price, costMap.get(it.product_id));
        totalCost += unitCost * Number(it.quantity || 0);
      }
    }
    // Lucro pode ser negativo: prejuízo não vira margem 0% (38.8).
    const profit = rev - totalCost;
    const count = list.length;
    const ticket = count > 0 ? rev / count : 0;
    return { rev, profit, count, ticket };
  }

  const cur = summarizeSales(currentSales);
  const prev = summarizeSales(previousSales);
  const marginPct = cur.rev > 0 ? Number(((cur.profit / cur.rev) * 100).toFixed(1)) : 0;

  const dayNames = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  const chartSeries: { label: string; fullLabel: string; value: number; count: number }[] = [];

  if (period === "today") {
    for (let h = 8; h <= 23; h += 2) {
      const bucketSales = currentSales.filter((s) => {
        const hr = new Date(s.created_at).getHours();
        return hr >= h && hr < h + 2;
      });
      const val = bucketSales.reduce((acc, s) => acc + Number(s.total || 0), 0);
      chartSeries.push({
        label: `${String(h).padStart(2, "0")}h`,
        fullLabel: `${String(h).padStart(2, "0")}:00 - ${String(h + 2).padStart(2, "0")}:00`,
        value: Number(val.toFixed(2)),
        count: bucketSales.length,
      });
    }
  } else {
    const daysCount = period === "7d" ? 7 : period === "month" ? new Date().getDate() : 14;
    for (let i = daysCount - 1; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const y = d.getFullYear();
      const m = d.getMonth();
      const day = d.getDate();

      const daySales = currentSales.filter((s) => {
        const sd = new Date(s.created_at);
        return sd.getFullYear() === y && sd.getMonth() === m && sd.getDate() === day;
      });
      const val = daySales.reduce((acc, s) => acc + Number(s.total || 0), 0);
      const shortLabel =
        period === "7d"
          ? dayNames[d.getDay()]
          : `${String(day).padStart(2, "0")}/${String(m + 1).padStart(2, "0")}`;
      chartSeries.push({
        label: shortLabel,
        fullLabel: `${dayNames[d.getDay()]}, ${String(day).padStart(2, "0")}/${String(m + 1).padStart(2, "0")}`,
        value: Number(val.toFixed(2)),
        count: daySales.length,
      });
    }
  }
  const payMap = new Map<string, number>();
  for (const s of currentSales) {
    const m = s.payment_method || "dinheiro";
    payMap.set(m, (payMap.get(m) || 0) + Number(s.total || 0));
  }
  const paymentBreakdown = Array.from(payMap.entries())
    .map(([method, total]) => ({
      method,
      label: (PAYMENT_LABEL as Record<string, string>)[method] || method.toUpperCase(),
      total: Number(total.toFixed(2)),
      pct: cur.rev > 0 ? Number(((total / cur.rev) * 100).toFixed(1)) : 0,
      color: PAYMENT_COLORS[method] || "#10b981",
    }))
    .sort((a, b) => b.total - a.total);

  const prodAgg = new Map<
    string,
    { id: string; name: string; qty: number; revenue: number; profit: number }
  >();
  const lastSaleDateMap = new Map<string, Date>();

  for (const s of allSales) {
    const sDate = new Date(s.created_at);
    const items = Array.isArray(s.sale_items) ? s.sale_items : [];
    for (const it of items) {
      if (!it.product_id) continue;
      const prevDate = lastSaleDateMap.get(it.product_id);
      if (!prevDate || sDate > prevDate) lastSaleDateMap.set(it.product_id, sDate);

      if (sDate >= start && sDate <= end) {
        const lineRev = Number(it.quantity || 0) * Number(it.unit_price || 0);
        const lineCost =
          Number(it.quantity || 0) *
          resolveHistoricalUnitCost(it.cost_price, costMap.get(it.product_id));
        const existing = prodAgg.get(it.product_id) || {
          id: it.product_id,
          name: it.product_name || "Produto",
          qty: 0,
          revenue: 0,
          profit: 0,
        };
        existing.qty += Number(it.quantity || 0);
        existing.revenue += lineRev;
        existing.profit += lineRev - lineCost;
        prodAgg.set(it.product_id, existing);
      }
    }
  }

  const topProducts = Array.from(prodAgg.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 6);

  const nowMs = Date.now();
  const stagnantProducts = products
    .filter((p) => Number(p.stock || 0) > 0)
    .map((p) => {
      const lastDate = lastSaleDateMap.get(p.id);
      const days = lastDate
        ? Math.floor((nowMs - lastDate.getTime()) / (1000 * 60 * 60 * 24))
        : null;
      return {
        id: p.id,
        name: p.name,
        stock: Number(p.stock || 0),
        cost: Number(p.cost || 0),
        totalCost: Number(p.stock || 0) * Number(p.cost || 0),
        daysSinceLastSale: days,
      };
    })
    .filter((p) => p.daysSinceLastSale === null || p.daysSinceLastSale >= 15)
    .sort((a, b) => b.totalCost - a.totalCost)
    .slice(0, 6);

  const opAgg = new Map<
    string,
    { id: string; name: string; salesCount: number; revenue: number }
  >();
  for (const s of currentSales) {
    const uid = s.user_id || "operador";
    const existing = opAgg.get(uid) || {
      id: uid,
      name: profileMap.get(uid) || "Operador do Caixa",
      salesCount: 0,
      revenue: 0,
    };
    existing.salesCount += 1;
    existing.revenue += Number(s.total || 0);
    opAgg.set(uid, existing);
  }
  const operators = Array.from(opAgg.values())
    .map((o) => ({
      ...o,
      avgTicket: o.salesCount > 0 ? o.revenue / o.salesCount : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);

  const hourAgg = new Map<number, { count: number; revenue: number }>();
  for (const s of currentSales) {
    const hr = new Date(s.created_at).getHours();
    const curHr = hourAgg.get(hr) || { count: 0, revenue: 0 };
    curHr.count += 1;
    curHr.revenue += Number(s.total || 0);
    hourAgg.set(hr, curHr);
  }
  const peakHours = Array.from(hourAgg.entries())
    .map(([hr, data]) => ({
      hourLabel: `${String(hr).padStart(2, "0")}:00 às ${String((hr + 1) % 24).padStart(2, "0")}:00`,
      count: data.count,
      revenue: data.revenue,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const moves = (cashMovesRes.data || []) as Array<{ kind: string; amount: number }>;
  const sumKind = (kinds: string[]) =>
    moves.filter((m) => kinds.includes(m.kind)).reduce((acc, m) => acc + Number(m.amount || 0), 0);
  const suprimentos = sumKind(["suprimento", "in"]);
  const sangrias = sumKind(["sangria", "out"]);
  const cashRefunds = sumKind(["estorno_venda"]);
  const titleReceipts = sumKind(["recebimento_titulo"]);
  const titlePayments = sumKind(["pagamento_titulo"]);

  const cashSales = (
    (cashPaymentsRes.data || []) as Array<{
      amount: number;
      method: string | null;
      payment_method: string | null;
    }>
  )
    .filter((p) => (p.payment_method || p.method) === "dinheiro")
    .reduce((acc, p) => acc + Number(p.amount || 0), 0);

  // Movimento líquido da gaveta no período (sem saldo inicial): não é
  // faturamento — venda Pix/cartão/online não entra aqui.
  const cashInflows = cashSales + suprimentos + titleReceipts;
  const cashOutflows = sangrias + cashRefunds + titlePayments;
  const cashBalance = cashInflows - cashOutflows;

  return {
    revenue: cur.rev,
    revenueDeltaPct: calcDeltaPct(cur.rev, prev.rev),
    grossProfit: cur.profit,
    grossProfitDeltaPct: calcDeltaPct(cur.profit, prev.profit),
    marginPct,
    salesCount: cur.count,
    salesCountDelta: cur.count - prev.count,
    avgTicket: cur.ticket,
    avgTicketDeltaPct: calcDeltaPct(cur.ticket, prev.ticket),
    cashBalance,
    cashInflows,
    cashOutflows,
    chartSeries,
    paymentBreakdown,
    topProducts,
    stagnantProducts,
    operators,
    peakHours,
  };
}
