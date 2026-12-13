import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { brl, dateTime, PAYMENT_LABEL } from "@/utils/format";
import type { ExportColumn } from "@/utils/reportExport";
import {
  salesReportSummaryFromIndicators,
  zonedDateStartUtcIso,
  type CommercialIndicators,
} from "@/lib/reporting-rules";
import { fetchAllPages, fetchCommercialIndicators } from "@/services/reporting.service";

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
  {
    id: "vendas",
    title: "Vendas",
    description: "Faturamento líquido por período (presencial + online pago)",
  },
  {
    id: "financeiro",
    title: "Financeiro",
    description: "Receitas, despesas e inadimplência (sem suprimento/sangria)",
    requiresCostPermission: true,
  },
  {
    id: "lucratividade",
    title: "Lucratividade",
    description: "Lucro por produto e categoria (custo histórico)",
    requiresCostPermission: true,
  },
  { id: "estoque", title: "Estoque", description: "Disponível, reservado, avariado e valores" },
  { id: "cancelamentos", title: "Cancelamentos", description: "Devoluções e estornos do período" },
  {
    id: "operadores",
    title: "Operadores",
    description: "Desempenho dos funcionários e canal online",
  },
  { id: "caixa", title: "Caixa", description: "Aberturas, fechamentos e diferenças" },
  { id: "perdas", title: "Perdas", description: "Produtos vencidos e avariados" },
  { id: "clientes", title: "Clientes", description: "Frequência e histórico de compras" },
  {
    id: "pagamentos",
    title: "Pagamentos",
    description: "Recebimentos pela modalidade real aplicada",
  },
  { id: "compras", title: "Compras", description: "Mercadoria recebida no período" },
];

export interface ReportDataset {
  title: string;
  description: string;
  summary: { label: string; value: string }[];
  columns: ExportColumn[];
  rows: Record<string, string | number>[];
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Abertura inclusiva / fechamento exclusivo no fuso da empresa (38.17). */
function periodInstants(ind: CommercialIndicators, startDate: string, endDate: string) {
  return {
    startIso: zonedDateStartUtcIso(startDate, ind.period.timezone),
    endExclusiveIso: zonedDateStartUtcIso(addDaysIso(endDate, 1), ind.period.timezone),
  };
}

const pct = (value: number | null) => (value === null ? "—" : `${value.toFixed(1)}%`);

/**
 * Relatórios consomem SOMENTE as definições oficiais do banco (38.17):
 * indicadores agregados por get_commercial_indicators (mesmo número do
 * dashboard) e listagens paginadas com total explícito — nenhum cálculo
 * paralelo de faturamento, sem truncamento silencioso em 1.000 linhas.
 */
export async function fetchSmartReport(
  type: ReportType,
  startDate: string,
  endDate: string,
  canViewCosts: boolean,
): Promise<ReportDataset> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");

  const ind = await fetchCommercialIndicators(startDate, endDate);
  const { startIso, endExclusiveIso } = periodInstants(ind, startDate, endDate);
  const meta = REPORT_CATALOG.find((r) => r.id === type)!;

  if (type === "vendas") {
    const summary = salesReportSummaryFromIndicators(ind);
    const { rows: list, total } = await fetchAllPages((from, to) =>
      supabase
        .from("vw_commercial_sale_facts")
        .select(
          "channel, reference_number, occurred_at, customer_name, status, gross_amount, discount_amount, refunds_amount, net_amount, has_estimated_cost, primary_payment_method",
          { count: "exact" },
        )
        .eq("company_id", companyId)
        .gte("competence_date", startDate)
        .lte("competence_date", endDate)
        .order("occurred_at", { ascending: false })
        .range(from, to),
    );

    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "Faturamento Bruto", value: brl(summary.grossRevenue) },
        { label: "Descontos", value: brl(summary.discounts) },
        { label: "Devoluções no Período", value: brl(summary.refundsDeduction) },
        { label: "Faturamento Líquido", value: brl(summary.netRevenue) },
        { label: "Online Líquido (pedido pago)", value: brl(summary.onlineNetRevenue) },
        { label: "Qtd. Vendas", value: String(summary.salesCount) },
        { label: "Ticket Médio", value: brl(summary.avgTicket) },
        { label: "Registros Listados", value: String(total) },
      ],
      columns: [
        { key: "numero", label: "Cupom / Pedido" },
        { key: "canal", label: "Canal" },
        { key: "data", label: "Data / Hora" },
        { key: "cliente", label: "Cliente" },
        { key: "pagamento", label: "Pagamento (principal)" },
        { key: "bruto", label: "Bruto" },
        { key: "desconto", label: "Desconto" },
        { key: "devolucoes", label: "Devoluções da Venda" },
        { key: "liquido", label: "Líquido da Venda" },
        { key: "custoEstimado", label: "Custo Estimado?" },
      ],
      rows: list.map((s) => ({
        numero: `#${s.reference_number ?? "-"}`,
        canal: s.channel === "online" ? "Online" : "Presencial",
        data: dateTime(s.occurred_at ?? ""),
        cliente: s.customer_name || "Consumidor Final",
        pagamento:
          (PAYMENT_LABEL as Record<string, string>)[s.primary_payment_method ?? ""] ||
          s.primary_payment_method ||
          "—",
        bruto: brl(s.gross_amount ?? 0),
        desconto: brl(s.discount_amount ?? 0),
        devolucoes: brl(s.refunds_amount ?? 0),
        liquido: brl(s.net_amount ?? 0),
        custoEstimado: s.has_estimated_cost ? "Sim (legado sem snapshot)" : "Não",
      })),
    };
  }

  if (type === "financeiro") {
    // Suprimento/sangria são movimento de gaveta, nunca receita/despesa.
    const operatingResult = ind.net_revenue + ind.other_income - ind.expenses - ind.card_fees;
    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "Faturamento Líquido", value: brl(ind.net_revenue) },
        { label: "Outras Receitas", value: brl(ind.other_income) },
        { label: "Despesas (competência)", value: brl(ind.expenses) },
        { label: "Taxas de Cartão", value: brl(ind.card_fees) },
        { label: "Resultado Operacional", value: brl(operatingResult) },
        { label: "Inadimplência (vencido)", value: brl(ind.receivables.overdue_amount) },
        { label: "Títulos Vencidos", value: String(ind.receivables.overdue_count) },
        { label: "A Receber em Aberto", value: brl(ind.receivables.open_amount) },
        { label: "Movimento Líquido da Gaveta", value: brl(ind.cash_drawer.net_movement) },
      ],
      columns: [
        { key: "data", label: "Data" },
        { key: "faturamento", label: "Faturamento Líquido" },
        { key: "vendas", label: "Qtd. Vendas" },
        { key: "despesas", label: "Despesas" },
      ],
      rows: ind.daily_series.map((d) => ({
        data: d.date.split("-").reverse().join("/"),
        faturamento: brl(d.net_revenue),
        vendas: d.sales_count,
        despesas: brl(d.expenses),
      })),
    };
  }

  if (type === "lucratividade") {
    const list = [...ind.products].sort((a, b) => (b.gross_profit ?? 0) - (a.gross_profit ?? 0));
    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "Faturamento Líquido", value: brl(ind.net_revenue) },
        {
          label: "CMV (custo histórico)",
          value: canViewCosts && ind.cmv_cost !== null ? brl(ind.cmv_cost) : "Restrito",
        },
        {
          label: "CMV Estimado (legado sem snapshot)",
          value:
            canViewCosts && ind.cmv_estimated_amount !== null
              ? `${brl(ind.cmv_estimated_amount)} em ${ind.estimated_cost_sales_count} venda(s)`
              : "Restrito",
        },
        {
          label: "Lucro Bruto",
          value: canViewCosts && ind.gross_profit !== null ? brl(ind.gross_profit) : "Restrito",
        },
        { label: "Margem (lucro/líquido)", value: canViewCosts ? pct(ind.margin_pct) : "—" },
        { label: "Markup (lucro/CMV)", value: canViewCosts ? pct(ind.markup_pct) : "—" },
      ],
      columns: [
        { key: "produto", label: "Produto" },
        { key: "categoria", label: "Categoria" },
        { key: "qtd", label: "Qtd. Líquida" },
        { key: "receita", label: "Receita do Item" },
        { key: "custo", label: "CMV" },
        { key: "lucro", label: "Lucro Bruto" },
        { key: "margem", label: "Margem %" },
        { key: "markup", label: "Markup %" },
        { key: "estimado", label: "Custo Estimado?" },
      ],
      rows: list.map((i) => {
        const luc = i.gross_profit ?? 0;
        const marg = i.revenue > 0 ? ((luc / i.revenue) * 100).toFixed(1) + "%" : "0%";
        const markup =
          i.cmv_cost && i.cmv_cost > 0 ? ((luc / i.cmv_cost) * 100).toFixed(1) + "%" : "0%";
        return {
          produto: i.product_name,
          categoria: i.category,
          qtd: i.quantity,
          receita: brl(i.revenue),
          custo: canViewCosts && i.cmv_cost !== null ? brl(i.cmv_cost) : "***",
          lucro: canViewCosts && i.gross_profit !== null ? brl(luc) : "***",
          margem: canViewCosts ? marg : "***",
          markup: canViewCosts ? markup : "***",
          estimado: i.has_estimated_cost ? "Sim" : "Não",
        };
      }),
    };
  }

  if (type === "estoque") {
    const { rows: list } = await fetchAllPages((from, to) =>
      supabase
        .from("vw_inventory_valuation")
        .select(
          "name, category, sku, physical_stock, reserved_stock, damaged_stock, available_stock, in_transit_stock, min_stock, stock_value_cost, available_value_price",
          { count: "exact" },
        )
        .eq("company_id", companyId)
        .eq("active", true)
        .order("name", { ascending: true })
        .range(from, to),
    );
    const inv = ind.inventory;
    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "SKUs Ativos", value: String(inv.active_skus) },
        { label: "Unidades Físicas", value: String(inv.physical_units) },
        { label: "Unidades Disponíveis", value: String(inv.available_units) },
        { label: "Reservado / Avariado", value: `${inv.reserved_units} / ${inv.damaged_units}` },
        { label: "Em Trânsito", value: String(inv.in_transit_units) },
        {
          label: "Valor do Estoque a Custo",
          value:
            canViewCosts && inv.stock_value_cost !== null ? brl(inv.stock_value_cost) : "Restrito",
        },
        { label: "Potencial de Venda (disponível)", value: brl(inv.available_value_price) },
      ],
      columns: [
        { key: "produto", label: "Produto" },
        { key: "categoria", label: "Categoria" },
        { key: "fisico", label: "Físico" },
        { key: "reservado", label: "Reservado" },
        { key: "avariado", label: "Avariado" },
        { key: "disponivel", label: "Disponível" },
        { key: "transito", label: "Em Trânsito" },
        { key: "minimo", label: "Mínimo" },
        { key: "valorCusto", label: "Valor a Custo" },
        { key: "valorVenda", label: "Potencial de Venda" },
      ],
      rows: list.map((p) => ({
        produto: p.name ?? "Produto",
        categoria: p.category || "Geral",
        fisico: Number(p.physical_stock ?? 0),
        reservado: Number(p.reserved_stock ?? 0),
        avariado: Number(p.damaged_stock ?? 0),
        disponivel: Number(p.available_stock ?? 0),
        transito: Number(p.in_transit_stock ?? 0),
        minimo: Number(p.min_stock ?? 0),
        valorCusto: canViewCosts ? brl(p.stock_value_cost ?? 0) : "***",
        valorVenda: brl(p.available_value_price ?? 0),
      })),
    };
  }

  if (type === "cancelamentos") {
    const { rows: list, total } = await fetchAllPages((from, to) =>
      supabase
        .from("sale_refunds")
        .select(
          "id, created_at, refunded_amount, gross_amount, refund_reason, refund_method, reversal_kind, sales(number, customer_name, user_id)",
          { count: "exact" },
        )
        .eq("company_id", companyId)
        .gte("created_at", startIso)
        .lt("created_at", endExclusiveIso)
        .order("created_at", { ascending: false })
        .range(from, to),
    );
    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "Devoluções/Estornos no Período", value: String(total) },
        { label: "Valor Bruto Revertido", value: brl(ind.refunds_deduction) },
        { label: "Valor Reembolsado", value: brl(ind.refunds_money_amount) },
        { label: "Vendas Canceladas (período da venda)", value: String(ind.cancelled_count) },
        { label: "Total das Canceladas", value: brl(ind.cancelled_amount) },
      ],
      columns: [
        { key: "cupom", label: "Cupom" },
        { key: "data", label: "Data do Estorno" },
        { key: "cliente", label: "Cliente" },
        { key: "tipo", label: "Tipo" },
        { key: "motivo", label: "Motivo" },
        { key: "metodo", label: "Método do Reembolso" },
        { key: "valor", label: "Valor Reembolsado" },
      ],
      rows: list.map((r) => {
        const sale = r.sales as { number?: number; customer_name?: string } | null;
        return {
          cupom: `#${sale?.number ?? "-"}`,
          data: dateTime(r.created_at),
          cliente: sale?.customer_name || "Consumidor Final",
          tipo: r.reversal_kind || "devolucao",
          motivo: r.refund_reason || "Estorno autorizado",
          metodo:
            (PAYMENT_LABEL as Record<string, string>)[r.refund_method ?? ""] ||
            r.refund_method ||
            "—",
          valor: brl(r.refunded_amount ?? 0),
        };
      }),
    };
  }

  if (type === "operadores") {
    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "Operadores / Canais", value: String(ind.operators.length) },
        { label: "Faturamento Líquido", value: brl(ind.net_revenue) },
      ],
      columns: [
        { key: "operador", label: "Operador / Canal" },
        { key: "vendas", label: "Qtd. Vendas" },
        { key: "ticket", label: "Ticket Médio" },
        { key: "total", label: "Total Líquido" },
      ],
      rows: ind.operators.map((o) => ({
        operador: o.operator_name,
        vendas: o.sales_count,
        ticket: brl(o.avg_ticket),
        total: brl(o.net_revenue),
      })),
    };
  }

  if (type === "caixa") {
    const { rows: list, total } = await fetchAllPages((from, to) =>
      supabase
        .from("cash_sessions")
        .select(
          "opened_at, closed_at, opening_amount, expected_amount, counted_amount, difference_amount",
          { count: "exact" },
        )
        .eq("company_id", companyId)
        .gte("opened_at", startIso)
        .lt("opened_at", endExclusiveIso)
        .order("opened_at", { ascending: false })
        .range(from, to),
    );
    const totalDiff = list.reduce((a, c) => a + Number(c.difference_amount ?? 0), 0);
    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "Turnos / Sessões", value: String(total) },
        { label: "Diferença Acumulada", value: brl(totalDiff) },
        { label: "Movimento Líquido da Gaveta", value: brl(ind.cash_drawer.net_movement) },
      ],
      columns: [
        { key: "abertura", label: "Abertura" },
        { key: "fechamento", label: "Fechamento" },
        { key: "inicial", label: "Fundo Inicial" },
        { key: "esperado", label: "Esperado" },
        { key: "informado", label: "Informado" },
        { key: "diferenca", label: "Diferença" },
      ],
      rows: list.map((c) => ({
        abertura: dateTime(c.opened_at),
        fechamento: c.closed_at ? dateTime(c.closed_at) : "Em aberto",
        inicial: brl(c.opening_amount ?? 0),
        esperado: c.expected_amount != null ? brl(c.expected_amount) : "—",
        informado: c.counted_amount != null ? brl(c.counted_amount) : "—",
        diferenca: c.difference_amount != null ? brl(c.difference_amount) : "—",
      })),
    };
  }

  if (type === "perdas") {
    const { rows: list, total } = await fetchAllPages((from, to) =>
      supabase
        .from("stock_ledger")
        .select(
          "movement_type, quantity_delta, damaged_delta, unit_cost, reason, created_at, products(name)",
          { count: "exact" },
        )
        .eq("company_id", companyId)
        .in("movement_type", ["loss", "damage"])
        .gte("created_at", startIso)
        .lt("created_at", endExclusiveIso)
        .order("created_at", { ascending: false })
        .range(from, to),
    );
    const rows = list.map((m) => {
      const quantity =
        m.movement_type === "damage"
          ? Number(m.damaged_delta || 0)
          : Math.abs(Number(m.quantity_delta || 0));
      return {
        data: dateTime(m.created_at),
        produto: (m.products as { name?: string } | null)?.name || "Produto",
        qtd: quantity,
        motivo: m.reason || "Baixa / Avaria",
        custo: canViewCosts ? brl(quantity * Number(m.unit_cost || 0)) : "***",
        custoNum: quantity * Number(m.unit_cost || 0),
      };
    });
    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "Registros de Saída/Perda", value: String(total) },
        {
          label: "Custo Estimado",
          value: canViewCosts ? brl(rows.reduce((a, r) => a + r.custoNum, 0)) : "Restrito",
        },
      ],
      columns: [
        { key: "data", label: "Data / Hora" },
        { key: "produto", label: "Produto" },
        { key: "qtd", label: "Quantidade" },
        { key: "motivo", label: "Motivo / Observação" },
        { key: "custo", label: "Impacto Custo" },
      ],
      rows: rows.map(({ custoNum: _custoNum, ...row }) => row),
    };
  }

  if (type === "clientes") {
    const identified = ind.customers.reduce((a, c) => a + c.total_spent, 0);
    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "Clientes Identificados", value: String(ind.customers.length) },
        { label: "Receita Identificada (líquida)", value: brl(identified) },
      ],
      columns: [
        { key: "cliente", label: "Cliente" },
        { key: "telefone", label: "Telefone" },
        { key: "canal", label: "Canal" },
        { key: "frequencia", label: "Compras" },
        { key: "ticket", label: "Ticket Médio" },
        { key: "ultimaCompra", label: "Última Compra" },
        { key: "total", label: "Total Líquido" },
      ],
      rows: ind.customers.map((c) => ({
        cliente: c.customer_name,
        telefone: c.customer_phone || "—",
        canal: c.channel === "online" ? "Online" : "Presencial",
        frequencia: c.purchases,
        ticket: brl(c.purchases ? c.total_spent / c.purchases : 0),
        ultimaCompra: dateTime(c.last_purchase_at),
        total: brl(c.total_spent),
      })),
    };
  }

  if (type === "pagamentos") {
    const totalNet = ind.payments_by_method.reduce((a, p) => a + p.net_received_amount, 0);
    return {
      title: meta.title,
      description: meta.description,
      summary: [
        { label: "Modalidades Utilizadas", value: String(ind.payments_by_method.length) },
        { label: "Total Recebido Líquido", value: brl(totalNet) },
      ],
      columns: [
        { key: "modalidade", label: "Forma de Pagamento" },
        { key: "qtd", label: "Transações" },
        { key: "recebido", label: "Recebido" },
        { key: "reembolsado", label: "Reembolsado" },
        { key: "participacao", label: "Participação %" },
        { key: "total", label: "Líquido" },
      ],
      rows: ind.payments_by_method.map((p) => ({
        modalidade: (PAYMENT_LABEL as Record<string, string>)[p.method] || p.method.toUpperCase(),
        qtd: p.transactions,
        recebido: brl(p.received_amount),
        reembolsado: brl(p.refunded_amount),
        participacao:
          totalNet > 0 ? `${((p.net_received_amount / totalNet) * 100).toFixed(1)}%` : "0%",
        total: brl(p.net_received_amount),
      })),
    };
  }

  // Compras: mercadoria efetivamente recebida (stock_ledger 'purchase');
  // abertura de saldo não é compra e pedido não recebido não entra.
  const { rows: list, total } = await fetchAllPages((from, to) =>
    supabase
      .from("stock_ledger")
      .select("quantity_delta, unit_cost, reason, created_at, products(name)", {
        count: "exact",
      })
      .eq("company_id", companyId)
      .eq("movement_type", "purchase")
      .gte("created_at", startIso)
      .lt("created_at", endExclusiveIso)
      .order("created_at", { ascending: false })
      .range(from, to),
  );
  return {
    title: meta.title,
    description: meta.description,
    summary: [
      { label: "Entradas Recebidas", value: String(total) },
      { label: "Unidades Recebidas", value: String(ind.purchases.received_units) },
      {
        label: "Valor Recebido",
        value:
          canViewCosts && ind.purchases.received_amount !== null
            ? brl(ind.purchases.received_amount)
            : "Restrito",
      },
      {
        label: "Valor Pedido no Período",
        value:
          canViewCosts && ind.purchases.ordered_amount !== null
            ? brl(ind.purchases.ordered_amount)
            : "Restrito",
      },
    ],
    columns: [
      { key: "data", label: "Data / Hora" },
      { key: "produto", label: "Produto" },
      { key: "qtd", label: "Qtd. Recebida" },
      { key: "fornecedor", label: "Fornecedor / Observação" },
      { key: "custo", label: "Valor Recebido" },
    ],
    rows: list.map((m) => ({
      data: dateTime(m.created_at),
      produto: (m.products as { name?: string } | null)?.name || "Produto",
      qtd: Number(m.quantity_delta || 0),
      fornecedor: m.reason || "Recebimento de compra",
      custo: canViewCosts ? brl(Number(m.quantity_delta || 0) * Number(m.unit_cost || 0)) : "***",
    })),
  };
}
