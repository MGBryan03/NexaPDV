import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Monitor,
  Printer,
  Power,
  Activity,
  FileText,
  FolderOpen,
  DownloadCloud,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import {
  isDesktopApp,
  type DesktopDiagnosticsResult,
  type DesktopUpdateStatus,
} from "@/services/desktop-runtime.service";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

export function DesktopStationPanel() {
  const qc = useQueryClient();
  const desktop = isDesktopApp();

  const [diagnostics, setDiagnostics] = useState<DesktopDiagnosticsResult | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [showLogs, setShowLogs] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<DesktopUpdateStatus | null>(null);
  const [testingPrint, setTestingPrint] = useState(false);

  const { data: station } = useQuery({
    queryKey: ["desktop-station-info"],
    queryFn: () => window.nexaDesktop!.getStationInfo(),
    enabled: desktop,
  });

  const { data: printers = [], refetch: refetchPrinters } = useQuery({
    queryKey: ["desktop-printers"],
    queryFn: () => window.nexaDesktop!.listPrinters(),
    enabled: desktop,
  });

  useEffect(() => {
    if (!desktop || !window.nexaDesktop) return;
    return window.nexaDesktop.onUpdateStatus((data) => setUpdateInfo(data));
  }, [desktop]);

  if (!desktop || !station) {
    return (
      <div className="rounded-2xl border bg-card p-5 space-y-2">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Monitor className="h-4 w-4 text-primary" />
          Estação Desktop Windows (NexaPDV.exe)
        </div>
        <p className="text-xs text-muted-foreground">
          Você está acessando pelo navegador web. No aplicativo desktop instalado no caixa Windows, este painel libera seleção direta de impressoras térmicas, impressão silenciosa sem diálogo, inicialização automática com o Windows e diagnóstico offline.
        </p>
      </div>
    );
  }

  const activeStation = station;

  async function handleToggleStartup(next: boolean) {
    const res = await window.nexaDesktop!.setOpenAtLogin(next);
    toast.success(
      res.openAtLogin
        ? "NexaPDV configurado para iniciar automaticamente com o Windows!"
        : "Inicialização automática desativada."
    );
    qc.invalidateQueries({ queryKey: ["desktop-station-info"] });
  }

  async function handleSavePrinter(patch: Partial<typeof activeStation.printerPrefs>) {
    await window.nexaDesktop!.savePrinterPrefs(patch);
    toast.success("Preferências de impressão salvas nesta estação!");
    qc.invalidateQueries({ queryKey: ["desktop-station-info"] });
  }

  async function handleTestPrint() {
    setTestingPrint(true);
    try {
      const html = `
        <html><body style="font-family:monospace;font-size:12px;width:270px;margin:0;padding:8px;">
          <div style="text-align:center;font-weight:bold;">NEXAPDV — TESTE DE ESTAÇÃO</div>
          <div style="text-align:center;">Terminal: ${activeStation.terminalId}</div>
          <hr/>
          <div>Impressora Cupom: ${activeStation.printerPrefs.receiptPrinter || "Padrão do Windows"}</div>
          <div>Impressora Cozinha: ${activeStation.printerPrefs.kitchenPrinter || "Mesma do Cupom"}</div>
          <div>Largura Papel: ${activeStation.printerPrefs.paperWidth}</div>
          <div>Data/Hora: ${new Date().toLocaleString("pt-BR")}</div>
          <hr/>
          <div style="text-align:center;">Impressão silenciosa OK!</div>
        </body></html>
      `;
      await window.nexaDesktop!.printSilent({ html, target: "receipt" });
      toast.success("Cupom de teste enviado para a impressora!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao imprimir teste.");
    } finally {
      setTestingPrint(false);
    }
  }

  async function handleDiagnostics() {
    const res = await window.nexaDesktop!.runDiagnostics();
    setDiagnostics(res);
    toast.success("Diagnóstico da estação concluído!");
  }

  async function handleLoadLogs() {
    const lines = await window.nexaDesktop!.getLogs();
    setLogs(lines);
    setShowLogs(true);
  }
  return (
    <div className="rounded-2xl border bg-card p-5 space-y-5">
      {/* Cabeçalho e Status da Estação */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Monitor className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold">Estação Desktop Windows</h3>
              <Badge variant="secondary" className="text-[11px]">
                v{station.appVersion}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Terminal: <span className="font-mono font-medium">{station.terminalId}</span> • Banco:{" "}
              <span className="font-medium uppercase">{station.dbEngine}</span>
            </p>
          </div>
        </div>

        {/* Alerta de Atualização Automática */}
        {updateInfo?.status === "downloaded" && (
          <Button
            size="sm"
            onClick={() => window.nexaDesktop!.installUpdateNow()}
            className="gap-1.5"
          >
            <DownloadCloud className="h-4 w-4" />
            Instalar v{updateInfo.version} agora
          </Button>
        )}
        {updateInfo?.status === "downloading" && (
          <Badge variant="outline" className="text-xs">
            Baixando atualização: {Math.round(updateInfo.percent || 0)}%
          </Badge>
        )}
      </div>

      {/* Configuração de Impressoras Térmicas */}
      <div className="rounded-xl border bg-muted/30 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <Printer className="h-4 w-4 text-primary" />
            Impressoras Térmicas & Cupom
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 text-xs gap-1"
            onClick={() => refetchPrinters()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Atualizar lista
          </Button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <label className="text-xs font-medium">Impressora Principal (Balcão/Caixa)</label>
            <select
              className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
              value={station.printerPrefs.receiptPrinter}
              onChange={(e) => handleSavePrinter({ receiptPrinter: e.target.value })}
            >
              <option value="">Padrão do Windows</option>
              {printers.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.displayName || p.name} {p.isDefault ? "(Padrão)" : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Impressora Cozinha / Bar (Comandas)</label>
            <select
              className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
              value={station.printerPrefs.kitchenPrinter}
              onChange={(e) => handleSavePrinter({ kitchenPrinter: e.target.value })}
            >
              <option value="">Usar mesma do Caixa</option>
              {printers.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.displayName || p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={station.printerPrefs.silentPrint}
                onChange={(e) => handleSavePrinter({ silentPrint: e.target.checked })}
                className="rounded border-input"
              />
              Impressão silenciosa (direto sem janela do Windows)
            </label>

            <div className="flex items-center gap-1.5 text-xs">
              <span>Bobina:</span>
              <select
                className="rounded-md border bg-background px-2 py-1 text-xs"
                value={station.printerPrefs.paperWidth}
                onChange={(e) =>
                  handleSavePrinter({ paperWidth: e.target.value as "80mm" | "58mm" })
                }
              >
                <option value="80mm">80mm</option>
                <option value="58mm">58mm</option>
              </select>
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={testingPrint}
            onClick={handleTestPrint}
            className="text-xs"
          >
            {testingPrint ? "Imprimindo..." : "Imprimir Cupom Teste"}
          </Button>
        </div>
      </div>

      {/* Inicialização Automática + Ações de Suporte */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t">
        <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
          <Power className="h-4 w-4 text-primary" />
          <input
            type="checkbox"
            checked={station.openAtLogin}
            onChange={(e) => handleToggleStartup(e.target.checked)}
            className="rounded border-input"
          />
          Abrir NexaPDV automaticamente ao ligar o Windows
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="outline" className="text-xs gap-1.5" onClick={handleDiagnostics}>
            <Activity className="h-3.5 w-3.5" />
            Diagnóstico
          </Button>
          <Button type="button" size="sm" variant="outline" className="text-xs gap-1.5" onClick={handleLoadLogs}>
            <FileText className="h-3.5 w-3.5" />
            Ver Logs
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="text-xs gap-1.5"
            onClick={() => window.nexaDesktop!.openLogsFolder()}
          >
            <FolderOpen className="h-3.5 w-3.5" />
            Pasta
          </Button>
        </div>
      </div>

      {/* Resultado do Diagnóstico */}
      {diagnostics && (
        <div className="rounded-xl border bg-muted/40 p-3 text-xs grid gap-2 sm:grid-cols-3">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            Banco Local: <strong>{diagnostics.dbOk ? "OK (SQLite)" : "Erro"}</strong>
          </div>
          <div>
            Internet / Nuvem: <strong>{diagnostics.internetOnline ? "Online" : "Modo Offline"}</strong>
          </div>
          <div>
            Impressoras detectadas: <strong>{diagnostics.printersCount}</strong>
          </div>
          <div>
            Memória RAM em uso: <strong>{diagnostics.memoryMb} MB</strong>
          </div>
          <div>
            Tempo ativo: <strong>{Math.floor(diagnostics.uptimeSec / 60)} min</strong>
          </div>
          <div className="text-muted-foreground">
            Verificado: {new Date(diagnostics.checkedAt).toLocaleTimeString("pt-BR")}
          </div>
        </div>
      )}

      {/* Visualizador Rápido de Logs */}
      {showLogs && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold">Últimos eventos da estação ({logs.length} linhas)</span>
            <button
              type="button"
              onClick={() => setShowLogs(false)}
              className="text-muted-foreground hover:underline"
            >
              Fechar
            </button>
          </div>
          <pre className="max-h-48 overflow-auto rounded-xl bg-zinc-950 p-3 text-[11px] font-mono text-zinc-200">
            {logs.length ? logs.join("\n") : "Nenhum log registrado ainda."}
          </pre>
        </div>
      )}
    </div>
  );
}