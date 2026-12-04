import { r as __toESM } from "../_runtime.mjs";
import { n as getCurrentCompanyId, r as supabase } from "./client-DFD_BGiH.mjs";
import { i as errMsg, n as brl, r as dateTime, t as PAYMENT_LABEL } from "./format-DnxzoqY8.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { t as Input } from "./input-DUWl3pXP.mjs";
import { D as Shield, Dt as FileSpreadsheet, Et as FileText, Ft as Download, N as Search, an as ChartNoAxesColumn, en as ChevronRight, tn as ChevronLeft } from "../_libs/lucide-react.mjs";
import { n as useQuery } from "../_libs/tanstack__react-query.mjs";
import { t as usePermissions } from "./usePermissions-f2j8XPXu.mjs";
import { n as PageLoadingSkeleton, t as PageErrorState } from "./PageFeedback-CnFJH5BT.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/relatorios-XsM1e3_d.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var REPORT_CATALOG = [
	{
		id: "vendas",
		title: "Vendas",
		description: "Faturamento por período"
	},
	{
		id: "financeiro",
		title: "Financeiro",
		description: "Receitas e despesas",
		requiresCostPermission: true
	},
	{
		id: "lucratividade",
		title: "Lucratividade",
		description: "Lucro por produto e categoria",
		requiresCostPermission: true
	},
	{
		id: "estoque",
		title: "Estoque",
		description: "Quantidades e valores armazenados"
	},
	{
		id: "cancelamentos",
		title: "Cancelamentos",
		description: "Vendas estornadas e responsáveis"
	},
	{
		id: "operadores",
		title: "Operadores",
		description: "Desempenho dos funcionários"
	},
	{
		id: "caixa",
		title: "Caixa",
		description: "Aberturas, fechamentos e diferenças"
	},
	{
		id: "perdas",
		title: "Perdas",
		description: "Produtos vencidos e avariados"
	},
	{
		id: "clientes",
		title: "Clientes",
		description: "Frequência e histórico de compras"
	},
	{
		id: "pagamentos",
		title: "Pagamentos",
		description: "Totais por modalidade"
	},
	{
		id: "compras",
		title: "Compras",
		description: "Fornecedores e reposições"
	}
];
function toIsoRange(startDate, endDate) {
	const start = /* @__PURE__ */ new Date(`${startDate}T00:00:00`);
	const end = /* @__PURE__ */ new Date(`${endDate}T23:59:59.999`);
	return {
		startIso: start.toISOString(),
		endIso: end.toISOString()
	};
}
async function fetchSmartReport(type, startDate, endDate, canViewCosts) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { startIso, endIso } = toIsoRange(startDate, endDate);
	const meta = REPORT_CATALOG.find((r) => r.id === type);
	if (type === "vendas") {
		const { data, error } = await supabase.from("sales").select("id, number, created_at, total, discount, payment_method, customer_name, status").eq("company_id", companyId).eq("status", "completed").gte("created_at", startIso).lte("created_at", endIso).order("created_at", { ascending: false });
		if (error) throw error;
		const list = data || [];
		const totalRev = list.reduce((a, s) => a + Number(s.total || 0), 0);
		const totalDisc = list.reduce((a, s) => a + Number(s.discount || 0), 0);
		return {
			title: meta.title,
			description: meta.description,
			summary: [
				{
					label: "Total Faturado",
					value: brl(totalRev)
				},
				{
					label: "Qtd. Vendas",
					value: String(list.length)
				},
				{
					label: "Ticket Médio",
					value: brl(list.length ? totalRev / list.length : 0)
				},
				{
					label: "Descontos Concedidos",
					value: brl(totalDisc)
				}
			],
			columns: [
				{
					key: "numero",
					label: "Cupom"
				},
				{
					key: "data",
					label: "Data / Hora"
				},
				{
					key: "cliente",
					label: "Cliente"
				},
				{
					key: "pagamento",
					label: "Pagamento"
				},
				{
					key: "desconto",
					label: "Desconto"
				},
				{
					key: "total",
					label: "Total"
				}
			],
			rows: list.map((s) => ({
				numero: `#${s.number ?? "-"}`,
				data: dateTime(s.created_at),
				cliente: s.customer_name || "Consumidor Final",
				pagamento: PAYMENT_LABEL[s.payment_method] || s.payment_method,
				desconto: brl(s.discount || 0),
				total: brl(s.total || 0)
			}))
		};
	}
	if (type === "financeiro") {
		const [salesRes, movesRes] = await Promise.all([supabase.from("sales").select("number, created_at, total, payment_method").eq("company_id", companyId).eq("status", "completed").gte("created_at", startIso).lte("created_at", endIso), supabase.from("cash_movements").select("type, amount, reason, created_at").eq("company_id", companyId).gte("created_at", startIso).lte("created_at", endIso)]);
		const entries = [];
		for (const s of salesRes.data || []) entries.push({
			dateRaw: s.created_at,
			data: dateTime(s.created_at),
			tipo: "Receita (Venda)",
			descricao: `Venda #${s.number ?? "-"} (${PAYMENT_LABEL[s.payment_method] || s.payment_method})`,
			valorNum: Number(s.total || 0),
			valor: brl(s.total || 0)
		});
		for (const m of movesRes.data || []) {
			const isOut = m.type === "sangria" || m.type === "out";
			const amt = Number(m.amount || 0);
			entries.push({
				dateRaw: m.created_at,
				data: dateTime(m.created_at),
				tipo: isOut ? "Despesa / Sangria" : "Receita / Suprimento",
				descricao: m.reason || (isOut ? "Sangria de caixa" : "Suprimento de caixa"),
				valorNum: isOut ? -amt : amt,
				valor: `${isOut ? "- " : "+ "}${brl(amt)}`
			});
		}
		entries.sort((a, b) => new Date(b.dateRaw).getTime() - new Date(a.dateRaw).getTime());
		const receitas = entries.filter((e) => e.valorNum > 0).reduce((a, b) => a + b.valorNum, 0);
		const despesas = entries.filter((e) => e.valorNum < 0).reduce((a, b) => a + Math.abs(b.valorNum), 0);
		return {
			title: meta.title,
			description: meta.description,
			summary: [
				{
					label: "Total Receitas",
					value: brl(receitas)
				},
				{
					label: "Total Despesas / Saídas",
					value: brl(despesas)
				},
				{
					label: "Saldo Líquido",
					value: brl(receitas - despesas)
				}
			],
			columns: [
				{
					key: "data",
					label: "Data / Hora"
				},
				{
					key: "tipo",
					label: "Tipo"
				},
				{
					key: "descricao",
					label: "Descrição"
				},
				{
					key: "valor",
					label: "Valor"
				}
			],
			rows: entries.map(({ data, tipo, descricao, valor }) => ({
				data,
				tipo,
				descricao,
				valor
			}))
		};
	}
	if (type === "lucratividade") {
		const [salesRes, prodsRes] = await Promise.all([supabase.from("sales").select("id, created_at, sale_items(product_id, product_name, quantity, unit_price)").eq("company_id", companyId).eq("status", "completed").gte("created_at", startIso).lte("created_at", endIso), supabase.from("products").select("id, name, category, cost").eq("company_id", companyId)]);
		const prodMap = /* @__PURE__ */ new Map();
		(prodsRes.data || []).forEach((p) => prodMap.set(p.id, {
			category: p.category || "Geral",
			cost: Number(p.cost || 0)
		}));
		const agg = /* @__PURE__ */ new Map();
		for (const s of salesRes.data || []) {
			const items = Array.isArray(s.sale_items) ? s.sale_items : [];
			for (const it of items) {
				const info = prodMap.get(it.product_id) || {
					category: "Geral",
					cost: 0
				};
				const q = Number(it.quantity || 0);
				const r = q * Number(it.unit_price || 0);
				const c = q * info.cost;
				const cur = agg.get(it.product_id) || {
					produto: it.product_name,
					categoria: info.category,
					qtd: 0,
					receita: 0,
					custo: 0
				};
				cur.qtd += q;
				cur.receita += r;
				cur.custo += c;
				agg.set(it.product_id, cur);
			}
		}
		const list = Array.from(agg.values()).sort((a, b) => b.receita - b.custo - (a.receita - a.custo));
		const totRec = list.reduce((a, b) => a + b.receita, 0);
		const totCus = list.reduce((a, b) => a + b.custo, 0);
		const totLuc = totRec - totCus;
		return {
			title: meta.title,
			description: meta.description,
			summary: [
				{
					label: "Receita Bruta",
					value: brl(totRec)
				},
				{
					label: "Custo Mercadorias",
					value: canViewCosts ? brl(totCus) : "Restrito"
				},
				{
					label: "Lucro Bruto",
					value: canViewCosts ? brl(totLuc) : "Restrito"
				},
				{
					label: "Margem Média",
					value: canViewCosts && totRec > 0 ? `${(totLuc / totRec * 100).toFixed(1)}%` : "—"
				}
			],
			columns: [
				{
					key: "produto",
					label: "Produto"
				},
				{
					key: "categoria",
					label: "Categoria"
				},
				{
					key: "qtd",
					label: "Qtd. Vendida"
				},
				{
					key: "receita",
					label: "Faturamento"
				},
				{
					key: "custo",
					label: "Custo Total"
				},
				{
					key: "lucro",
					label: "Lucro Bruto"
				},
				{
					key: "margem",
					label: "Margem %"
				}
			],
			rows: list.map((i) => {
				const luc = i.receita - i.custo;
				const marg = i.receita > 0 ? (luc / i.receita * 100).toFixed(1) + "%" : "0%";
				return {
					produto: i.produto,
					categoria: i.categoria,
					qtd: i.qtd,
					receita: brl(i.receita),
					custo: canViewCosts ? brl(i.custo) : "***",
					lucro: canViewCosts ? brl(luc) : "***",
					margem: canViewCosts ? marg : "***"
				};
			})
		};
	}
	if (type === "estoque") {
		const { data, error } = await supabase.from("products").select("name, category, sku, stock, min_stock, cost, price, active").eq("company_id", companyId).eq("active", true).order("name", { ascending: true });
		if (error) throw error;
		const list = data || [];
		const totalItems = list.reduce((a, p) => a + Number(p.stock || 0), 0);
		const totalCostVal = list.reduce((a, p) => a + Number(p.stock || 0) * Number(p.cost || 0), 0);
		const totalSaleVal = list.reduce((a, p) => a + Number(p.stock || 0) * Number(p.price || 0), 0);
		return {
			title: meta.title,
			description: meta.description,
			summary: [
				{
					label: "SKUs Ativos",
					value: String(list.length)
				},
				{
					label: "Unidades em Estoque",
					value: String(totalItems)
				},
				{
					label: "Valor a Custo",
					value: canViewCosts ? brl(totalCostVal) : "Restrito"
				},
				{
					label: "Potencial de Venda",
					value: brl(totalSaleVal)
				}
			],
			columns: [
				{
					key: "produto",
					label: "Produto"
				},
				{
					key: "categoria",
					label: "Categoria"
				},
				{
					key: "estoque",
					label: "Estoque Atual"
				},
				{
					key: "minimo",
					label: "Mínimo"
				},
				{
					key: "valorCusto",
					label: "Total Custo"
				},
				{
					key: "valorVenda",
					label: "Total Venda"
				}
			],
			rows: list.map((p) => ({
				produto: p.name,
				categoria: p.category || "Geral",
				estoque: Number(p.stock || 0),
				minimo: Number(p.min_stock || 0),
				valorCusto: canViewCosts ? brl(Number(p.stock || 0) * Number(p.cost || 0)) : "***",
				valorVenda: brl(Number(p.stock || 0) * Number(p.price || 0))
			}))
		};
	}
	if (type === "cancelamentos") {
		const [salesRes, profRes] = await Promise.all([supabase.from("sales").select("number, created_at, total, payment_method, user_id, cancel_reason").eq("company_id", companyId).eq("status", "cancelled").gte("created_at", startIso).lte("created_at", endIso).order("created_at", { ascending: false }), supabase.from("user_profiles").select("id, full_name, email").eq("company_id", companyId)]);
		const uMap = /* @__PURE__ */ new Map();
		(profRes.data || []).forEach((u) => uMap.set(u.id, u.full_name || u.email || "Operador"));
		const list = salesRes.data || [];
		const totalEstornado = list.reduce((a, s) => a + Number(s.total || 0), 0);
		return {
			title: meta.title,
			description: meta.description,
			summary: [{
				label: "Vendas Estornadas",
				value: String(list.length)
			}, {
				label: "Valor Total Estornado",
				value: brl(totalEstornado)
			}],
			columns: [
				{
					key: "cupom",
					label: "Cupom"
				},
				{
					key: "data",
					label: "Data / Hora"
				},
				{
					key: "responsavel",
					label: "Operador / Responsável"
				},
				{
					key: "motivo",
					label: "Motivo"
				},
				{
					key: "valor",
					label: "Valor Estornado"
				}
			],
			rows: list.map((s) => ({
				cupom: `#${s.number ?? "-"}`,
				data: dateTime(s.created_at),
				responsavel: uMap.get(s.user_id) || "Operador",
				motivo: s.cancel_reason || "Estorno autorizado",
				valor: brl(s.total || 0)
			}))
		};
	}
	if (type === "operadores") {
		const [salesRes, profRes] = await Promise.all([supabase.from("sales").select("total, user_id").eq("company_id", companyId).eq("status", "completed").gte("created_at", startIso).lte("created_at", endIso), supabase.from("user_profiles").select("id, full_name, email").eq("company_id", companyId)]);
		const uMap = /* @__PURE__ */ new Map();
		(profRes.data || []).forEach((u) => uMap.set(u.id, u.full_name || u.email || "Operador"));
		const agg = /* @__PURE__ */ new Map();
		for (const s of salesRes.data || []) {
			const uid = s.user_id || "operador";
			const cur = agg.get(uid) || {
				nome: uMap.get(uid) || "Operador do Caixa",
				qtd: 0,
				total: 0
			};
			cur.qtd += 1;
			cur.total += Number(s.total || 0);
			agg.set(uid, cur);
		}
		const list = Array.from(agg.values()).sort((a, b) => b.total - a.total);
		const totalGeral = list.reduce((a, b) => a + b.total, 0);
		return {
			title: meta.title,
			description: meta.description,
			summary: [{
				label: "Operadores Ativos",
				value: String(list.length)
			}, {
				label: "Faturamento Total",
				value: brl(totalGeral)
			}],
			columns: [
				{
					key: "operador",
					label: "Operador"
				},
				{
					key: "vendas",
					label: "Qtd. Vendas"
				},
				{
					key: "ticket",
					label: "Ticket Médio"
				},
				{
					key: "total",
					label: "Total Vendido"
				}
			],
			rows: list.map((o) => ({
				operador: o.nome,
				vendas: o.qtd,
				ticket: brl(o.qtd ? o.total / o.qtd : 0),
				total: brl(o.total)
			}))
		};
	}
	if (type === "caixa") {
		const { data, error } = await supabase.from("cash_sessions").select("*").eq("company_id", companyId).gte("opened_at", startIso).lte("opened_at", endIso).order("opened_at", { ascending: false });
		if (error) throw error;
		const list = data || [];
		const totalDiff = list.reduce((a, c) => a + Number(c.difference ?? 0), 0);
		return {
			title: meta.title,
			description: meta.description,
			summary: [{
				label: "Turnos / Sessões",
				value: String(list.length)
			}, {
				label: "Diferença Acumulada",
				value: brl(totalDiff)
			}],
			columns: [
				{
					key: "abertura",
					label: "Abertura"
				},
				{
					key: "fechamento",
					label: "Fechamento"
				},
				{
					key: "inicial",
					label: "Fundo Inicial"
				},
				{
					key: "esperado",
					label: "Esperado"
				},
				{
					key: "informado",
					label: "Informado"
				},
				{
					key: "diferenca",
					label: "Diferença"
				}
			],
			rows: list.map((c) => {
				const closedVal = c.closing_amount ?? c.final_amount ?? c.counted_amount ?? c.actual_amount;
				return {
					abertura: dateTime(String(c.opened_at ?? "")),
					fechamento: c.closed_at ? dateTime(String(c.closed_at)) : "Em aberto",
					inicial: brl(Number(c.opening_amount ?? 0)),
					esperado: c.expected_amount != null ? brl(Number(c.expected_amount)) : "—",
					informado: closedVal != null ? brl(Number(closedVal)) : "—",
					diferenca: c.difference != null ? brl(Number(c.difference)) : "—"
				};
			})
		};
	}
	if (type === "perdas") {
		const [movRes, prodRes] = await Promise.all([supabase.from("stock_movements").select("product_id, quantity, reason, created_at, kind").eq("company_id", companyId).in("kind", [
			"out",
			"loss",
			"perda"
		]).gte("created_at", startIso).lte("created_at", endIso).order("created_at", { ascending: false }), supabase.from("products").select("id, name, cost").eq("company_id", companyId)]);
		const pMap = /* @__PURE__ */ new Map();
		(prodRes.data || []).forEach((p) => pMap.set(p.id, {
			name: p.name,
			cost: Number(p.cost || 0)
		}));
		const list = movRes.data || [];
		const totalPrejuizo = list.reduce((a, m) => {
			const p = pMap.get(m.product_id);
			return a + Number(m.quantity || 0) * (p?.cost || 0);
		}, 0);
		return {
			title: meta.title,
			description: meta.description,
			summary: [{
				label: "Registros de Saída/Perda",
				value: String(list.length)
			}, {
				label: "Custo Estimado",
				value: canViewCosts ? brl(totalPrejuizo) : "Restrito"
			}],
			columns: [
				{
					key: "data",
					label: "Data / Hora"
				},
				{
					key: "produto",
					label: "Produto"
				},
				{
					key: "qtd",
					label: "Quantidade"
				},
				{
					key: "motivo",
					label: "Motivo / Observação"
				},
				{
					key: "custo",
					label: "Impacto Custo"
				}
			],
			rows: list.map((m) => {
				const p = pMap.get(m.product_id);
				const q = Number(m.quantity || 0);
				return {
					data: dateTime(m.created_at),
					produto: p?.name || "Produto",
					qtd: q,
					motivo: m.reason || "Baixa / Avaria",
					custo: canViewCosts ? brl(q * (p?.cost || 0)) : "***"
				};
			})
		};
	}
	if (type === "clientes") {
		const { data, error } = await supabase.from("sales").select("customer_name, customer_phone, total, created_at").eq("company_id", companyId).eq("status", "completed").gte("created_at", startIso).lte("created_at", endIso);
		if (error) throw error;
		const agg = /* @__PURE__ */ new Map();
		for (const s of data || []) {
			const name = (s.customer_name || "").trim();
			if (!name) continue;
			const key = `${name.toLowerCase()}|${(s.customer_phone || "").trim()}`;
			const cur = agg.get(key) || {
				nome: name,
				telefone: s.customer_phone || "—",
				compras: 0,
				total: 0,
				ultima: s.created_at
			};
			cur.compras += 1;
			cur.total += Number(s.total || 0);
			if (new Date(s.created_at) > new Date(cur.ultima)) cur.ultima = s.created_at;
			agg.set(key, cur);
		}
		const list = Array.from(agg.values()).sort((a, b) => b.total - a.total);
		const totalIdentificado = list.reduce((a, b) => a + b.total, 0);
		return {
			title: meta.title,
			description: meta.description,
			summary: [{
				label: "Clientes Identificados",
				value: String(list.length)
			}, {
				label: "Receita Identificada",
				value: brl(totalIdentificado)
			}],
			columns: [
				{
					key: "cliente",
					label: "Cliente"
				},
				{
					key: "telefone",
					label: "Telefone"
				},
				{
					key: "frequencia",
					label: "Compras"
				},
				{
					key: "ticket",
					label: "Ticket Médio"
				},
				{
					key: "ultimaCompra",
					label: "Última Compra"
				},
				{
					key: "total",
					label: "Total Gasto"
				}
			],
			rows: list.map((c) => ({
				cliente: c.nome,
				telefone: c.telefone,
				frequencia: c.compras,
				ticket: brl(c.compras ? c.total / c.compras : 0),
				ultimaCompra: dateTime(c.ultima),
				total: brl(c.total)
			}))
		};
	}
	if (type === "pagamentos") {
		const { data, error } = await supabase.from("sales").select("payment_method, total").eq("company_id", companyId).eq("status", "completed").gte("created_at", startIso).lte("created_at", endIso);
		if (error) throw error;
		const agg = /* @__PURE__ */ new Map();
		let grandTotal = 0;
		for (const s of data || []) {
			const m = s.payment_method || "dinheiro";
			const val = Number(s.total || 0);
			grandTotal += val;
			const cur = agg.get(m) || {
				qtd: 0,
				total: 0
			};
			cur.qtd += 1;
			cur.total += val;
			agg.set(m, cur);
		}
		const list = Array.from(agg.entries()).map(([method, info]) => ({
			modalidade: PAYMENT_LABEL[method] || method.toUpperCase(),
			qtd: info.qtd,
			totalNum: info.total,
			pct: grandTotal > 0 ? `${(info.total / grandTotal * 100).toFixed(1)}%` : "0%"
		})).sort((a, b) => b.totalNum - a.totalNum);
		return {
			title: meta.title,
			description: meta.description,
			summary: [{
				label: "Modalidades Utilizadas",
				value: String(list.length)
			}, {
				label: "Total Recebido",
				value: brl(grandTotal)
			}],
			columns: [
				{
					key: "modalidade",
					label: "Forma de Pagamento"
				},
				{
					key: "qtd",
					label: "Transações"
				},
				{
					key: "participacao",
					label: "Participação %"
				},
				{
					key: "total",
					label: "Valor Total"
				}
			],
			rows: list.map((p) => ({
				modalidade: p.modalidade,
				qtd: p.qtd,
				participacao: p.pct,
				total: brl(p.totalNum)
			}))
		};
	}
	const [movRes, prodRes] = await Promise.all([supabase.from("stock_movements").select("product_id, quantity, reason, created_at, kind").eq("company_id", companyId).in("kind", [
		"in",
		"entrada",
		"purchase"
	]).gte("created_at", startIso).lte("created_at", endIso).order("created_at", { ascending: false }), supabase.from("products").select("id, name, cost").eq("company_id", companyId)]);
	const pMap = /* @__PURE__ */ new Map();
	(prodRes.data || []).forEach((p) => pMap.set(p.id, {
		name: p.name,
		cost: Number(p.cost || 0)
	}));
	const list = movRes.data || [];
	const totalInvestido = list.reduce((a, m) => {
		const p = pMap.get(m.product_id);
		return a + Number(m.quantity || 0) * (p?.cost || 0);
	}, 0);
	return {
		title: meta.title,
		description: meta.description,
		summary: [{
			label: "Entradas / Reposições",
			value: String(list.length)
		}, {
			label: "Custo Total Reposto",
			value: canViewCosts ? brl(totalInvestido) : "Restrito"
		}],
		columns: [
			{
				key: "data",
				label: "Data / Hora"
			},
			{
				key: "produto",
				label: "Produto"
			},
			{
				key: "qtd",
				label: "Qtd. Entrada"
			},
			{
				key: "fornecedor",
				label: "Fornecedor / Observação"
			},
			{
				key: "custo",
				label: "Valor Estimado"
			}
		],
		rows: list.map((m) => {
			const p = pMap.get(m.product_id);
			const q = Number(m.quantity || 0);
			return {
				data: dateTime(m.created_at),
				produto: p?.name || "Produto",
				qtd: q,
				fornecedor: m.reason || "Reposição de estoque",
				custo: canViewCosts ? brl(q * (p?.cost || 0)) : "***"
			};
		})
	};
}
function escapeHtml(str) {
	return String(str ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function triggerDownload(blob, filename) {
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
	setTimeout(() => URL.revokeObjectURL(url), 1e3);
}
function exportReportCsv(title, columns, rows) {
	const csvContent = "﻿" + [columns.map((c) => `"${c.label.replace(/"/g, "\"\"")}"`).join(";"), ...rows.map((row) => columns.map((c) => `"${String(row[c.key] ?? "").replace(/"/g, "\"\"")}"`).join(";"))].join("\r\n");
	triggerDownload(new Blob([csvContent], { type: "text/csv;charset=utf-8;" }), `nexapdv-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`);
}
function exportReportExcel(title, subtitle, columns, rows) {
	const thead = columns.map((c) => `<th style="background:#0d1e3d;color:#ffffff;font-weight:bold;padding:8px;border:1px solid #cbd5e1;text-align:left;">${escapeHtml(c.label)}</th>`).join("");
	const tbody = rows.map((row, idx) => `<tr style="background:${idx % 2 === 0 ? "#ffffff" : "#f8fafc"};">${columns.map((c) => `<td style="padding:6px 8px;border:1px solid #cbd5e1;">${escapeHtml(row[c.key])}</td>`).join("")}</tr>`).join("");
	const html = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://w3.org">
      <head><meta charset="UTF-8" /></head>
      <body>
        <h2>${escapeHtml(title)}</h2>
        <p>${escapeHtml(subtitle)}</p>
        <table><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table>
      </body>
    </html>
  `;
	triggerDownload(new Blob(["﻿" + html], { type: "application/vnd.ms-excel;charset=utf-8;" }), `nexapdv-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.xls`);
}
function exportReportPdf(title, subtitle, summaryItems, columns, rows) {
	const win = window.open("", "_blank", "width=1024,height=768");
	if (!win) return;
	const summaryHtml = summaryItems.map((s) => `<div class="kpi"><span class="kpi-label">${escapeHtml(s.label)}</span><strong class="kpi-val">${escapeHtml(s.value)}</strong></div>`).join("");
	const thead = columns.map((c) => `<th>${escapeHtml(c.label)}</th>`).join("");
	const tbody = rows.map((r) => `<tr>${columns.map((c) => `<td>${escapeHtml(r[c.key])}</td>`).join("")}</tr>`).join("");
	win.document.write(`
    <!doctype html>
    <html lang="pt-BR">
      <head>
        <meta charset="UTF-8" />
        <title>${escapeHtml(title)} — NexaPDV</title>
        <style>
          body { font-family: Arial, sans-serif; color: #0f172a; padding: 24px; }
          h1 { margin: 0 0 4px 0; font-size: 20px; }
          .sub { color: #475569; font-size: 12px; margin-bottom: 16px; }
          .kpis { display: flex; gap: 12px; flex-wrap: wrap; margin-bottom: 18px; }
          .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 12px; min-width: 140px; }
          .kpi-label { display: block; font-size: 11px; color: #64748b; }
          .kpi-val { font-size: 15px; }
          table { width: 100%; border-collapse: collapse; font-size: 11px; }
          th { background: #0f172a; color: #fff; text-align: left; padding: 7px 8px; }
          td { border-bottom: 1px solid #e2e8f0; padding: 6px 8px; }
          tr:nth-child(even) td { background: #f8fafc; }
          @media print { @page { margin: 12mm; } }
        </style>
      </head>
      <body>
        <h1>${escapeHtml(title)}</h1>
        <div class="sub">${escapeHtml(subtitle)} · Emitido em ${(/* @__PURE__ */ new Date()).toLocaleString("pt-BR")}</div>
        <div class="kpis">${summaryHtml}</div>
        <table><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table>
        <script>window.onload = function() { window.print(); };<\/script>
      </body>
    </html>
  `);
	win.document.close();
}
function formatIsoDate(date) {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
var PAGE_SIZE = 15;
function SmartReportsPage() {
	const { canViewCosts, canConfigureCompany, closeCashMode, canSell, isLoading: loadingPerms } = usePermissions();
	const todayStr = (0, import_react.useMemo)(() => formatIsoDate(/* @__PURE__ */ new Date()), []);
	const sevenDaysAgoStr = (0, import_react.useMemo)(() => {
		const d = /* @__PURE__ */ new Date();
		d.setDate(d.getDate() - 6);
		return formatIsoDate(d);
	}, []);
	const [selectedReport, setSelectedReport] = (0, import_react.useState)("vendas");
	const [startDate, setStartDate] = (0, import_react.useState)(sevenDaysAgoStr);
	const [endDate, setEndDate] = (0, import_react.useState)(todayStr);
	const [searchTerm, setSearchTerm] = (0, import_react.useState)("");
	const [page, setPage] = (0, import_react.useState)(1);
	const allowedReports = (0, import_react.useMemo)(() => REPORT_CATALOG.filter((item) => !item.requiresCostPermission || canViewCosts), [canViewCosts]);
	const activeReportType = allowedReports.some((r) => r.id === selectedReport) ? selectedReport : allowedReports[0]?.id || "vendas";
	const canAccessReports = canSell || canViewCosts || canConfigureCompany || closeCashMode !== "none";
	const { data: report, isLoading, isError, error, refetch } = useQuery({
		queryKey: [
			"smart-report",
			activeReportType,
			startDate,
			endDate,
			canViewCosts
		],
		queryFn: () => fetchSmartReport(activeReportType, startDate, endDate, canViewCosts),
		enabled: canAccessReports && Boolean(startDate) && Boolean(endDate)
	});
	const filteredRows = (0, import_react.useMemo)(() => {
		if (!report) return [];
		const q = searchTerm.trim().toLowerCase();
		if (!q) return report.rows;
		return report.rows.filter((row) => Object.values(row).some((val) => String(val ?? "").toLowerCase().includes(q)));
	}, [report, searchTerm]);
	const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
	const safePage = Math.min(page, totalPages);
	const paginatedRows = (0, import_react.useMemo)(() => {
		const startIdx = (safePage - 1) * PAGE_SIZE;
		return filteredRows.slice(startIdx, startIdx + PAGE_SIZE);
	}, [filteredRows, safePage]);
	function applyQuickRange(daysBack) {
		const end = /* @__PURE__ */ new Date();
		const start = /* @__PURE__ */ new Date();
		if (daysBack === "month") start.setDate(1);
		else start.setDate(start.getDate() - daysBack);
		setStartDate(formatIsoDate(start));
		setEndDate(formatIsoDate(end));
		setPage(1);
	}
	if (loadingPerms) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageLoadingSkeleton, {
		rows: 5,
		cards: 3
	});
	if (!canAccessReports) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "flex h-[70vh] flex-col items-center justify-center gap-3 text-center p-6",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Shield, { className: "h-12 w-12 text-destructive" }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
				className: "text-2xl font-bold uppercase",
				children: "Acesso Restrito"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-sm text-muted-foreground",
				children: "Você não possui permissão para acessar os relatórios."
			})
		]
	});
	const subtitle = `Período: ${startDate.split("-").reverse().join("/")} até ${endDate.split("-").reverse().join("/")}`;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mx-auto max-w-7xl space-y-5 nexa-animate-in",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h1", {
					className: "text-2xl font-bold tracking-tight sm:text-3xl flex items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChartNoAxesColumn, { className: "h-6 w-6 text-primary" }), "Relatórios Inteligentes"]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-xs text-muted-foreground sm:text-sm",
					children: "Análises gerenciais com filtros por período, paginação e exportação oficial"
				})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap items-center gap-2",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "button",
							variant: "outline",
							size: "sm",
							disabled: !report || filteredRows.length === 0,
							onClick: () => report && exportReportCsv(`${report.title}-${startDate}-a-${endDate}`, report.columns, filteredRows),
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Download, { className: "h-4 w-4 mr-1.5" }), "CSV"]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "button",
							variant: "outline",
							size: "sm",
							disabled: !report || filteredRows.length === 0,
							onClick: () => report && exportReportExcel(`Relatório de ${report.title}`, subtitle, report.columns, filteredRows),
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileSpreadsheet, { className: "h-4 w-4 mr-1.5 text-emerald-500" }), "Excel"]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "button",
							size: "sm",
							disabled: !report || filteredRows.length === 0,
							onClick: () => report && exportReportPdf(`Relatório de ${report.title}`, subtitle, report.summary, report.columns, filteredRows),
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileText, { className: "h-4 w-4 mr-1.5" }), "Exportar PDF"]
						})
					]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6",
				children: allowedReports.map((item) => {
					const active = item.id === activeReportType;
					return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => {
							setSelectedReport(item.id);
							setSearchTerm("");
							setPage(1);
						},
						className: `rounded-xl border p-3 text-left transition cursor-pointer ${active ? "border-primary bg-primary/10 shadow-xs" : "bg-card hover:border-primary/50"}`,
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: `text-xs font-bold ${active ? "text-primary" : "text-foreground"}`,
							children: item.title
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "mt-0.5 text-[11px] text-muted-foreground line-clamp-1",
							children: item.description
						})]
					}, item.id);
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col gap-3 rounded-2xl border bg-card p-4 lg:flex-row lg:items-end lg:justify-between",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap items-end gap-2.5",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
							className: "block text-[11px] font-medium text-muted-foreground mb-1",
							children: "Data Inicial"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							type: "date",
							value: startDate,
							onChange: (e) => {
								setStartDate(e.target.value);
								setPage(1);
							},
							className: "h-9 w-36 text-xs"
						})] }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
							className: "block text-[11px] font-medium text-muted-foreground mb-1",
							children: "Data Final"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							type: "date",
							value: endDate,
							onChange: (e) => {
								setEndDate(e.target.value);
								setPage(1);
							},
							className: "h-9 w-36 text-xs"
						})] }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-wrap gap-1.5",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									type: "button",
									variant: "outline",
									size: "sm",
									className: "h-9 text-xs",
									onClick: () => applyQuickRange(0),
									children: "Hoje"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									type: "button",
									variant: "outline",
									size: "sm",
									className: "h-9 text-xs",
									onClick: () => applyQuickRange(6),
									children: "7 Dias"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									type: "button",
									variant: "outline",
									size: "sm",
									className: "h-9 text-xs",
									onClick: () => applyQuickRange(29),
									children: "30 Dias"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									type: "button",
									variant: "outline",
									size: "sm",
									className: "h-9 text-xs",
									onClick: () => applyQuickRange("month"),
									children: "Mês Atual"
								})
							]
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "relative w-full lg:w-72",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Search, { className: "absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
						value: searchTerm,
						onChange: (e) => {
							setSearchTerm(e.target.value);
							setPage(1);
						},
						placeholder: "Filtrar resultados na tabela...",
						className: "h-9 pl-9 text-xs"
					})]
				})]
			}),
			isLoading ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageLoadingSkeleton, {
				rows: 6,
				cards: 3
			}) : isError || !report ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageErrorState, {
				title: "Erro ao gerar relatório",
				message: errMsg(error),
				onRetry: () => refetch()
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4",
				children: report.summary.map((s) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-xl border bg-card p-4",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "text-xs text-muted-foreground",
						children: s.label
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "mt-1 text-xl font-bold text-primary",
						children: s.value
					})]
				}, s.label))
			}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border bg-card overflow-hidden",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "overflow-x-auto",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
						className: "w-full text-sm",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
							className: "border-b bg-muted/40 text-xs uppercase text-muted-foreground",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: report.columns.map((col) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "px-4 py-3 text-left font-semibold whitespace-nowrap",
								children: col.label
							}, col.key)) })
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
							className: "divide-y",
							children: paginatedRows.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								colSpan: report.columns.length,
								className: "px-4 py-10 text-center text-sm text-muted-foreground",
								children: "Nenhum registro encontrado para os filtros selecionados."
							}) }) : paginatedRows.map((row, rIdx) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", {
								className: "hover:bg-muted/30 transition-colors",
								children: report.columns.map((col) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 whitespace-nowrap",
									children: row[col.key]
								}, col.key))
							}, rIdx))
						})]
					})
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-col gap-2 border-t px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
						"Exibindo ",
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: paginatedRows.length }),
						" de",
						" ",
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: filteredRows.length }),
						" registro(s)"
					] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								type: "button",
								variant: "outline",
								size: "sm",
								className: "h-8",
								disabled: safePage <= 1,
								onClick: () => setPage((p) => Math.max(1, p - 1)),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChevronLeft, { className: "h-4 w-4 mr-1" }), "Anterior"]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
								className: "font-medium text-foreground",
								children: [
									"Página ",
									safePage,
									" de ",
									totalPages
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								type: "button",
								variant: "outline",
								size: "sm",
								className: "h-8",
								disabled: safePage >= totalPages,
								onClick: () => setPage((p) => Math.min(totalPages, p + 1)),
								children: ["Próxima", /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChevronRight, { className: "h-4 w-4 ml-1" })]
							})
						]
					})]
				})]
			})] })
		]
	});
}
//#endregion
export { SmartReportsPage as component };
