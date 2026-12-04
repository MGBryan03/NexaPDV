import { r as __toESM } from "../_runtime.mjs";
import { n as getCurrentCompanyId, r as supabase } from "./client-DFD_BGiH.mjs";
import { i as errMsg, n as brl, t as PAYMENT_LABEL } from "./format-DnxzoqY8.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { b as Link } from "../_libs/@tanstack/react-router+[...].mjs";
import { B as Receipt, D as Shield, E as ShoppingBag, It as DollarSign, T as ShoppingCart, Tt as Flame, Ut as Clock, c as Users, g as TrendingDown, h as TrendingUp, m as TriangleAlert, o as Wallet, z as RefreshCw } from "../_libs/lucide-react.mjs";
import { n as useQuery } from "../_libs/tanstack__react-query.mjs";
import { t as usePermissions } from "./usePermissions-f2j8XPXu.mjs";
import { t as Badge } from "./badge-D38b0D5K.mjs";
import { n as PageLoadingSkeleton, t as PageErrorState } from "./PageFeedback-CnFJH5BT.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/dashboard-DZq4G2gO.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var PAYMENT_COLORS = {
	pix: "#3b82f6",
	dinheiro: "#22c55e",
	debito: "#f97316",
	credito: "#eab308",
	vale_alimentacao: "#a855f7",
	vale_refeicao: "#ec4899",
	fiado: "#ef4444",
	multiplo: "#06b6d4"
};
function getPeriodBounds(period) {
	const now = /* @__PURE__ */ new Date();
	const end = new Date(now);
	const start = new Date(now);
	if (period === "today") {
		start.setHours(0, 0, 0, 0);
		const prevStart = new Date(start);
		prevStart.setDate(prevStart.getDate() - 1);
		return {
			start,
			end,
			prevStart,
			prevEnd: /* @__PURE__ */ new Date(start.getTime() - 1)
		};
	}
	if (period === "7d") {
		start.setDate(start.getDate() - 6);
		start.setHours(0, 0, 0, 0);
		const prevEnd = /* @__PURE__ */ new Date(start.getTime() - 1);
		const prevStart = new Date(prevEnd);
		prevStart.setDate(prevStart.getDate() - 6);
		prevStart.setHours(0, 0, 0, 0);
		return {
			start,
			end,
			prevStart,
			prevEnd
		};
	}
	if (period === "month") {
		start.setDate(1);
		start.setHours(0, 0, 0, 0);
		const prevEnd = /* @__PURE__ */ new Date(start.getTime() - 1);
		return {
			start,
			end,
			prevStart: new Date(prevEnd.getFullYear(), prevEnd.getMonth(), 1, 0, 0, 0, 0),
			prevEnd
		};
	}
	start.setDate(start.getDate() - 29);
	start.setHours(0, 0, 0, 0);
	const prevEnd = /* @__PURE__ */ new Date(start.getTime() - 1);
	const prevStart = new Date(prevEnd);
	prevStart.setDate(prevStart.getDate() - 29);
	prevStart.setHours(0, 0, 0, 0);
	return {
		start,
		end,
		prevStart,
		prevEnd
	};
}
function calcDeltaPct(current, previous) {
	if (previous <= 0) return current > 0 ? 100 : 0;
	return Number(((current - previous) / previous * 100).toFixed(1));
}
async function fetchDashboardMetrics(period) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { start, end, prevStart } = getPeriodBounds(period);
	const sixtyDaysAgo = /* @__PURE__ */ new Date();
	sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);
	const fetchSince = prevStart < sixtyDaysAgo ? prevStart : sixtyDaysAgo;
	const [salesRes, productsRes, profilesRes, cashMovesRes] = await Promise.all([
		supabase.from("sales").select("id, total, subtotal, discount, payment_method, status, created_at, user_id, sale_items(product_id, product_name, quantity, unit_price)").eq("company_id", companyId).eq("status", "completed").gte("created_at", fetchSince.toISOString()).order("created_at", { ascending: true }),
		supabase.from("products").select("id, name, stock, cost, price, active").eq("company_id", companyId).eq("active", true),
		supabase.from("user_profiles").select("id, full_name, email").eq("company_id", companyId),
		supabase.from("cash_movements").select("type, amount, created_at").eq("company_id", companyId).gte("created_at", start.toISOString())
	]);
	const allSales = salesRes.data || [];
	const products = productsRes.data || [];
	const profiles = profilesRes.data || [];
	const costMap = /* @__PURE__ */ new Map();
	products.forEach((p) => costMap.set(p.id, Number(p.cost || 0)));
	const profileMap = /* @__PURE__ */ new Map();
	profiles.forEach((u) => profileMap.set(u.id, u.full_name || u.email || "Operador"));
	const currentSales = allSales.filter((s) => {
		const d = new Date(s.created_at);
		return d >= start && d <= end;
	});
	const previousSales = allSales.filter((s) => {
		const d = new Date(s.created_at);
		return d >= prevStart && d < start;
	});
	function summarizeSales(list) {
		let rev = 0;
		let totalCost = 0;
		for (const s of list) {
			rev += Number(s.total || 0);
			const items = Array.isArray(s.sale_items) ? s.sale_items : [];
			for (const it of items) {
				const unitCost = costMap.get(it.product_id) ?? 0;
				totalCost += unitCost * Number(it.quantity || 0);
			}
		}
		const profit = Math.max(0, rev - totalCost);
		const count = list.length;
		const ticket = count > 0 ? rev / count : 0;
		return {
			rev,
			profit,
			count,
			ticket
		};
	}
	const cur = summarizeSales(currentSales);
	const prev = summarizeSales(previousSales);
	const marginPct = cur.rev > 0 ? Number((cur.profit / cur.rev * 100).toFixed(1)) : 0;
	const dayNames = [
		"Dom",
		"Seg",
		"Ter",
		"Qua",
		"Qui",
		"Sex",
		"Sáb"
	];
	const chartSeries = [];
	if (period === "today") for (let h = 8; h <= 23; h += 2) {
		const bucketSales = currentSales.filter((s) => {
			const hr = new Date(s.created_at).getHours();
			return hr >= h && hr < h + 2;
		});
		const val = bucketSales.reduce((acc, s) => acc + Number(s.total || 0), 0);
		chartSeries.push({
			label: `${String(h).padStart(2, "0")}h`,
			fullLabel: `${String(h).padStart(2, "0")}:00 - ${String(h + 2).padStart(2, "0")}:00`,
			value: Number(val.toFixed(2)),
			count: bucketSales.length
		});
	}
	else {
		const daysCount = period === "7d" ? 7 : period === "month" ? (/* @__PURE__ */ new Date()).getDate() : 14;
		for (let i = daysCount - 1; i >= 0; i--) {
			const d = /* @__PURE__ */ new Date();
			d.setDate(d.getDate() - i);
			const y = d.getFullYear();
			const m = d.getMonth();
			const day = d.getDate();
			const daySales = currentSales.filter((s) => {
				const sd = new Date(s.created_at);
				return sd.getFullYear() === y && sd.getMonth() === m && sd.getDate() === day;
			});
			const val = daySales.reduce((acc, s) => acc + Number(s.total || 0), 0);
			const shortLabel = period === "7d" ? dayNames[d.getDay()] : `${String(day).padStart(2, "0")}/${String(m + 1).padStart(2, "0")}`;
			chartSeries.push({
				label: shortLabel,
				fullLabel: `${dayNames[d.getDay()]}, ${String(day).padStart(2, "0")}/${String(m + 1).padStart(2, "0")}`,
				value: Number(val.toFixed(2)),
				count: daySales.length
			});
		}
	}
	const payMap = /* @__PURE__ */ new Map();
	for (const s of currentSales) {
		const m = s.payment_method || "dinheiro";
		payMap.set(m, (payMap.get(m) || 0) + Number(s.total || 0));
	}
	const paymentBreakdown = Array.from(payMap.entries()).map(([method, total]) => ({
		method,
		label: PAYMENT_LABEL[method] || method.toUpperCase(),
		total: Number(total.toFixed(2)),
		pct: cur.rev > 0 ? Number((total / cur.rev * 100).toFixed(1)) : 0,
		color: PAYMENT_COLORS[method] || "#10b981"
	})).sort((a, b) => b.total - a.total);
	const prodAgg = /* @__PURE__ */ new Map();
	const lastSaleDateMap = /* @__PURE__ */ new Map();
	for (const s of allSales) {
		const sDate = new Date(s.created_at);
		const items = Array.isArray(s.sale_items) ? s.sale_items : [];
		for (const it of items) {
			if (!it.product_id) continue;
			const prevDate = lastSaleDateMap.get(it.product_id);
			if (!prevDate || sDate > prevDate) lastSaleDateMap.set(it.product_id, sDate);
			if (sDate >= start && sDate <= end) {
				const lineRev = Number(it.quantity || 0) * Number(it.unit_price || 0);
				const lineCost = Number(it.quantity || 0) * (costMap.get(it.product_id) ?? 0);
				const existing = prodAgg.get(it.product_id) || {
					id: it.product_id,
					name: it.product_name || "Produto",
					qty: 0,
					revenue: 0,
					profit: 0
				};
				existing.qty += Number(it.quantity || 0);
				existing.revenue += lineRev;
				existing.profit += Math.max(0, lineRev - lineCost);
				prodAgg.set(it.product_id, existing);
			}
		}
	}
	const topProducts = Array.from(prodAgg.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 6);
	const nowMs = Date.now();
	const stagnantProducts = products.filter((p) => Number(p.stock || 0) > 0).map((p) => {
		const lastDate = lastSaleDateMap.get(p.id);
		const days = lastDate ? Math.floor((nowMs - lastDate.getTime()) / 864e5) : null;
		return {
			id: p.id,
			name: p.name,
			stock: Number(p.stock || 0),
			cost: Number(p.cost || 0),
			totalCost: Number(p.stock || 0) * Number(p.cost || 0),
			daysSinceLastSale: days
		};
	}).filter((p) => p.daysSinceLastSale === null || p.daysSinceLastSale >= 15).sort((a, b) => b.totalCost - a.totalCost).slice(0, 6);
	const opAgg = /* @__PURE__ */ new Map();
	for (const s of currentSales) {
		const uid = s.user_id || "operador";
		const existing = opAgg.get(uid) || {
			id: uid,
			name: profileMap.get(uid) || "Operador do Caixa",
			salesCount: 0,
			revenue: 0
		};
		existing.salesCount += 1;
		existing.revenue += Number(s.total || 0);
		opAgg.set(uid, existing);
	}
	const operators = Array.from(opAgg.values()).map((o) => ({
		...o,
		avgTicket: o.salesCount > 0 ? o.revenue / o.salesCount : 0
	})).sort((a, b) => b.revenue - a.revenue);
	const hourAgg = /* @__PURE__ */ new Map();
	for (const s of currentSales) {
		const hr = new Date(s.created_at).getHours();
		const curHr = hourAgg.get(hr) || {
			count: 0,
			revenue: 0
		};
		curHr.count += 1;
		curHr.revenue += Number(s.total || 0);
		hourAgg.set(hr, curHr);
	}
	const peakHours = Array.from(hourAgg.entries()).map(([hr, data]) => ({
		hourLabel: `${String(hr).padStart(2, "0")}:00 às ${String((hr + 1) % 24).padStart(2, "0")}:00`,
		count: data.count,
		revenue: data.revenue
	})).sort((a, b) => b.count - a.count).slice(0, 5);
	const moves = cashMovesRes.data || [];
	const suprimentos = moves.filter((m) => m.type === "suprimento" || m.type === "in").reduce((acc, m) => acc + Number(m.amount || 0), 0);
	const sangrias = moves.filter((m) => m.type === "sangria" || m.type === "out").reduce((acc, m) => acc + Number(m.amount || 0), 0);
	const cashInflows = cur.rev + suprimentos;
	const cashOutflows = sangrias;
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
		peakHours
	};
}
function RevenueBarChart({ title, series }) {
	const [hoveredIndex, setHoveredIndex] = (0, import_react.useState)(null);
	const maxRaw = Math.max(...series.map((s) => s.value), 10);
	const step = Math.ceil(maxRaw / 4 / 10) * 10 || 25;
	const maxAxis = step * 4;
	const yTicks = [
		maxAxis,
		step * 3,
		step * 2,
		step,
		0
	];
	function formatCompact(v) {
		if (v === 0) return "R$ 0";
		if (v >= 1e3) return `R$ ${(v / 1e3).toFixed(1).replace(".", ",")} mil`;
		return brl(v);
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "rounded-2xl border bg-card p-5 shadow-xs",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-5 flex items-center justify-between",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
				className: "text-base font-bold tracking-tight",
				children: title
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
				className: "text-xs text-muted-foreground",
				children: "Toque ou passe o cursor nas barras"
			})]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "relative flex h-64 gap-3",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "flex flex-col justify-between pb-6 text-right text-[11px] text-muted-foreground shrink-0",
				children: yTicks.map((tick, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: formatCompact(tick) }, idx))
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "relative flex-1 flex flex-col justify-end",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "pointer-events-none absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between",
					children: yTicks.map((_, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "border-b border-border/40 w-full" }, idx))
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "relative z-10 flex h-full items-end gap-2 sm:gap-3 pb-6 pt-2",
					children: series.map((point, idx) => {
						const heightPct = maxAxis > 0 ? Math.min(100, point.value / maxAxis * 100) : 0;
						const isHovered = hoveredIndex === idx;
						return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							onMouseEnter: () => setHoveredIndex(idx),
							onMouseLeave: () => setHoveredIndex(null),
							onClick: () => setHoveredIndex(isHovered ? null : idx),
							className: "group relative flex h-full flex-1 flex-col items-center justify-end cursor-pointer",
							children: [
								isHovered && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "absolute -top-14 z-20 min-w-[132px] rounded-xl border bg-popover px-3 py-2 text-xs shadow-lg pointer-events-none whitespace-nowrap",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "font-semibold text-foreground",
											children: point.fullLabel
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "mt-0.5 flex items-center gap-1.5 text-muted-foreground",
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "h-2 w-2 rounded-full bg-blue-500 inline-block" }),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Faturamento" }),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													className: "font-bold text-foreground",
													children: brl(point.value)
												})
											]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "text-[10px] text-muted-foreground",
											children: [point.count, " venda(s)"]
										})
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									style: { height: `${Math.max(heightPct, point.value > 0 ? 4 : 1.5)}%` },
									className: `w-full max-w-[54px] rounded-t-lg transition-all duration-200 ${point.value > 0 ? isHovered ? "bg-blue-400 shadow-md" : "bg-gradient-to-t from-blue-600 to-blue-400" : "bg-muted"}`
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: `absolute -bottom-6 text-[11px] font-medium truncate max-w-full ${isHovered ? "text-primary font-bold" : "text-muted-foreground"}`,
									children: point.label
								})
							]
						}, `${point.label}-${idx}`);
					})
				})]
			})]
		})]
	});
}
function PaymentDonutChart({ items }) {
	const [activeIdx, setActiveIdx] = (0, import_react.useState)(null);
	const grandTotal = items.reduce((acc, i) => acc + i.total, 0);
	const radius = 64;
	const circumference = 2 * Math.PI * radius;
	let cumulativePct = 0;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "rounded-2xl border bg-card p-5 shadow-xs flex flex-col justify-between",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "mb-3 flex items-center justify-between",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
				className: "text-base font-bold tracking-tight",
				children: "Vendas por forma de pagamento"
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
				className: "text-xs font-semibold text-muted-foreground",
				children: ["Total: ", brl(grandTotal)]
			})]
		}), items.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "flex h-52 items-center justify-center text-sm text-muted-foreground",
			children: "Nenhuma venda registrada neste período."
		}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "relative mx-auto my-2 flex h-48 w-48 items-center justify-center",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("svg", {
				viewBox: "0 0 180 180",
				className: "h-full w-full -rotate-90",
				children: items.map((slice, idx) => {
					const sliceLength = slice.pct / 100 * circumference;
					const dashArray = `${Math.max(0, sliceLength - 2)} ${circumference}`;
					const dashOffset = -(cumulativePct / 100 * circumference);
					cumulativePct += slice.pct;
					const isSelected = activeIdx === idx;
					return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("circle", {
						cx: "90",
						cy: "90",
						r: radius,
						fill: "transparent",
						stroke: slice.color,
						strokeWidth: isSelected ? 32 : 28,
						strokeDasharray: dashArray,
						strokeDashoffset: dashOffset,
						onMouseEnter: () => setActiveIdx(idx),
						onMouseLeave: () => setActiveIdx(null),
						onClick: () => setActiveIdx(isSelected ? null : idx),
						className: "cursor-pointer transition-all duration-200"
					}, slice.method);
				})
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-6",
				children: activeIdx !== null && items[activeIdx] ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-[11px] font-semibold text-muted-foreground truncate max-w-full",
						children: items[activeIdx].label
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "text-sm font-bold",
						children: brl(items[activeIdx].total)
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "text-[11px] font-bold text-primary",
						children: [items[activeIdx].pct, "%"]
					})
				] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: "text-[11px] text-muted-foreground",
					children: "Receita"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
					className: "text-sm font-bold",
					children: brl(grandTotal)
				})] })
			})]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-2",
			children: items.map((slice, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
				type: "button",
				onMouseEnter: () => setActiveIdx(idx),
				onMouseLeave: () => setActiveIdx(null),
				onClick: () => setActiveIdx(activeIdx === idx ? null : idx),
				className: "inline-flex items-center gap-1.5 text-xs font-medium hover:opacity-80 cursor-pointer",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "h-2.5 w-2.5 rounded-full shrink-0",
						style: { backgroundColor: slice.color }
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: slice.label }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "text-muted-foreground",
						children: [
							"(",
							slice.pct,
							"%)"
						]
					})
				]
			}, slice.method))
		})] })]
	});
}
var PERIOD_OPTIONS = [
	{
		id: "today",
		label: "Hoje",
		compareLabel: "vs. ontem"
	},
	{
		id: "7d",
		label: "7 Dias",
		compareLabel: "vs. 7 dias ant."
	},
	{
		id: "30d",
		label: "30 Dias",
		compareLabel: "vs. 30 dias ant."
	},
	{
		id: "month",
		label: "Mês Atual",
		compareLabel: "vs. mês ant."
	}
];
function DeltaBadge({ value, suffix = "%", isCount = false }) {
	const positive = value >= 0;
	const formatted = isCount ? `${positive ? "+" : ""}${value} vendas` : `${positive ? "+" : ""}${value.toFixed(1).replace(".", ",")}${suffix}`;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
		className: `inline-flex items-center gap-1 text-xs font-semibold ${positive ? "text-emerald-500" : "text-rose-500"}`,
		children: [positive ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(TrendingUp, { className: "h-3.5 w-3.5" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(TrendingDown, { className: "h-3.5 w-3.5" }), formatted]
	});
}
function AdminDashboardPage() {
	const [period, setPeriod] = (0, import_react.useState)("7d");
	const { permissions, canViewCosts, canConfigureCompany, closeCashMode, isLoading: loadingPerms } = usePermissions();
	const canAccessDashboard = canViewCosts || canConfigureCompany || closeCashMode !== "none";
	const { data: metrics, isLoading, isError, error, refetch, isFetching } = useQuery({
		queryKey: ["admin-dashboard", period],
		queryFn: () => fetchDashboardMetrics(period),
		enabled: canAccessDashboard
	});
	if (loadingPerms) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageLoadingSkeleton, {
		rows: 4,
		cards: 4
	});
	if (!canAccessDashboard) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "flex h-[70vh] flex-col items-center justify-center gap-3 text-center p-6",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Shield, { className: "h-12 w-12 text-destructive" }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
				className: "text-2xl font-bold uppercase",
				children: "Acesso Restrito à Gestão"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "text-sm text-muted-foreground max-w-md",
				children: [
					"Seu cargo (",
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "font-semibold text-foreground",
						children: permissions?.role_name || "Operador"
					}),
					") não possui permissão para visualizar indicadores financeiros e lucros."
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
				asChild: true,
				className: "mt-2",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
					to: "/pdv",
					children: "Voltar ao Ponto de Venda"
				})
			})
		]
	});
	if (isLoading) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageLoadingSkeleton, {
		rows: 5,
		cards: 4
	});
	if (isError || !metrics) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageErrorState, {
		title: "Erro ao carregar o Dashboard",
		message: errMsg(error),
		onRetry: () => refetch()
	});
	const currentPeriodMeta = PERIOD_OPTIONS.find((p) => p.id === period) || PERIOD_OPTIONS[1];
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mx-auto max-w-7xl space-y-6 nexa-animate-in",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "text-2xl font-bold tracking-tight sm:text-3xl",
					children: "Visão geral do estabelecimento"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
					className: "text-xs text-muted-foreground sm:text-sm",
					children: [
						"Indicadores reais de faturamento, margem, estoque e operação (",
						currentPeriodMeta.compareLabel,
						")"
					]
				})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap items-center gap-2",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "inline-flex rounded-xl border bg-card p-1",
							children: PERIOD_OPTIONS.map((opt) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => setPeriod(opt.id),
								className: `rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${period === opt.id ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`,
								children: opt.label
							}, opt.id))
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							type: "button",
							variant: "outline",
							size: "sm",
							onClick: () => refetch(),
							disabled: isFetching,
							title: "Atualizar indicadores",
							className: "h-9",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(RefreshCw, { className: `h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}` })
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							asChild: true,
							size: "sm",
							className: "h-9 font-semibold",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
								to: "/pdv",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShoppingCart, { className: "h-4 w-4 mr-1.5" }), "Abrir PDV"]
							})
						})
					]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-5 shadow-xs",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between text-xs font-medium text-muted-foreground",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Faturamento" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DollarSign, { className: "h-4 w-4 text-blue-500" })]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "mt-2 text-2xl font-bold tracking-tight sm:text-3xl",
								children: brl(metrics.revenue)
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "mt-1.5 flex items-center gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DeltaBadge, { value: metrics.revenueDeltaPct }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "text-[11px] text-muted-foreground",
									children: currentPeriodMeta.compareLabel
								})]
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-5 shadow-xs",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between text-xs font-medium text-muted-foreground",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Lucro bruto" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
									variant: "secondary",
									className: "text-[11px] font-bold",
									children: [
										"Margem ",
										metrics.marginPct.toFixed(1).replace(".", ","),
										"%"
									]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "mt-2 text-2xl font-bold tracking-tight sm:text-3xl",
								children: brl(metrics.grossProfit)
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "mt-1.5 flex items-center gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DeltaBadge, { value: metrics.grossProfitDeltaPct }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "text-[11px] text-muted-foreground",
									children: currentPeriodMeta.compareLabel
								})]
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-5 shadow-xs",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between text-xs font-medium text-muted-foreground",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Vendas realizadas" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShoppingBag, { className: "h-4 w-4 text-emerald-500" })]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "mt-2 text-2xl font-bold tracking-tight sm:text-3xl",
								children: metrics.salesCount
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "mt-1.5 flex items-center gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DeltaBadge, {
									value: metrics.salesCountDelta,
									isCount: true
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "text-[11px] text-muted-foreground",
									children: currentPeriodMeta.compareLabel
								})]
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-5 shadow-xs",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between text-xs font-medium text-muted-foreground",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Ticket médio" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Receipt, { className: "h-4 w-4 text-amber-500" })]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "mt-2 text-2xl font-bold tracking-tight sm:text-3xl",
								children: brl(metrics.avgTicket)
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "mt-1.5 flex items-center gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DeltaBadge, { value: metrics.avgTicketDeltaPct }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "text-[11px] text-muted-foreground",
									children: currentPeriodMeta.compareLabel
								})]
							})
						]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid grid-cols-1 gap-4 lg:grid-cols-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "lg:col-span-2",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(RevenueBarChart, {
						title: period === "today" ? "Faturamento por faixa de horário" : "Faturamento no período",
						series: metrics.chartSeries
					})
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PaymentDonutChart, { items: metrics.paymentBreakdown }) })]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid grid-cols-1 gap-3.5 sm:grid-cols-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-4 flex items-center justify-between",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-xs text-muted-foreground",
							children: "Entradas no Período"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-lg font-bold text-emerald-500 mt-0.5",
							children: brl(metrics.cashInflows)
						})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Wallet, { className: "h-5 w-5 text-emerald-500" })]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-4 flex items-center justify-between",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-xs text-muted-foreground",
							children: "Saídas / Sangrias"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-lg font-bold text-rose-500 mt-0.5",
							children: brl(metrics.cashOutflows)
						})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Wallet, { className: "h-5 w-5 text-rose-500" })]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-4 flex items-center justify-between",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-xs text-muted-foreground",
							children: "Saldo Líquido Operacional"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-lg font-bold text-primary mt-0.5",
							children: brl(metrics.cashBalance)
						})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Wallet, { className: "h-5 w-5 text-primary" })]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid grid-cols-1 gap-4 lg:grid-cols-2",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-5 shadow-xs",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "mb-3 flex items-center justify-between",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h3", {
								className: "text-base font-bold flex items-center gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Flame, { className: "h-4 w-4 text-orange-500" }), "Produtos mais vendidos"]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-xs text-muted-foreground",
								children: "Por faturamento"
							})]
						}), metrics.topProducts.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "py-6 text-center text-xs text-muted-foreground",
							children: "Sem vendas no período selecionado."
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "divide-y",
							children: metrics.topProducts.map((p, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between py-2.5 text-sm",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "min-w-0 pr-3",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "font-semibold truncate",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "text-muted-foreground mr-1.5",
											children: ["#", idx + 1]
										}), p.name]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-xs text-muted-foreground",
										children: [
											p.qty,
											" un. vendidas · Lucro est. ",
											brl(p.profit)
										]
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "font-bold text-primary shrink-0",
									children: brl(p.revenue)
								})]
							}, p.id))
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-5 shadow-xs",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "mb-3 flex items-center justify-between",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h3", {
								className: "text-base font-bold flex items-center gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TriangleAlert, { className: "h-4 w-4 text-amber-500" }), "Estoque parado (15+ dias sem venda)"]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-xs text-muted-foreground",
								children: "Capital imobilizado"
							})]
						}), metrics.stagnantProducts.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "py-6 text-center text-xs text-muted-foreground",
							children: "Ótimo! Nenhum produto com estoque parado há mais de 15 dias."
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "divide-y",
							children: metrics.stagnantProducts.map((p) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between py-2.5 text-sm",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "min-w-0 pr-3",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "font-semibold truncate",
										children: p.name
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-xs text-muted-foreground",
										children: [
											p.stock,
											" un. em estoque ·",
											" ",
											p.daysSinceLastSale === null ? "Sem vendas registradas" : `Última saída há ${p.daysSinceLastSale}d`
										]
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "text-right shrink-0",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "font-bold text-amber-500",
										children: brl(p.totalCost)
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-[10px] text-muted-foreground",
										children: "custo parado"
									})]
								})]
							}, p.id))
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-5 shadow-xs",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "mb-3 flex items-center justify-between",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h3", {
								className: "text-base font-bold flex items-center gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Users, { className: "h-4 w-4 text-blue-500" }), "Desempenho dos operadores"]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-xs text-muted-foreground",
								children: "Ranking por receita"
							})]
						}), metrics.operators.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "py-6 text-center text-xs text-muted-foreground",
							children: "Nenhuma venda registrada no período."
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "divide-y",
							children: metrics.operators.map((op) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between py-2.5 text-sm",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "min-w-0 pr-3",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "font-semibold truncate",
										children: op.name
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-xs text-muted-foreground",
										children: [
											op.salesCount,
											" venda(s) · Ticket médio ",
											brl(op.avgTicket)
										]
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "font-bold shrink-0",
									children: brl(op.revenue)
								})]
							}, op.id))
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-5 shadow-xs",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "mb-3 flex items-center justify-between",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h3", {
								className: "text-base font-bold flex items-center gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Clock, { className: "h-4 w-4 text-emerald-500" }), "Horários de pico"]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-xs text-muted-foreground",
								children: "Maior fluxo de clientes"
							})]
						}), metrics.peakHours.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "py-6 text-center text-xs text-muted-foreground",
							children: "Sem movimento registrado no período."
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "divide-y",
							children: metrics.peakHours.map((slot, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between py-2.5 text-sm",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
										variant: idx === 0 ? "default" : "secondary",
										className: "font-mono text-xs",
										children: slot.hourLabel
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: "text-xs text-muted-foreground",
										children: [slot.count, " venda(s)"]
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "font-bold text-emerald-500",
									children: brl(slot.revenue)
								})]
							}, slot.hourLabel))
						})]
					})
				]
			})
		]
	});
}
//#endregion
export { AdminDashboardPage as component };
