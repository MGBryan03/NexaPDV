import { useMemo, useState } from "react";
import { FeatureGate } from "@/components/FeatureGate";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  FileSpreadsheet,
  FileText,
  Download,
  Search,
  ChevronLeft,
  ChevronRight,
  BarChart2,
  Shield,
} from "lucide-react";
import { REPORT_CATALOG, fetchSmartReport, type ReportType } from "@/services/reports.service";
import { exportReportCsv, exportReportExcel, exportReportPdf } from "@/utils/reportExport";
import { usePermissions } from "@/hooks/usePermissions";
import { PageLoadingSkeleton, PageErrorState } from "@/components/PageFeedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errMsg, plural } from "@/utils/format";

export const Route = createFileRoute("/_authenticated/relatorios")({
  head: () => ({ meta: [{ title: "Relatórios Inteligentes — NexaPDV" }] }),
  component: () => (
    <FeatureGate module="relatorios">
      <SmartReportsPage />
    </FeatureGate>
  ),
});

function formatIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const PAGE_SIZE = 15;

function SmartReportsPage() {
  const {
    canViewCosts,
    canViewProfits,
    canConfigureCompany,
    isLoading: loadingPerms,
  } = usePermissions();

  const todayStr = useMemo(() => formatIsoDate(new Date()), []);
  const sevenDaysAgoStr = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return formatIsoDate(d);
  }, []);

  const [selectedReport, setSelectedReport] = useState<ReportType>("vendas");
  const [startDate, setStartDate] = useState<string>(sevenDaysAgoStr);
  const [endDate, setEndDate] = useState<string>(todayStr);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [page, setPage] = useState<number>(1);

  const allowedReports = useMemo(
    () =>
      REPORT_CATALOG.filter(
        (item) =>
          (!item.requiresCostPermission || canViewCosts) &&
          // Lucratividade é lucro: exige can_view_profits, não só custos.
          (item.id !== "lucratividade" || canViewProfits),
      ),
    [canViewCosts, canViewProfits],
  );

  const activeReportType: ReportType = allowedReports.some((r) => r.id === selectedReport)
    ? selectedReport
    : allowedReports[0]?.id || "vendas";

  // Mesmo critério do menu (access-matrix).
  const canAccessReports = canViewCosts || canViewProfits || canConfigureCompany;

  const {
    data: report,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ["smart-report", activeReportType, startDate, endDate, canViewCosts],
    queryFn: () => fetchSmartReport(activeReportType, startDate, endDate, canViewCosts),
    enabled: canAccessReports && Boolean(startDate) && Boolean(endDate),
  });

  const filteredRows = useMemo(() => {
    if (!report) return [];
    const q = searchTerm.trim().toLowerCase();
    if (!q) return report.rows;
    return report.rows.filter((row) =>
      Object.values(row).some((val) =>
        String(val ?? "")
          .toLowerCase()
          .includes(q),
      ),
    );
  }, [report, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedRows = useMemo(() => {
    const startIdx = (safePage - 1) * PAGE_SIZE;
    return filteredRows.slice(startIdx, startIdx + PAGE_SIZE);
  }, [filteredRows, safePage]);

  function applyQuickRange(daysBack: number | "month") {
    const end = new Date();
    const start = new Date();
    if (daysBack === "month") {
      start.setDate(1);
    } else {
      start.setDate(start.getDate() - daysBack);
    }
    setStartDate(formatIsoDate(start));
    setEndDate(formatIsoDate(end));
    setPage(1);
  }

  if (loadingPerms) return <PageLoadingSkeleton rows={5} cards={3} />;

  if (!canAccessReports) {
    return (
      <div className="flex h-[70vh] flex-col items-center justify-center gap-3 text-center p-6">
        <Shield className="h-12 w-12 text-destructive" />
        <h1 className="text-2xl font-bold uppercase">Acesso Restrito</h1>
        <p className="text-sm text-muted-foreground">
          Você não possui permissão para acessar os relatórios.
        </p>
      </div>
    );
  }
  const subtitle = `Período: ${startDate.split("-").reverse().join("/")} até ${endDate.split("-").reverse().join("/")}`;

  return (
    <div className="mx-auto max-w-7xl space-y-5 nexa-animate-in">
      {/* Cabeçalho + Botões de Exportação */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl flex items-center gap-2">
            <BarChart2 className="h-6 w-6 text-primary" />
            Relatórios Inteligentes
          </h1>
          <p className="text-xs text-muted-foreground sm:text-sm">
            Análises gerenciais com filtros por período, paginação e exportação oficial
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!report || filteredRows.length === 0}
            onClick={() =>
              report &&
              exportReportCsv(
                `${report.title}-${startDate}-a-${endDate}`,
                report.columns,
                filteredRows,
              )
            }
          >
            <Download className="h-4 w-4 mr-1.5" />
            CSV
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!report || filteredRows.length === 0}
            onClick={() =>
              report &&
              exportReportExcel(
                `Relatório de ${report.title}`,
                subtitle,
                report.columns,
                filteredRows,
              )
            }
          >
            <FileSpreadsheet className="h-4 w-4 mr-1.5 text-emerald-500" />
            Excel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!report || filteredRows.length === 0}
            onClick={() =>
              report &&
              exportReportPdf(
                `Relatório de ${report.title}`,
                subtitle,
                report.summary,
                report.columns,
                filteredRows,
              )
            }
          >
            <FileText className="h-4 w-4 mr-1.5" />
            Exportar PDF
          </Button>
        </div>
      </div>

      {/* Catálogo dos 11 Relatórios */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {allowedReports.map((item) => {
          const active = item.id === activeReportType;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSelectedReport(item.id);
                setSearchTerm("");
                setPage(1);
              }}
              className={`rounded-xl border p-3 text-left transition cursor-pointer ${
                active
                  ? "border-primary bg-primary/10 shadow-xs"
                  : "bg-card hover:border-primary/50"
              }`}
            >
              <div className={`text-xs font-bold ${active ? "text-primary" : "text-foreground"}`}>
                {item.title}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground line-clamp-1">
                {item.description}
              </div>
            </button>
          );
        })}
      </div>

      {/* Barra de Filtros (Atalhos de Data + Período + Busca) */}
      <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-wrap items-end gap-2.5">
          <div>
            <label className="block text-[11px] font-medium text-muted-foreground mb-1">
              Data Inicial
            </label>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
              className="h-9 w-36 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-muted-foreground mb-1">
              Data Final
            </label>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
              className="h-9 w-36 text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 text-xs"
              onClick={() => applyQuickRange(0)}
            >
              Hoje
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 text-xs"
              onClick={() => applyQuickRange(6)}
            >
              7 Dias
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 text-xs"
              onClick={() => applyQuickRange(29)}
            >
              30 Dias
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 text-xs"
              onClick={() => applyQuickRange("month")}
            >
              Mês Atual
            </Button>
          </div>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            placeholder="Filtrar resultados na tabela..."
            className="h-9 pl-9 text-xs"
          />
        </div>
      </div>

      {/* Conteúdo do Relatório */}
      {isLoading ? (
        <PageLoadingSkeleton rows={6} cards={3} />
      ) : isError || !report ? (
        <PageErrorState
          title="Erro ao gerar relatório"
          message={errMsg(error)}
          onRetry={() => refetch()}
        />
      ) : (
        <>
          {/* Totalizadores do Relatório */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {report.summary.map((s) => (
              <div key={s.label} className="rounded-xl border bg-card p-4">
                <div className="text-xs text-muted-foreground">{s.label}</div>
                <div className="mt-1 text-xl font-bold text-primary">{s.value}</div>
              </div>
            ))}
          </div>

          {/* Tabela com Paginação */}
          <div className="rounded-2xl border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b bg-muted/40 text-xs uppercase text-muted-foreground">
                  <tr>
                    {report.columns.map((col) => (
                      <th
                        key={col.key}
                        className="px-4 py-3 text-left font-semibold whitespace-nowrap"
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {paginatedRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={report.columns.length}
                        className="px-4 py-10 text-center text-sm text-muted-foreground"
                      >
                        Nenhum registro encontrado para os filtros selecionados.
                      </td>
                    </tr>
                  ) : (
                    paginatedRows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-muted/30 transition-colors">
                        {report.columns.map((col) => (
                          <td key={col.key} className="px-4 py-3 whitespace-nowrap">
                            {row[col.key]}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Rodapé de Paginação */}
            <div className="flex flex-col gap-2 border-t px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              <div>
                Exibindo <strong>{paginatedRows.length}</strong> de{" "}
                <strong>{plural(filteredRows.length, "registro", "registros")}</strong>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-4 w-4 mr-1" />
                  Anterior
                </Button>
                <span className="font-medium text-foreground">
                  Página {safePage} de {totalPages}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  Próxima
                  <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
