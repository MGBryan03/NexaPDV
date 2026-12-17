import { useState } from "react";
import { FeatureGate } from "@/components/FeatureGate";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  TrendingUp,
  TrendingDown,
  DollarSign,
  ShoppingBag,
  Receipt,
  Wallet,
  Flame,
  AlertTriangle,
  Users,
  Clock,
  ShoppingCart,
  Shield,
  RefreshCw,
} from "lucide-react";
import { fetchDashboardMetrics, type DashboardPeriod } from "@/services/dashboard.service";
import { RevenueBarChart, PaymentDonutChart } from "@/features/dashboard/DashboardCharts";
import { PageLoadingSkeleton, PageErrorState } from "@/components/PageFeedback";
import { usePermissions } from "@/hooks/usePermissions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { brl, errMsg, percentBR, plural } from "@/utils/format";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard Administrativo — NexaPDV" }] }),
  component: () => (
    <FeatureGate module="relatorios">
      <AdminDashboardPage />
    </FeatureGate>
  ),
});

const PERIOD_OPTIONS: { id: DashboardPeriod; label: string; compareLabel: string }[] = [
  { id: "today", label: "Hoje", compareLabel: "vs. ontem" },
  { id: "7d", label: "7 Dias", compareLabel: "vs. 7 dias ant." },
  { id: "30d", label: "30 Dias", compareLabel: "vs. 30 dias ant." },
  { id: "month", label: "Mês Atual", compareLabel: "vs. mês ant." },
];

function DeltaBadge({ value, isCount = false }: { value: number | null; isCount?: boolean }) {
  if (value === null) {
    return <span className="text-xs text-muted-foreground">sem base anterior</span>;
  }
  const positive = value >= 0;
  const formatted = isCount
    ? `${positive ? "+" : ""}${value} vendas`
    : `${positive ? "+" : ""}${percentBR(value, 1)}`;

  return (
    <span
      className={`inline-flex items-center gap-1 text-xs font-semibold ${
        positive ? "text-emerald-500" : "text-rose-500"
      }`}
    >
      {positive ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
      {formatted}
    </span>
  );
}

function AdminDashboardPage() {
  const [period, setPeriod] = useState<DashboardPeriod>("7d");
  const {
    permissions,
    canViewCosts,
    canViewProfits,
    canConfigureCompany,
    isLoading: loadingPerms,
  } = usePermissions();

  // Mesmo critério do menu (access-matrix): caixa/estoquista não entram
  // por URL direta; lucro/margem exigem can_view_profits.
  const canAccessDashboard = canViewCosts || canViewProfits || canConfigureCompany;

  const {
    data: metrics,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useQuery({
    queryKey: ["admin-dashboard", period],
    queryFn: () => fetchDashboardMetrics(period),
    enabled: canAccessDashboard,
  });

  if (loadingPerms) return <PageLoadingSkeleton rows={4} cards={4} />;

  if (!canAccessDashboard) {
    return (
      <div className="flex h-[70vh] flex-col items-center justify-center gap-3 text-center p-6">
        <Shield className="h-12 w-12 text-destructive" />
        <h1 className="text-2xl font-bold uppercase">Acesso Restrito à Gestão</h1>
        <p className="text-sm text-muted-foreground max-w-md">
          Seu cargo (
          <span className="font-semibold text-foreground">
            {permissions?.role_name || "Operador"}
          </span>
          ) não possui permissão para visualizar indicadores financeiros e lucros.
        </p>
        <Button asChild className="mt-2">
          <Link to="/pdv">Voltar ao Ponto de Venda</Link>
        </Button>
      </div>
    );
  }

  if (isLoading) return <PageLoadingSkeleton rows={5} cards={4} />;

  if (isError || !metrics) {
    return (
      <PageErrorState
        title="Erro ao carregar o Dashboard"
        message={errMsg(error)}
        onRetry={() => refetch()}
      />
    );
  }

  const currentPeriodMeta = PERIOD_OPTIONS.find((p) => p.id === period) || PERIOD_OPTIONS[1];
  return (
    <div className="mx-auto max-w-7xl space-y-6 nexa-animate-in">
      {/* Cabeçalho + Seletor de Período + Botão Rápido para o PDV */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Visão geral do estabelecimento
          </h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Indicadores reais de faturamento{canViewProfits ? ", margem" : ""}, estoque e operação (
            {currentPeriodMeta.compareLabel})
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border bg-card p-1">
            {PERIOD_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  period === opt.id
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            title="Atualizar indicadores"
            className="h-9"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          </Button>

          <Button asChild size="sm" className="h-9 font-semibold">
            <Link to="/pdv">
              <ShoppingCart className="h-4 w-4 mr-1.5" />
              Abrir PDV
            </Link>
          </Button>
        </div>
      </div>

      {/* 4 Cards Principais (Faturamento, Lucro Bruto & Margem, Vendas Realizadas, Ticket Médio) */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-2xl border bg-card p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Faturamento líquido</span>
            <DollarSign className="h-4 w-4 text-blue-500" />
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            {brl(metrics.revenue)}
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <DeltaBadge value={metrics.revenueDeltaPct} />
            <span className="text-[11px] text-muted-foreground">
              {currentPeriodMeta.compareLabel}
            </span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            Bruto {brl(metrics.grossRevenue)} − devoluções {brl(metrics.refundsDeduction)} · Online{" "}
            {brl(metrics.onlineNetRevenue)}
          </div>
        </div>

        {canViewProfits && (
          <div className="rounded-2xl border bg-card p-5 shadow-xs">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              <span>Lucro bruto</span>
              <Badge variant="secondary" className="text-[11px] font-bold">
                Margem {percentBR(metrics.marginPct, 1)}
              </Badge>
            </div>
            <div className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
              {brl(metrics.grossProfit)}
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <DeltaBadge value={metrics.grossProfitDeltaPct} />
              <span className="text-[11px] text-muted-foreground">
                {currentPeriodMeta.compareLabel}
              </span>
            </div>
          </div>
        )}

        <div className="rounded-2xl border bg-card p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Vendas realizadas</span>
            <ShoppingBag className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            {metrics.salesCount}
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <DeltaBadge value={metrics.salesCountDelta} isCount />
            <span className="text-[11px] text-muted-foreground">
              {currentPeriodMeta.compareLabel}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border bg-card p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>Ticket médio</span>
            <Receipt className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            {brl(metrics.avgTicket)}
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <DeltaBadge value={metrics.avgTicketDeltaPct} />
            <span className="text-[11px] text-muted-foreground">
              {currentPeriodMeta.compareLabel}
            </span>
          </div>
        </div>
      </div>

      {/* Gráficos Principais: Faturamento (Barras) + Formas de Pagamento (Rosca) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <RevenueBarChart
            title={
              period === "today"
                ? "Faturamento líquido por faixa de horário"
                : "Faturamento líquido no período"
            }
            series={metrics.chartSeries}
          />
        </div>
        <div>
          <PaymentDonutChart items={metrics.paymentBreakdown} />
        </div>
      </div>

      {/* Fluxo de Caixa Resumido */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="rounded-2xl border bg-card p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-muted-foreground">Entradas no Período</div>
            <div className="text-lg font-bold text-emerald-500 mt-0.5">
              {brl(metrics.cashInflows)}
            </div>
          </div>
          <Wallet className="h-5 w-5 text-emerald-500" />
        </div>
        <div className="rounded-2xl border bg-card p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-muted-foreground">Saídas da Gaveta (sangria/estorno)</div>
            <div className="text-lg font-bold text-rose-500 mt-0.5">
              {brl(metrics.cashOutflows)}
            </div>
          </div>
          <Wallet className="h-5 w-5 text-rose-500" />
        </div>
        <div className="rounded-2xl border bg-card p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-muted-foreground">Movimento Líquido da Gaveta</div>
            <div className="text-lg font-bold text-primary mt-0.5">{brl(metrics.cashBalance)}</div>
          </div>
          <Wallet className="h-5 w-5 text-primary" />
        </div>
      </div>
      {/* Rankings Operacionais: Mais Vendidos, Estoque Parado, Operadores e Horários de Pico */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Produtos Mais Vendidos */}
        <div className="rounded-2xl border bg-card p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-bold flex items-center gap-2">
              <Flame className="h-4 w-4 text-orange-500" />
              Produtos mais vendidos
            </h3>
            <span className="text-xs text-muted-foreground">Por faturamento</span>
          </div>

          {metrics.topProducts.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Sem vendas no período selecionado.
            </p>
          ) : (
            <div className="divide-y">
              {metrics.topProducts.map((p, idx) => (
                <div key={p.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div className="min-w-0 pr-3">
                    <div className="font-semibold truncate">
                      <span className="text-muted-foreground mr-1.5">#{idx + 1}</span>
                      {p.name}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {p.qty} un. vendidas
                      {canViewProfits ? ` · Lucro est. ${brl(p.profit)}` : ""}
                    </div>
                  </div>
                  <div className="font-bold text-primary shrink-0">{brl(p.revenue)}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Estoque Parado (>= 15 dias sem saída) */}
        <div className="rounded-2xl border bg-card p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-bold flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-500" />
              Estoque parado (15+ dias sem venda)
            </h3>
            <span className="text-xs text-muted-foreground">Capital imobilizado</span>
          </div>

          {metrics.stagnantProducts.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Ótimo! Nenhum produto com estoque parado há mais de 15 dias.
            </p>
          ) : (
            <div className="divide-y">
              {metrics.stagnantProducts.map((p) => (
                <div key={p.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div className="min-w-0 pr-3">
                    <div className="font-semibold truncate">{p.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {p.stock} un. em estoque ·{" "}
                      {p.daysSinceLastSale === null
                        ? "Sem vendas registradas"
                        : `Última saída há ${p.daysSinceLastSale}d`}
                    </div>
                  </div>
                  {canViewCosts && (
                    <div className="text-right shrink-0">
                      <div className="font-bold text-amber-500">{brl(p.totalCost)}</div>
                      <div className="text-[10px] text-muted-foreground">custo parado</div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Desempenho dos Operadores */}
        <div className="rounded-2xl border bg-card p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-bold flex items-center gap-2">
              <Users className="h-4 w-4 text-blue-500" />
              Desempenho dos operadores
            </h3>
            <span className="text-xs text-muted-foreground">Ranking por receita</span>
          </div>

          {metrics.operators.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Nenhuma venda registrada no período.
            </p>
          ) : (
            <div className="divide-y">
              {metrics.operators.map((op) => (
                <div key={op.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div className="min-w-0 pr-3">
                    <div className="font-semibold truncate">{op.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {plural(op.salesCount, "venda", "vendas")} · Ticket médio {brl(op.avgTicket)}
                    </div>
                  </div>
                  <div className="font-bold shrink-0">{brl(op.revenue)}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Horários de Pico */}
        <div className="rounded-2xl border bg-card p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-base font-bold flex items-center gap-2">
              <Clock className="h-4 w-4 text-emerald-500" />
              Horários de pico
            </h3>
            <span className="text-xs text-muted-foreground">Maior fluxo de clientes</span>
          </div>

          {metrics.peakHours.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted-foreground">
              Sem movimento registrado no período.
            </p>
          ) : (
            <div className="divide-y">
              {metrics.peakHours.map((slot, idx) => (
                <div
                  key={slot.hourLabel}
                  className="flex items-center justify-between py-2.5 text-sm"
                >
                  <div className="flex items-center gap-2.5">
                    <Badge
                      variant={idx === 0 ? "default" : "secondary"}
                      className="font-mono text-xs"
                    >
                      {slot.hourLabel}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {plural(slot.count, "venda", "vendas")}
                    </span>
                  </div>
                  <div className="font-bold text-emerald-500">{brl(slot.revenue)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
