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
  Barcode,
  DollarSign,
  Download,
  ShieldCheck,
  ExternalLink,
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
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [terminalNameInput, setTerminalNameInput] = useState("");
  const [barcodeTestValue, setBarcodeTestValue] = useState("");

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
    if (station?.terminalLabel && !terminalNameInput) {
      setTerminalNameInput(station.terminalLabel);
    }
  }, [station?.terminalLabel, terminalNameInput]);

  useEffect(() => {
    if (!desktop || !window.nexaDesktop) return;
    return window.nexaDesktop.onUpdateStatus((data) => {
      setUpdateInfo(data);
      if (data.status === "recovered_crash" && data.message) {
        toast.warning(data.message);
      }
    });
  }, [desktop]);

  if (!desktop || !station) {
    return (
      <div className="rounded-2xl border bg-card p-5 space-y-2">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Monitor className="h-4 w-4 text-primary" />
          Estação Desktop Windows (NexaPDV.exe)
        </div>
        <p className="text-xs text-muted-foreground">
          Você está acessando pelo navegador web. No aplicativo desktop instalado no caixa Windows,
          este painel libera seleção direta de impressoras térmicas (58mm/80mm), abertura de gaveta
          RJ11, inicialização automática com o Windows, canais de atualização (Estável/Beta) e
          diagnóstico offline sanitizado.
        </p>
      </div>
    );
  }

  const activeStation = station;

  async function handleSaveTerminalSetup() {
    await window.nexaDesktop!.saveTerminalConfig({
      terminalLabel: terminalNameInput || "Caixa Principal",
      setupCompleted: true,
    });
    toast.success("Identificação e configuração inicial do terminal salvas!");
    qc.invalidateQueries({ queryKey: ["desktop-station-info"] });
  }

  async function handleToggleStartup(next: boolean) {
    const res = await window.nexaDesktop!.setOpenAtLogin(next);
    toast.success(
      res.openAtLogin
        ? "NexaPDV configurado para iniciar automaticamente com o Windows!"
        : "Inicialização automática desativada.",
    );
    qc.invalidateQueries({ queryKey: ["desktop-station-info"] });
  }

  async function handleSavePrinter(patch: Partial<typeof activeStation.printerPrefs>) {
    await window.nexaDesktop!.savePrinterPrefs(patch);
    if (patch.paperWidth) {
      try {
        localStorage.setItem("nexapdv:paper-width", patch.paperWidth);
      } catch {
        // localStorage indisponível: a preferência já foi salva na estação.
      }
    }
    toast.success("Preferências de impressão salvas nesta estação!");
    qc.invalidateQueries({ queryKey: ["desktop-station-info"] });
  }

  async function handleTestPrint() {
    setTestingPrint(true);
    try {
      const is58 = activeStation.printerPrefs.paperWidth === "58mm";
      const html = `
        <html><head><style>@page{size:${is58 ? "58mm" : "80mm"} auto;margin:0}*{box-sizing:border-box;max-width:100%;min-width:0}html,body{width:100%;margin:0;padding:0;overflow:hidden}.stage{width:min(${is58 ? "58mm" : "80mm"},100%);margin:0;display:flex;justify-content:center;overflow:hidden;container-type:inline-size}.t{width:min(${is58 ? "40mm" : "62mm"},calc(100% - 10mm));margin:0 auto;padding:2.5mm 1.5mm;font-family:Arial,Helvetica,sans-serif;font-weight:700;color:#000;font-size:${is58 ? "clamp(8px,4.6cqw,10.5px)" : "clamp(9.5px,3.8cqw,11.5px)"};overflow-wrap:anywhere}</style></head><body><div class="stage"><div class="t">
          <div style="text-align:center;font-weight:bold;">NEXAPDV — TESTE DE ESTAÇÃO</div>
          <div style="text-align:center;">${activeStation.terminalLabel || "Caixa"} (${activeStation.terminalId})</div>
          <hr style="border-top:1px dashed #000;"/>
          <div>Impressora Cupom: ${activeStation.printerPrefs.receiptPrinter || "Padrão do Windows"}</div>
          <div>Impressora Cozinha: ${activeStation.printerPrefs.kitchenPrinter || "Mesma do Cupom"}</div>
          <div>Bobina Térmica: ${activeStation.printerPrefs.paperWidth}</div>
          <div>Canal Release: ${(activeStation.releaseChannel || "stable").toUpperCase()}</div>
          <div>Data/Hora: ${new Date().toLocaleString("pt-BR")}</div>
          <hr style="border-top:1px dashed #000;"/>
          <div style="text-align:center;font-weight:bold;">Impressão silenciosa OK!</div>
        </div></div></body></html>
      `;
      const res = await window.nexaDesktop!.printSilent({ html, target: "receipt" });
      if (res?.ok) {
        toast.success("Cupom de teste enviado para a impressora!");
      } else {
        toast.error(res?.error || "A impressora não respondeu ao teste.");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao imprimir teste.");
    } finally {
      setTestingPrint(false);
    }
  }

  async function handleTestCashDrawer() {
    const res = await window.nexaDesktop!.openCashDrawer();
    if (res?.ok) {
      toast.success(`Pulso de abertura de gaveta enviado para ${res.printer}!`);
    } else {
      toast.error(res?.error || "Não foi possível acionar a gaveta.");
    }
  }

  async function handleChangeChannel(channel: "stable" | "beta") {
    await window.nexaDesktop!.setReleaseChannel(channel);
    toast.success(
      channel === "beta"
        ? "Terminal inscrito no canal BETA (piloto)."
        : "Terminal configurado no canal ESTÁVEL (produção).",
    );
    qc.invalidateQueries({ queryKey: ["desktop-station-info"] });
  }

  async function handleCheckUpdate() {
    setCheckingUpdate(true);
    try {
      const res = await window.nexaDesktop!.checkForUpdates();
      if (res?.updateInfo?.version && res.updateInfo.version !== activeStation.appVersion) {
        toast.info(
          `Nova versão v${res.updateInfo.version} disponível no canal ${res.channel.toUpperCase()}!`,
        );
      } else {
        toast.success(
          res?.message || `Estação já está na versão mais recente (v${activeStation.appVersion}).`,
        );
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao verificar atualizações.");
    } finally {
      setCheckingUpdate(false);
    }
  }

  async function handleDiagnostics() {
    const res = await window.nexaDesktop!.runDiagnostics();
    setDiagnostics(res);
    toast.success("Diagnóstico da estação concluído!");
  }

  async function handleExportSanitizedReport() {
    const report = await window.nexaDesktop!.exportSanitizedDiagnostics();
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nexapdv-diagnostico-${activeStation.terminalId}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Relatório técnico sanitizado exportado (sem senhas, tokens ou dados pessoais)!");
  }

  async function handleLoadLogs() {
    const lines = await window.nexaDesktop!.getLogs();
    setLogs(lines);
    setShowLogs(true);
  }
  return (
    <div className="rounded-2xl border bg-card p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Monitor className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold">Estação Desktop Windows</h3>
              <Badge variant="secondary" className="text-[11px]">
                v{station.appVersion}
              </Badge>
              <Badge variant="outline" className="text-[11px] uppercase">
                Canal: {station.releaseChannel || "stable"}
              </Badge>
              {station.setupCompleted && (
                <Badge className="bg-emerald-500/15 text-emerald-500 border-emerald-500/30 text-[11px]">
                  Terminal Homologado
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              ID: <span className="font-mono font-medium">{station.terminalId}</span> • Motor:{" "}
              <span className="font-medium uppercase">{station.dbEngine}</span> (Schema v
              {station.schemaVersion || 2})
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {updateInfo?.status === "downloaded" ? (
            <Button
              size="sm"
              onClick={async () => {
                const r = await window.nexaDesktop!.installUpdateNow();
                if (!r.ok && r.error) toast.error(r.error);
              }}
              className="gap-1.5"
            >
              <DownloadCloud className="h-4 w-4" />
              Instalar v{updateInfo.version} agora
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={checkingUpdate}
              onClick={handleCheckUpdate}
              className="text-xs gap-1.5"
            >
              <DownloadCloud className="h-3.5 w-3.5" />
              {checkingUpdate ? "Verificando..." : "Verificar Atualização"}
            </Button>
          )}
          <a
            href="https://nexapdv.tech"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground px-2 py-1"
          >
            Changelog <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      <div className="rounded-xl border bg-muted/20 p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
          <ShieldCheck className="h-4 w-4 text-primary" />
          Identificação do Terminal & Canal de Distribuição
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <label className="text-xs font-medium">Nome do Caixa / Ponto de Venda</label>
            <input
              type="text"
              className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
              placeholder="Ex: Caixa 01 - Frente"
              value={terminalNameInput}
              onChange={(e) => setTerminalNameInput(e.target.value)}
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium">Canal de Atualização (Hostinger)</label>
            <select
              className="w-full rounded-lg border bg-background px-3 py-2 text-xs"
              value={station.releaseChannel || "stable"}
              onChange={(e) => handleChangeChannel(e.target.value as "stable" | "beta")}
            >
              <option value="stable">Estável (Produção — Recomendado)</option>
              <option value="beta">Beta (Terminais Piloto / Testes)</option>
            </select>
          </div>

          <div className="flex items-end">
            <Button
              type="button"
              size="sm"
              onClick={handleSaveTerminalSetup}
              className="w-full text-xs"
            >
              Salvar Configuração do Terminal
            </Button>
          </div>
        </div>
      </div>

      <div className="rounded-xl border bg-muted/30 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <Printer className="h-4 w-4 text-primary" />
            Impressoras Térmicas (58mm / 80mm) & Gaveta RJ11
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
                <option value="80mm">80mm (Padrão)</option>
                <option value="58mm">58mm (Compacta)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleTestCashDrawer}
              className="text-xs gap-1.5"
            >
              <DollarSign className="h-3.5 w-3.5" />
              Testar Gaveta
            </Button>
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
      </div>

      <div className="rounded-xl border bg-muted/20 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs">
          <Barcode className="h-4 w-4 text-primary shrink-0" />
          <span>
            <strong>Teste de Leitor USB / Sem Fio (HID):</strong> clique no campo ao lado e bipe
            qualquer código EAN-13.
          </span>
        </div>
        <input
          type="text"
          className="w-56 rounded-lg border bg-background px-3 py-1.5 text-xs font-mono"
          placeholder="Aguardando bipagem..."
          value={barcodeTestValue}
          onChange={(e) => setBarcodeTestValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && barcodeTestValue.trim()) {
              toast.success(`Leitor OK! Código lido: ${barcodeTestValue.trim()}`);
              setBarcodeTestValue("");
            }
          }}
        />
      </div>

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
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="text-xs gap-1.5"
            onClick={handleDiagnostics}
          >
            <Activity className="h-3.5 w-3.5" />
            Diagnóstico
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="text-xs gap-1.5"
            onClick={handleExportSanitizedReport}
          >
            <Download className="h-3.5 w-3.5" />
            Exportar Relatório
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="text-xs gap-1.5"
            onClick={handleLoadLogs}
          >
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

      {diagnostics && (
        <div className="rounded-xl border bg-muted/40 p-3 text-xs grid gap-2 sm:grid-cols-3">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            Banco Local:{" "}
            <strong>{diagnostics.dbOk ? `OK (${diagnostics.dbEngine})` : "Erro"}</strong>
          </div>
          <div>
            Internet / Nuvem:{" "}
            <strong>{diagnostics.internetOnline ? "Online" : "Modo Offline"}</strong>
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

      {showLogs && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold">
              Últimos eventos da estação ({logs.length} linhas — sanitizados)
            </span>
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
