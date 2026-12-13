import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { brl, dateTime, PAYMENT_LABEL } from "@/utils/format";
import type { ExportColumn } from "@/utils/reportExport";
import { resolveHistoricalUnitCost } from "@/lib/money";

export type ReportType =
  | "vendas"
  | "financeiro"
  | "lucratividade"
  | "estoque"
  | "cancelamentos"
  | "operadores"
  | "caixa"
  | "perdas"
  | "clientes"
  | "pagamentos"
  | "compras";

export interface ReportCatalogItem {
  id: ReportType;
  title: string;
  description: string;
  requiresCostPermission?: boolean;
}

export const REPORT_CATALOG: ReportCatalogItem[] = [
  { id: "vendas", title: "Vendas", description: "Faturamento por período" },
  {
    id: "financeiro",
    title: "Financeiro",
    description: "Receitas e despesas",
    requiresCostPermission: true,
  },
  {
    id: "lucratividade",
    title: "Lucratividade",
    description: "Lucro por produto e categoria",
    requiresCostPermission: true,
  },
  { id: "estoque", title: "Estoque", description: "Quantidades e valores armazenados" },
  { id: "cancelamentos", title: "Cancelamentos", description: "Vendas estornadas e responsáveis" },
  { id: "operadores", title: "Operadores", description: "Desempenho dos funcionários" },
  { id: "caixa", title: "Caixa", description: "Aberturas, fechamentos e diferenças" },
  { id: "perdas", title: "Perdas", description: "Produtos vencidos e avariados" },
  { id: "clientes", title: "Clientes", description: "Frequência e histórico de compras" },
  { id: "pagamentos", title: "Pagamentos", description: "Totais por modalidade" },
  { id: "compras", title: "Compras", description: "Fornecedores e reposições" },
];

export interface ReportDataset {
  title: string;
  description: string;
  summary: { label: string; value: string }[];
  columns: ExportColumn[];
  rows: Record<string, string | number>[];
}

function toIsoRange(startDate: string, endDate: string) {
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T23:59:59.999`);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}
export async function fetchSmartReport(
  type: ReportType,
  startDate: string,
  endDate: string,
  canViewCosts: boolean,
): Promise<ReportDataset> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const { startIso, endIso } = toIsoRange(startDate, endDate);
  const meta = REPORT_CATALOG.find((r) => r.id === type)!;

  if (type === "vendas") {
    const { data, error } = await supabase
      .from("sales")
      .select("id, number, created_at, total, discount, payment_method, customer_name, status")
      .eq("company_id", companyId)
      .eq("status", "completed")
      .gte("created_at", startIso)
      .lte("created_at", endIso)
      .order("created_at", { ascending: false });

    if (error) throw error;
    const list = data || [];
    const totalRev = list.reduce((a, s) => a + Number(s.total || 0), 0);
    const totalDisc = list.reduce((a, s) => a + Number(s.discount || 0), 0);

    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "Total Faturado", value: brl(totalRev) },
        { label: "Qtd. Vendas", value: String(list.length) },
        { label: "Ticket Médio", value: brl(list.length ? totalRev / list.length : 0) },
        { label: "Descontos Concedidos", value: brl(totalDisc) },
      ],
      columns: [
        { key: "numero", label: "Cupom" },
        { key: "data", label: "Data / Hora" },
        { key: "cliente", label: "Cliente" },
        { key: "pagamento", label: "Pagamento" },
        { key: "desconto", label: "Desconto" },
        { key: "total", label: "Total" },
      ],
      rows: list.map((s) => ({
        numero: `#${s.number ?? "-"}`,
        data: dateTime(s.created_at),
        cliente: s.customer_name || "Consumidor Final",
        pagamento: (PAYMENT_LABEL as Record<string, string>)[s.payment_method] || s.payment_method,
        desconto: brl(s.discount || 0),
        total: brl(s.total || 0),
      })),
    };
  }

  if (type === "financeiro") {
    const [salesRes, movesRes] = await Promise.all([
      supabase
        .from("sales")
        .select("number, created_at, total, payment_method")
        .eq("company_id", companyId)
        .eq("status", "completed")
        .gte("created_at", startIso)
        .lte("created_at", endIso),
      supabase
        .from("cash_movements")
        .select("kind, amount, reason, created_at, cash_sessions!inner(company_id)")
        .eq("cash_sessions.company_id", companyId)
        .gte("created_at", startIso)
        .lte("created_at", endIso),
    ]);

    const entries: {
      dateRaw: string;
      data: string;
      tipo: string;
      descricao: string;
      valorNum: number;
      valor: string;
    }[] = [];
    for (const s of salesRes.data || []) {
      entries.push({
        dateRaw: s.created_at,
        data: dateTime(s.created_at),
        tipo: "Receita (Venda)",
        descricao: `Venda #${s.number ?? "-"} (${(PAYMENT_LABEL as Record<string, string>)[s.payment_method] || s.payment_method})`,
        valorNum: Number(s.total || 0),
        valor: brl(s.total || 0),
      });
    }
    for (const m of movesRes.data || []) {
      const isOut = m.kind === "sangria" || m.kind === "out";
      const amt = Number(m.amount || 0);
      entries.push({
        dateRaw: m.created_at,
        data: dateTime(m.created_at),
        tipo: isOut ? "Despesa / Sangria" : "Receita / Suprimento",
        descricao: m.reason || (isOut ? "Sangria de caixa" : "Suprimento de caixa"),
        valorNum: isOut ? -amt : amt,
        valor: `${isOut ? "- " : "+ "}${brl(amt)}`,
      });
    }
    entries.sort((a, b) => new Date(b.dateRaw).getTime() - new Date(a.dateRaw).getTime());

    const receitas = entries.filter((e) => e.valorNum > 0).reduce((a, b) => a + b.valorNum, 0);
    const despesas = entries
      .filter((e) => e.valorNum < 0)
      .reduce((a, b) => a + Math.abs(b.valorNum), 0);

    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "Total Receitas", value: brl(receitas) },
        { label: "Total Despesas / Saídas", value: brl(despesas) },
        { label: "Saldo Líquido", value: brl(receitas - despesas) },
      ],
      columns: [
        { key: "data", label: "Data / Hora" },
        { key: "tipo", label: "Tipo" },
        { key: "descricao", label: "Descrição" },
        { key: "valor", label: "Valor" },
      ],
      rows: entries.map(({ data, tipo, descricao, valor }) => ({ data, tipo, descricao, valor })),
    };
  }
  if (type === "lucratividade") {
    const [salesRes, prodsRes] = await Promise.all([
      supabase
        .from("sales")
        .select(
          "id, created_at, sale_items(product_id, product_name, quantity, unit_price, cost_price)",
        )
        .eq("company_id", companyId)
        .eq("status", "completed")
        .gte("created_at", startIso)
        .lte("created_at", endIso),
      supabase.from("products").select("id, name, category, cost").eq("company_id", companyId),
    ]);

    const prodMap = new Map<string, { category: string; cost: number }>();
    (prodsRes.data || []).forEach((p) =>
      prodMap.set(p.id, { category: p.category || "Geral", cost: Number(p.cost || 0) }),
    );

    const agg = new Map<
      string,
      { produto: string; categoria: string; qtd: number; receita: number; custo: number }
    >();
    for (const s of salesRes.data || []) {
      const items = Array.isArray(s.sale_items) ? s.sale_items : [];
      for (const it of items) {
        const info = prodMap.get(it.product_id) || { category: "Geral", cost: 0 };
        const q = Number(it.quantity || 0);
        const r = q * Number(it.unit_price || 0);
        // CMV pelo snapshot histórico do item (38.8); custo atual só como
        // estimativa quando a venda antiga não tem snapshot.
        const c = q * resolveHistoricalUnitCost(it.cost_price, info.cost);
        const cur = agg.get(it.product_id) || {
          produto: it.product_name,
          categoria: info.category,
          qtd: 0,
          receita: 0,
          custo: 0,
        };
        cur.qtd += q;
        cur.receita += r;
        cur.custo += c;
        agg.set(it.product_id, cur);
      }
    }

    const list = Array.from(agg.values()).sort(
      (a, b) => b.receita - b.custo - (a.receita - a.custo),
    );
    const totRec = list.reduce((a, b) => a + b.receita, 0);
    const totCus = list.reduce((a, b) => a + b.custo, 0);
    const totLuc = totRec - totCus;

    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "Receita Bruta", value: brl(totRec) },
        { label: "Custo Mercadorias", value: canViewCosts ? brl(totCus) : "Restrito" },
        { label: "Lucro Bruto", value: canViewCosts ? brl(totLuc) : "Restrito" },
        {
          label: "Margem Média",
          value: canViewCosts && totRec > 0 ? `${((totLuc / totRec) * 100).toFixed(1)}%` : "—",
        },
        {
          // Markup (lucro/custo) é diferente de margem (lucro/receita) — 38.8.
          label: "Markup Médio",
          value: canViewCosts && totCus > 0 ? `${((totLuc / totCus) * 100).toFixed(1)}%` : "—",
        },
      ],
      columns: [
        { key: "produto", label: "Produto" },
        { key: "categoria", label: "Categoria" },
        { key: "qtd", label: "Qtd. Vendida" },
        { key: "receita", label: "Faturamento" },
        { key: "custo", label: "Custo Total" },
        { key: "lucro", label: "Lucro Bruto" },
        { key: "margem", label: "Margem %" },
        { key: "markup", label: "Markup %" },
      ],
      rows: list.map((i) => {
        const luc = i.receita - i.custo;
        const marg = i.receita > 0 ? ((luc / i.receita) * 100).toFixed(1) + "%" : "0%";
        const markup = i.custo > 0 ? ((luc / i.custo) * 100).toFixed(1) + "%" : "0%";
        return {
          produto: i.produto,
          categoria: i.categoria,
          qtd: i.qtd,
          receita: brl(i.receita),
          custo: canViewCosts ? brl(i.custo) : "***",
          lucro: canViewCosts ? brl(luc) : "***",
          margem: canViewCosts ? marg : "***",
          markup: canViewCosts ? markup : "***",
        };
      }),
    };
  }

  if (type === "estoque") {
    const { data, error } = await supabase
      .from("products")
      .select("name, category, sku, stock, min_stock, cost, price, active")
      .eq("company_id", companyId)
      .eq("active", true)
      .order("name", { ascending: true });

    if (error) throw error;
    const list = data || [];
    const totalItems = list.reduce((a, p) => a + Number(p.stock || 0), 0);
    const totalCostVal = list.reduce((a, p) => a + Number(p.stock || 0) * Number(p.cost || 0), 0);
    const totalSaleVal = list.reduce((a, p) => a + Number(p.stock || 0) * Number(p.price || 0), 0);

    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "SKUs Ativos", value: String(list.length) },
        { label: "Unidades em Estoque", value: String(totalItems) },
        { label: "Valor a Custo", value: canViewCosts ? brl(totalCostVal) : "Restrito" },
        { label: "Potencial de Venda", value: brl(totalSaleVal) },
      ],
      columns: [
        { key: "produto", label: "Produto" },
        { key: "categoria", label: "Categoria" },
        { key: "estoque", label: "Estoque Atual" },
        { key: "minimo", label: "Mínimo" },
        { key: "valorCusto", label: "Total Custo" },
        { key: "valorVenda", label: "Total Venda" },
      ],
      rows: list.map((p) => ({
        produto: p.name,
        categoria: p.category || "Geral",
        estoque: Number(p.stock || 0),
        minimo: Number(p.min_stock || 0),
        valorCusto: canViewCosts ? brl(Number(p.stock || 0) * Number(p.cost || 0)) : "***",
        valorVenda: brl(Number(p.stock || 0) * Number(p.price || 0)),
      })),
    };
  }

  if (type === "cancelamentos") {
    const [salesRes, refundsRes, profRes] = await Promise.all([
      supabase
        .from("sales")
        .select("id, number, created_at, total, payment_method, user_id")
        .eq("company_id", companyId)
        .in("status", ["cancelled", "partially_refunded"])
        .gte("created_at", startIso)
        .lte("created_at", endIso)
        .order("created_at", { ascending: false }),
      supabase.from("sale_refunds").select("sale_id, refund_reason").eq("company_id", companyId),
      supabase.from("user_profiles").select("id, full_name, email").eq("company_id", companyId),
    ]);

    const uMap = new Map<string, string>();
    (profRes.data || []).forEach((u) => uMap.set(u.id, u.full_name || u.email || "Operador"));
    const reasonMap = new Map<string, string>();
    (refundsRes.data || []).forEach((r) => {
      if (r.sale_id && r.refund_reason) reasonMap.set(r.sale_id, r.refund_reason);
    });
    const list = salesRes.data || [];
    const totalEstornado = list.reduce((a, s) => a + Number(s.total || 0), 0);

    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "Vendas Estornadas", value: String(list.length) },
        { label: "Valor Total Estornado", value: brl(totalEstornado) },
      ],
      columns: [
        { key: "cupom", label: "Cupom" },
        { key: "data", label: "Data / Hora" },
        { key: "responsavel", label: "Operador / Responsável" },
        { key: "motivo", label: "Motivo" },
        { key: "valor", label: "Valor Estornado" },
      ],
      rows: list.map((s) => ({
        cupom: `#${s.number ?? "-"}`,
        data: dateTime(s.created_at),
        responsavel: uMap.get(s.user_id) || "Operador",
        motivo: reasonMap.get(s.id) || "Estorno autorizado",
        valor: brl(s.total || 0),
      })),
    };
  }
  if (type === "operadores") {
    const [salesRes, profRes] = await Promise.all([
      supabase
        .from("sales")
        .select("total, user_id")
        .eq("company_id", companyId)
        .eq("status", "completed")
        .gte("created_at", startIso)
        .lte("created_at", endIso),
      supabase.from("user_profiles").select("id, full_name, email").eq("company_id", companyId),
    ]);

    const uMap = new Map<string, string>();
    (profRes.data || []).forEach((u) => uMap.set(u.id, u.full_name || u.email || "Operador"));

    const agg = new Map<string, { nome: string; qtd: number; total: number }>();
    for (const s of salesRes.data || []) {
      const uid = s.user_id || "operador";
      const cur = agg.get(uid) || { nome: uMap.get(uid) || "Operador do Caixa", qtd: 0, total: 0 };
      cur.qtd += 1;
      cur.total += Number(s.total || 0);
      agg.set(uid, cur);
    }

    const list = Array.from(agg.values()).sort((a, b) => b.total - a.total);
    const totalGeral = list.reduce((a, b) => a + b.total, 0);

    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "Operadores Ativos", value: String(list.length) },
        { label: "Faturamento Total", value: brl(totalGeral) },
      ],
      columns: [
        { key: "operador", label: "Operador" },
        { key: "vendas", label: "Qtd. Vendas" },
        { key: "ticket", label: "Ticket Médio" },
        { key: "total", label: "Total Vendido" },
      ],
      rows: list.map((o) => ({
        operador: o.nome,
        vendas: o.qtd,
        ticket: brl(o.qtd ? o.total / o.qtd : 0),
        total: brl(o.total),
      })),
    };
  }

  if (type === "caixa") {
    const { data, error } = await supabase
      .from("cash_sessions")
      .select("*")
      .eq("company_id", companyId)
      .gte("opened_at", startIso)
      .lte("opened_at", endIso)
      .order("opened_at", { ascending: false });

    if (error) throw error;
    const list = (data || []) as Array<Record<string, unknown>>;
    const totalDiff = list.reduce((a, c) => a + Number(c.difference ?? 0), 0);

    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "Turnos / Sessões", value: String(list.length) },
        { label: "Diferença Acumulada", value: brl(totalDiff) },
      ],
      columns: [
        { key: "abertura", label: "Abertura" },
        { key: "fechamento", label: "Fechamento" },
        { key: "inicial", label: "Fundo Inicial" },
        { key: "esperado", label: "Esperado" },
        { key: "informado", label: "Informado" },
        { key: "diferenca", label: "Diferença" },
      ],
      rows: list.map((c) => {
        const closedVal = c.closing_amount ?? c.final_amount ?? c.counted_amount ?? c.actual_amount;
        return {
          abertura: dateTime(String(c.opened_at ?? "")),
          fechamento: c.closed_at ? dateTime(String(c.closed_at)) : "Em aberto",
          inicial: brl(Number(c.opening_amount ?? 0)),
          esperado: c.expected_amount != null ? brl(Number(c.expected_amount)) : "—",
          informado: closedVal != null ? brl(Number(closedVal)) : "—",
          diferenca: c.difference != null ? brl(Number(c.difference)) : "—",
        };
      }),
    };
  }

  if (type === "perdas") {
    const prodRes = await supabase
      .from("products")
      .select("id, name, cost")
      .eq("company_id", companyId);
    const prodIds = (prodRes.data || []).map((p) => p.id);
    const movRes =
      prodIds.length > 0
        ? await supabase
            .from("stock_movements")
            .select("product_id, quantity, reason, created_at, kind")
            .in("product_id", prodIds)
            .in("kind", ["out", "loss", "perda"])
            .gte("created_at", startIso)
            .lte("created_at", endIso)
            .order("created_at", { ascending: false })
        : { data: [], error: null };

    const pMap = new Map<string, { name: string; cost: number }>();
    (prodRes.data || []).forEach((p) =>
      pMap.set(p.id, { name: p.name, cost: Number(p.cost || 0) }),
    );

    const list = movRes.data || [];
    const totalPrejuizo = list.reduce((a, m) => {
      const p = pMap.get(m.product_id);
      return a + Number(m.quantity || 0) * (p?.cost || 0);
    }, 0);

    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "Registros de Saída/Perda", value: String(list.length) },
        { label: "Custo Estimado", value: canViewCosts ? brl(totalPrejuizo) : "Restrito" },
      ],
      columns: [
        { key: "data", label: "Data / Hora" },
        { key: "produto", label: "Produto" },
        { key: "qtd", label: "Quantidade" },
        { key: "motivo", label: "Motivo / Observação" },
        { key: "custo", label: "Impacto Custo" },
      ],
      rows: list.map((m) => {
        const p = pMap.get(m.product_id);
        const q = Number(m.quantity || 0);
        return {
          data: dateTime(m.created_at),
          produto: p?.name || "Produto",
          qtd: q,
          motivo: m.reason || "Baixa / Avaria",
          custo: canViewCosts ? brl(q * (p?.cost || 0)) : "***",
        };
      }),
    };
  }
  if (type === "clientes") {
    const { data, error } = await supabase
      .from("sales")
      .select("customer_name, customer_phone, total, created_at")
      .eq("company_id", companyId)
      .eq("status", "completed")
      .gte("created_at", startIso)
      .lte("created_at", endIso);

    if (error) throw error;
    const agg = new Map<
      string,
      { nome: string; telefone: string; compras: number; total: number; ultima: string }
    >();

    for (const s of data || []) {
      const name = (s.customer_name || "").trim();
      if (!name) continue;
      const key = `${name.toLowerCase()}|${(s.customer_phone || "").trim()}`;
      const cur = agg.get(key) || {
        nome: name,
        telefone: s.customer_phone || "—",
        compras: 0,
        total: 0,
        ultima: s.created_at,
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
      summary: [
        { label: "Clientes Identificados", value: String(list.length) },
        { label: "Receita Identificada", value: brl(totalIdentificado) },
      ],
      columns: [
        { key: "cliente", label: "Cliente" },
        { key: "telefone", label: "Telefone" },
        { key: "frequencia", label: "Compras" },
        { key: "ticket", label: "Ticket Médio" },
        { key: "ultimaCompra", label: "Última Compra" },
        { key: "total", label: "Total Gasto" },
      ],
      rows: list.map((c) => ({
        cliente: c.nome,
        telefone: c.telefone,
        frequencia: c.compras,
        ticket: brl(c.compras ? c.total / c.compras : 0),
        ultimaCompra: dateTime(c.ultima),
        total: brl(c.total),
      })),
    };
  }

  if (type === "pagamentos") {
    const { data, error } = await supabase
      .from("sales")
      .select("payment_method, total")
      .eq("company_id", companyId)
      .eq("status", "completed")
      .gte("created_at", startIso)
      .lte("created_at", endIso);

    if (error) throw error;
    const agg = new Map<string, { qtd: number; total: number }>();
    let grandTotal = 0;

    for (const s of data || []) {
      const m = s.payment_method || "dinheiro";
      const val = Number(s.total || 0);
      grandTotal += val;
      const cur = agg.get(m) || { qtd: 0, total: 0 };
      cur.qtd += 1;
      cur.total += val;
      agg.set(m, cur);
    }

    const list = Array.from(agg.entries())
      .map(([method, info]) => ({
        modalidade: (PAYMENT_LABEL as Record<string, string>)[method] || method.toUpperCase(),
        qtd: info.qtd,
        totalNum: info.total,
        pct: grandTotal > 0 ? `${((info.total / grandTotal) * 100).toFixed(1)}%` : "0%",
      }))
      .sort((a, b) => b.totalNum - a.totalNum);

    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "Modalidades Utilizadas", value: String(list.length) },
        { label: "Total Recebido", value: brl(grandTotal) },
      ],
      columns: [
        { key: "modalidade", label: "Forma de Pagamento" },
        { key: "qtd", label: "Transações" },
        { key: "participacao", label: "Participação %" },
        { key: "total", label: "Valor Total" },
      ],
      rows: list.map((p) => ({
        modalidade: p.modalidade,
        qtd: p.qtd,
        participacao: p.pct,
        total: brl(p.totalNum),
      })),
    };
  }

  // Relatório: Compras / Reposições de Estoque
  const prodRes = await supabase
    .from("products")
    .select("id, name, cost")
    .eq("company_id", companyId);
  const prodIdsIn = (prodRes.data || []).map((p) => p.id);
  const movRes =
    prodIdsIn.length > 0
      ? await supabase
          .from("stock_movements")
          .select("product_id, quantity, reason, created_at, kind")
          .in("product_id", prodIdsIn)
          .in("kind", ["in", "entrada", "purchase"])
          .gte("created_at", startIso)
          .lte("created_at", endIso)
          .order("created_at", { ascending: false })
      : { data: [], error: null };

  const pMap = new Map<string, { name: string; cost: number }>();
  (prodRes.data || []).forEach((p) => pMap.set(p.id, { name: p.name, cost: Number(p.cost || 0) }));

  const list = movRes.data || [];
  const totalInvestido = list.reduce((a, m) => {
    const p = pMap.get(m.product_id);
    return a + Number(m.quantity || 0) * (p?.cost || 0);
  }, 0);

  return {
    title: meta.title,
    description: meta.description,
    summary: [
      { label: "Entradas / Reposições", value: String(list.length) },
      { label: "Custo Total Reposto", value: canViewCosts ? brl(totalInvestido) : "Restrito" },
    ],
    columns: [
      { key: "data", label: "Data / Hora" },
      { key: "produto", label: "Produto" },
      { key: "qtd", label: "Qtd. Entrada" },
      { key: "fornecedor", label: "Fornecedor / Observação" },
      { key: "custo", label: "Valor Estimado" },
    ],
    rows: list.map((m) => {
      const p = pMap.get(m.product_id);
      const q = Number(m.quantity || 0);
      return {
        data: dateTime(m.created_at),
        produto: p?.name || "Produto",
        qtd: q,
        fornecedor: m.reason || "Reposição de estoque",
        custo: canViewCosts ? brl(q * (p?.cost || 0)) : "***",
      };
    }),
  };
}
