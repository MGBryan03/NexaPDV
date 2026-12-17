import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, CloudOff, RefreshCw, Wifi } from "lucide-react";
import { toast } from "sonner";
import {
  OfflineQueueItem,
  getOfflineEngineInfo,
  listOfflineQueue,
  refreshOfflineLicenseAndCatalog,
  syncPendingOfflineOperations,
} from "@/services/offline-sync.service";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { brl } from "@/utils/format";
import { offlineStatusLabel, summarizeOfflineQueue } from "@/lib/offline-rules";
import { usePermissions } from "@/hooks/usePermissions";

export function OfflineSyncIndicator() {
  const { featureAccess, offlineAuthorized } = usePermissions();
  const [online, setOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [syncing, setSyncing] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [engineInfo, setEngineInfo] = useState<{ engine: string; terminalId: string }>({
    engine: "...",
    terminalId: "",
  });
  const [queue, setQueue] = useState<OfflineQueueItem[]>([]);
  const [syncError, setSyncError] = useState(false);
  const syncingRef = useRef(false);
  const lastCatalogRefreshRef = useRef(0);

  async function refreshState() {
    const [info, items] = await Promise.all([getOfflineEngineInfo(), listOfflineQueue()]);
    setEngineInfo(info);
    setQueue(items);
    return items;
  }

  async function runSync(silent = false, forceManual = false) {
    if (!navigator.onLine) {
      if (!silent)
        toast.warning("Sem conexão com a internet. As vendas continuam salvas localmente.");
      return;
    }
    // QA 17/12: sem trava/timeout o header ficava "Sincronizando..."
    // para sempre e rodava a cada 30s mesmo com fila vazia.
    if (syncingRef.current) return;
    const items = await refreshState().catch(() => queue);
    const pending = summarizeOfflineQueue(items).pending;
    if (!forceManual && pending === 0) {
      if (Date.now() - lastCatalogRefreshRef.current > 10 * 60_000) {
        lastCatalogRefreshRef.current = Date.now();
        refreshOfflineLicenseAndCatalog().catch(() => {});
      }
      if (!silent) toast.info("Tudo sincronizado com a nuvem.");
      return;
    }
    syncingRef.current = true;
    try {
      setSyncing(true);
      setSyncError(false);
      const res = await Promise.race([
        syncPendingOfflineOperations(forceManual),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("Tempo esgotado na sincronização.")), 20_000),
        ),
      ]);
      await refreshState();
      if (res.synced > 0 || res.conflicts > 0 || res.recovered > 0 || res.manualReview > 0) {
        toast.success(
          `Sincronização concluída: ${res.synced} venda(s) enviada(s)` +
            (res.recovered > 0 ? ` · ${res.recovered} operação(ões) recuperada(s)` : "") +
            (res.conflicts > 0
              ? ` · ${res.conflicts} conflito(s) de estoque para tratamento autorizado`
              : "") +
            (res.manualReview > 0 ? ` · ${res.manualReview} em revisão manual` : "") +
            ".",
        );
      } else if (!silent) {
        toast.info("Tudo sincronizado com a nuvem.");
      }
    } catch {
      setSyncError(true);
      if (!silent) toast.error("Falha ao sincronizar. Tentaremos novamente automaticamente.");
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }

  useEffect(() => {
    refreshState();
    if (navigator.onLine) runSync(true);

    const handleOnline = () => {
      setOnline(true);
      toast.info("Conexão restabelecida! Sincronizando operações pendentes...");
      runSync(true);
    };

    const handleOffline = () => {
      setOnline(false);
      toast.warning("Modo Offline ativo: vendas serão gravadas no banco local.");
      refreshState();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    const timer = setInterval(() => {
      if (navigator.onLine) runSync(true);
      else refreshState();
    }, 30000);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      clearInterval(timer);
    };
  }, []);

  // 38.18: conflito gravado pela sincronização é `conflict` (legado:
  // `conflict_stock`); revisão manual também exige atenção visível.
  const summary = summarizeOfflineQueue(queue);
  const pendingCount = summary.pending + summary.syncing;
  const attentionCount = summary.attention;

  // Offline é Enterprise em piloto autorizado: fora dele o motor/fila
  // não aparece. Exceção: fila local com pendência/conflito continua
  // visível para reconciliação, mesmo após downgrade.
  const offlineAccess = featureAccess("offline") || offlineAuthorized;
  if (!offlineAccess && pendingCount === 0 && attentionCount === 0) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          refreshState();
          setModalOpen(true);
        }}
        className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium border transition-colors ${
          !online
            ? "bg-amber-500/15 text-amber-400 border-amber-500/40"
            : attentionCount > 0
              ? "bg-red-500/15 text-red-400 border-red-500/40"
              : pendingCount > 0
                ? "bg-blue-500/15 text-blue-400 border-blue-500/40"
                : "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
        }`}
        title="Clique para inspecionar a fila de sincronização offline"
      >
        {!online ? (
          <CloudOff className="h-3.5 w-3.5" />
        ) : syncing ? (
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
        ) : attentionCount > 0 ? (
          <AlertTriangle className="h-3.5 w-3.5" />
        ) : (
          <Wifi className="h-3.5 w-3.5" />
        )}

        <span>
          {!online
            ? "Offline (Local)"
            : syncing
              ? "Sincronizando..."
              : syncError
                ? "Erro ao sincronizar"
                : attentionCount > 0
                  ? `${attentionCount} Revisão/Conflito`
                  : pendingCount > 0
                    ? `${pendingCount} Pendente(s)`
                    : "Online"}
        </span>
      </button>

      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between gap-2">
              <span>Motor Offline & Sincronização</span>
              <Badge variant="outline">
                {engineInfo.engine} · {engineInfo.terminalId}
              </Badge>
            </DialogTitle>
            <DialogDescription>
              Operações registradas sem internet são salvas localmente com proteção contra
              duplicidade e enviadas automaticamente quando a conexão retorna. Conflitos de estoque
              ficam preservados como divergência para tratamento autorizado — a operação nunca é
              apagada silenciosamente. "Sincronizar Agora" também retenta itens em revisão manual e
              recupera itens presos em sincronização.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-between rounded-lg border p-3 text-sm">
            <div className="flex items-center gap-2">
              {online ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-500" />
              ) : (
                <CloudOff className="h-4 w-4 text-amber-500" />
              )}
              <span>
                Status da Rede:{" "}
                <strong>{online ? "Conectado à Nuvem" : "Sem Internet (Modo Local)"}</strong>
              </span>
            </div>

            <Button size="sm" onClick={() => runSync(false, true)} disabled={!online || syncing}>
              <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
              Sincronizar Agora
            </Button>
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase text-muted-foreground">
              Histórico Recente da Fila Local ({queue.length})
            </h4>
            {queue.length === 0 ? (
              <div className="rounded-lg border p-6 text-center text-xs text-muted-foreground">
                Nenhuma operação offline registrada neste terminal.
              </div>
            ) : (
              <div className="space-y-2">
                {queue
                  .slice()
                  .reverse()
                  .slice(0, 20)
                  .map((item) => (
                    <div
                      key={item.client_operation_id}
                      className="flex flex-col gap-1 rounded-lg border p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] text-muted-foreground">
                          ID: {item.client_operation_id.slice(0, 8)}... ·{" "}
                          {new Date(item.created_at).toLocaleString("pt-BR")}
                        </span>
                        <Badge
                          variant={
                            item.status === "synced" || item.status === "duplicate_ignored"
                              ? "secondary"
                              : ["conflict", "conflict_stock", "manual_review", "error"].includes(
                                    item.status,
                                  )
                                ? "destructive"
                                : "default"
                          }
                        >
                          {offlineStatusLabel(item.status)}
                        </Badge>
                      </div>
                      <div className="flex justify-between font-medium">
                        <span>Venda PDV ({item.payload?.items?.length || 0} item(ns))</span>
                        <span className="text-emerald-500">
                          {brl(Number(item.payload?.total || 0))}
                        </span>
                      </div>
                      {item.last_error && (
                        <p className="text-[11px] text-red-400">{item.last_error}</p>
                      )}
                      {(item.status === "conflict" || item.status === "conflict_stock") && (
                        <p className="text-[11px] text-amber-400">
                          Venda registrada no servidor com divergência de estoque pendente de
                          tratamento autorizado. A operação foi preservada; não apague nem reenvie
                          manualmente.
                        </p>
                      )}
                      {item.status === "manual_review" && (
                        <p className="text-[11px] text-amber-400">
                          Tentativas automáticas esgotadas ({item.attempts}). Use "Sincronizar
                          Agora" para retentar com proteção contra duplicidade.
                        </p>
                      )}
                      {item.status === "syncing" && item.sync_lease && (
                        <p className="text-[11px] text-muted-foreground">
                          Sincronização em andamento (lease até{" "}
                          {new Date(item.sync_lease.expires_at).toLocaleTimeString("pt-BR")}); se o
                          terminal travar, o item é recuperado após a expiração.
                        </p>
                      )}
                      {item.payload?.payment_confirmation === "manual_pending_review" &&
                        item.status !== "synced" && (
                          <p className="text-[11px] text-muted-foreground">
                            Pagamento registrado manualmente pelo operador, pendente de conferência
                            — sem confirmação de provedor e sem documento fiscal emitido offline.
                          </p>
                        )}
                    </div>
                  ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
