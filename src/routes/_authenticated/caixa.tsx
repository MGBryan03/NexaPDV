import { PageLoadingSkeleton } from "@/components/PageFeedback";
import { parseMoneyInput } from "@/lib/money";
import { FeatureGate } from "@/components/FeatureGate";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Shield,
  Monitor,
  EyeOff,
  Printer,
  CheckCircle2,
  AlertTriangle,
  Plus,
  History,
  ArrowDownCircle,
  ArrowUpCircle,
} from "lucide-react";
import { openSessionQuery, sessionSummary } from "@/lib/data";
import { usePermissions } from "@/hooks/usePermissions";
import { planCatalogEntry } from "@/lib/commercial-catalog";
import { Receipt, type ReceiptData } from "@/components/Receipt";
import {
  closeCashSessionPro,
  createCashRegister,
  fetchAllCompanyMovements,
  fetchAllOpenSessions,
  fetchCashRegisters,
  fetchSessionHistory,
  openCashSessionPro,
  registerCashMovement,
  reviewCashSessionByManager,
  type ProfessionalCashSession,
} from "@/repositories/cash.repository";
import { buildDailyClosureSummary, buildMovementReceipt } from "@/services/cash.service";
import { brl, dateTime, enumLabel, errMsg, paymentLabel } from "@/utils/format";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/caixa")({
  head: () => ({ meta: [{ title: "Controle de Caixa Profissional — NexaPDV" }] }),
  component: () => (
    <FeatureGate module="caixa">
      <CaixaProfissionalPage />
    </FeatureGate>
  ),
});

const num = (s: string) => parseMoneyInput(s, { allowNegative: true });

function CaixaProfissionalPage() {
  const qc = useQueryClient();
  const {
    permissions,
    isOwner,
    canSell,
    closeCashMode,
    canViewProfits,
    isLoading: loadingPerms,
    planCode,
    isSuperadmin,
    licenseCanWrite,
  } = usePermissions();
  // Terminais do card: Essencial 1, Pro até 3, Business até 5.
  const maxRegisters = isSuperadmin
    ? Number.POSITIVE_INFINITY
    : (planCatalogEntry(planCode)?.maxRegisters ?? 1);

  const { data: sessionRaw, isLoading } = useQuery(openSessionQuery);
  const session = sessionRaw as unknown as ProfessionalCashSession | null;

  const { data: registers = [] } = useQuery({
    queryKey: ["cash-registers"],
    queryFn: fetchCashRegisters,
  });

  const { data: allOpenSessions = [] } = useQuery({
    queryKey: ["all-open-sessions"],
    queryFn: fetchAllOpenSessions,
  });

  const { data: sessionHistory = [] } = useQuery({
    queryKey: ["cash-session-history"],
    queryFn: () => fetchSessionHistory(100),
  });

  const { data: allMovements = [] } = useQuery({
    queryKey: ["cash-all-movements"],
    queryFn: () => fetchAllCompanyMovements(100),
  });

  const { data: sum } = useQuery({
    queryKey: ["session-summary", session?.id],
    enabled: !!session,
    queryFn: () => sessionSummary(session!.id, Number(session!.opening_amount)),
  });

  const [activeTab, setActiveTab] = useState<
    "operacao" | "terminais" | "historico" | "movimentacoes"
  >("operacao");

  // Estados de abertura de caixa
  const [opening, setOpening] = useState("");
  const [selectedRegisterId, setSelectedRegisterId] = useState<string>("");
  const [shiftLabel, setShiftLabel] = useState("Integral");
  const [blindClosing, setBlindClosing] = useState(true);

  // Estados de sangria / suprimento
  const [mvAmount, setMvAmount] = useState("");
  const [mvReason, setMvReason] = useState("");

  // Estados de fechamento
  const [counted, setCounted] = useState("");
  const [justification, setJustification] = useState("");

  // Estados de novo terminal & filtro diário
  const [newTermName, setNewTermName] = useState("");
  const [newTermCode, setNewTermCode] = useState("");
  const [dailyDate, setDailyDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [onlyDivergent, setOnlyDivergent] = useState(false);

  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [closeConfirmOpen, setCloseConfirmOpen] = useState(false);

  useEffect(() => {
    if (!selectedRegisterId && registers.length > 0) {
      const busyIds = new Set(allOpenSessions.map((s) => s.register_id));
      const freeReg = registers.find((r) => !busyIds.has(r.id)) ?? registers[0];
      setSelectedRegisterId(freeReg.id);
    }
  }, [registers, allOpenSessions, selectedRegisterId]);

  useEffect(() => {
    if (!receipt) return;
    const t = setTimeout(() => {
      window.print();
      setReceipt(null);
    }, 150);
    return () => clearTimeout(t);
  }, [receipt]);

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["open-session"] });
    qc.invalidateQueries({ queryKey: ["all-open-sessions"] });
    qc.invalidateQueries({ queryKey: ["cash-session-history"] });
    qc.invalidateQueries({ queryKey: ["cash-all-movements"] });
    qc.invalidateQueries({ queryKey: ["session-summary"] });
    qc.invalidateQueries({ queryKey: ["cash-registers"] });
  };
  const sessionOwnerId = session?.user_id ?? null;
  const isOwnSession = !!session && sessionOwnerId === permissions?.user_id;
  // Licença suspensa bloqueia movimentação; fechamento/conferência seguem
  // como reconciliação (canCloseThisCash, sem licenseCanWrite).
  const canOperateMovement =
    licenseCanWrite && (isOwnSession || isOwner || closeCashMode === "any");
  const sessionAgeHours = session
    ? (Date.now() - new Date(session.opened_at).getTime()) / 3_600_000
    : 0;
  const canCloseThisCash =
    isOwner ||
    closeCashMode === "any" ||
    (closeCashMode === "own" && (!sessionOwnerId || sessionOwnerId === permissions?.user_id));

  // Esperado oficial vem do banco; no fechamento cego ele nem chega ao cliente.
  const expectedCash = sum?.expectedCash ?? null;
  const countedNum = num(counted);
  const diffAmount = expectedCash === null ? 0 : Number((countedNum - expectedCash).toFixed(2));
  const hasDivergence =
    counted.trim() !== "" && expectedCash !== null && Math.abs(diffAmount) > 0.009;

  const dailySummary = useMemo(
    () => buildDailyClosureSummary(sessionHistory, dailyDate),
    [sessionHistory, dailyDate],
  );

  const filteredHistory = useMemo(() => {
    if (!onlyDivergent) return sessionHistory;
    return sessionHistory.filter(
      (s) => s.status === "closed" && Math.abs(Number(s.difference_amount || 0)) > 0.009,
    );
  }, [sessionHistory, onlyDivergent]);

  async function handleOpenRegister() {
    if (!licenseCanWrite)
      return void toast.error("Licença em modo consulta: abertura de caixa bloqueada.");
    if (!isOwner && !canSell)
      return void toast.error("Seu cargo não tem permissão para abrir o caixa.");
    if (!permissions?.user_id) return void toast.error("Operador não identificado.");

    const reg = registers.find((r) => r.id === selectedRegisterId);
    try {
      const opened = await openCashSessionPro({
        opening_amount: num(opening),
        register_id: reg?.id ?? null,
        terminal_name: reg ? `${reg.terminal_code} (${reg.name})` : "PDV-01",
        shift_label: shiftLabel,
        blind_closing: blindClosing,
        user_id: permissions.user_id,
      });
      toast.success("Caixa aberto com sucesso!");
      if (opened.pendingCashSettledTotal > 0) {
        toast.info(
          `Reembolsos em dinheiro pendentes baixados nesta gaveta: ${brl(opened.pendingCashSettledTotal)}`,
        );
      }
      setOpening("");
      refresh();
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  async function handleMovement(kind: "sangria" | "suprimento") {
    if (!licenseCanWrite)
      return void toast.error("Licença em modo consulta: movimentação bloqueada.");
    if (!canOperateMovement)
      return void toast.error(
        "Este caixa pertence a outro operador. Sangria/suprimento só no seu caixa ou por gerente/proprietário.",
      );
    const val = num(mvAmount);
    if (val <= 0) return void toast.error("Informe um valor maior que zero.");
    if (!session) return;

    try {
      await registerCashMovement({
        session_id: session.id,
        kind,
        amount: val,
        reason: mvReason.trim() || undefined,
      });
    } catch (error) {
      return void toast.error(errMsg(error));
    }

    const receiptPayload = buildMovementReceipt({
      kind,
      amount: val,
      reason: mvReason.trim(),
      operatorName: permissions?.full_name || permissions?.email || "Operador",
      terminalName: session.terminal_name || "PDV",
      shiftLabel: session.shift_label || "Integral",
    });

    toast.success(kind === "sangria" ? "Sangria registrada!" : "Suprimento registrado!");
    setMvAmount("");
    setMvReason("");
    refresh();
    setTimeout(() => setReceipt(receiptPayload), 100);
  }

  function handleCloseCash() {
    if (!session) return;
    if (!canCloseThisCash) {
      return void toast.error("Seu cargo permite fechar apenas o seu próprio caixa.");
    }
    if (!counted.trim()) return void toast.error("Informe o valor contado em dinheiro.");
    if (hasDivergence && justification.trim().length < 5) {
      return void toast.error(
        "Há divergência no fechamento. Digite uma justificativa obrigatória (mín. 5 caracteres).",
      );
    }
    setCloseConfirmOpen(true);
  }

  async function executeCloseCash() {
    if (!session) return;
    setCloseConfirmOpen(false);

    try {
      const closed = await closeCashSessionPro({
        session_id: session.id,
        counted_amount: countedNum,
        difference_justification: justification.trim() || null,
      });

      if (session.blind_closing) {
        toast.success("Fechamento cego registrado! Aguardando conferência do gerente.");
      } else {
        toast.success(`Caixa fechado! Diferença apurada: ${brl(closed.differenceAmount)}`);
      }
      setCounted("");
      setJustification("");
      refresh();
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  async function handleCreateTerminal(e: React.FormEvent) {
    e.preventDefault();
    if (!newTermName.trim() || !newTermCode.trim()) {
      return void toast.error("Informe o código e o nome do terminal.");
    }
    try {
      await createCashRegister({ name: newTermName, terminal_code: newTermCode });
      setNewTermName("");
      setNewTermCode("");
      refresh();
      toast.success("Terminal cadastrado!");
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  async function handleManagerReview(sessionId: string) {
    const notes = window.prompt(
      "Observação da conferência gerencial (opcional):",
      "Conferido e aprovado.",
    );
    if (notes === null) return;
    try {
      await reviewCashSessionByManager(sessionId, notes);
      refresh();
      toast.success("Sessão conferida pelo gerente!");
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  if (isLoading || loadingPerms) return <PageLoadingSkeleton rows={5} cards={4} />;

  if (!isOwner && !canSell && closeCashMode === "none") {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center p-6">
        <Shield className="h-12 w-12 text-destructive" />
        <h1 className="text-3xl font-bold uppercase">Acesso Restrito</h1>
        <p className="text-muted-foreground">Seu cargo não possui permissão para operar o caixa.</p>
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-4xl font-bold uppercase">Controle de Caixa Profissional</h1>
          <p className="text-muted-foreground">
            {maxRegisters > 1
              ? "Operação multi-terminal simultânea, turnos, fechamento cego e auditoria gerencial."
              : "Abertura, sangria, suprimento e fechamento do seu terminal de caixa."}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "operacao", label: "Meu Turno", icon: Monitor },
            { id: "terminais", label: `Terminais (${allOpenSessions.length} abertos)`, icon: Plus },
            { id: "historico", label: "Histórico & Auditoria", icon: History },
            { id: "movimentacoes", label: "Sangrias & Suprimentos", icon: ArrowDownCircle },
          ].map((tab) => (
            <Button
              key={tab.id}
              size="sm"
              variant={activeTab === tab.id ? "default" : "outline"}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
            >
              <tab.icon className="h-4 w-4 mr-1.5" />
              {tab.label}
            </Button>
          ))}
        </div>
      </div>

      {activeTab === "operacao" && (
        <>
          {!session ? (
            <div className="mx-auto max-w-lg space-y-4 rounded-xl border bg-card p-6">
              <h2 className="text-2xl font-bold uppercase">Abrir Caixa / Turno</h2>

              <div className="space-y-1">
                <label className="text-xs uppercase text-muted-foreground">
                  Terminal / Caixa Físico
                </label>
                <select
                  value={selectedRegisterId}
                  onChange={(e) => setSelectedRegisterId(e.target.value)}
                  className="flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  {registers.map((r) => {
                    const busy = allOpenSessions.some((s) => s.register_id === r.id);
                    return (
                      <option key={r.id} value={r.id} disabled={busy}>
                        {r.terminal_code} — {r.name} {busy ? "(Em uso)" : "(Livre)"}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs uppercase text-muted-foreground">Turno de Trabalho</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {["Manhã", "Tarde", "Noite", "Integral"].map((t) => (
                    <Button
                      key={t}
                      type="button"
                      size="sm"
                      variant={shiftLabel === t ? "default" : "outline"}
                      onClick={() => setShiftLabel(t)}
                    >
                      {t}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs uppercase text-muted-foreground">
                  Fundo de Troco Inicial (R$)
                </label>
                <Input
                  inputMode="decimal"
                  value={opening}
                  onChange={(e) => setOpening(e.target.value)}
                  placeholder="0,00"
                  className="h-12 text-xl font-mono"
                />
              </div>

              <label className="flex items-center justify-between rounded-lg border bg-muted/20 p-3 cursor-pointer">
                <div>
                  <div className="text-sm font-semibold flex items-center gap-1.5">
                    <EyeOff className="h-4 w-4 text-primary" /> Fechamento Cego
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Oculta o saldo esperado da gaveta até o operador informar a contagem física.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={blindClosing}
                  onChange={(e) => setBlindClosing(e.target.checked)}
                  className="h-5 w-5 accent-primary"
                />
              </label>

              <Button
                size="lg"
                className="w-full font-bold"
                disabled={!licenseCanWrite}
                onClick={handleOpenRegister}
              >
                Abrir Caixa no Terminal
              </Button>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Badge className="bg-emerald-500 text-white">CAIXA ABERTO</Badge>
                    <span className="font-bold text-lg">{session.terminal_name || "PDV-01"}</span>
                    <Badge variant="outline">Turno: {session.shift_label}</Badge>
                    {session.blind_closing && (
                      <Badge variant="secondary" className="gap-1">
                        <EyeOff className="h-3 w-3" /> Fechamento Cego
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    Aberto em {dateTime(session.opened_at)} · Fundo inicial:{" "}
                    {brl(session.opening_amount)}
                  </p>
                  {!isOwnSession && (
                    <p className="mt-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
                      Este caixa pertence a outro operador. Você não vende nem movimenta nesta
                      sessão; abra o seu caixa em terminal livre ou peça ao gerente/proprietário.
                    </p>
                  )}
                  {sessionAgeHours >= 24 && (
                    <p className="mt-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
                      Turno aberto há mais de 24 horas. Confira se é o turno correto antes de
                      vender, movimentar ou fechar.
                    </p>
                  )}
                </div>
              </div>

              {canViewProfits && !session.blind_closing && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {Object.entries(sum?.byMethod ?? {}).map(([k, v]) => (
                    <div key={k} className="rounded-lg border bg-card p-4">
                      <div className="text-sm text-muted-foreground">{paymentLabel[k] || k}</div>
                      <div className="font-display text-2xl font-bold">{brl(v)}</div>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-3 rounded-xl border bg-card p-5">
                  <h2 className="text-xl font-bold uppercase">Resumo da Gaveta</h2>
                  <Line l="Vendas no turno" r={sum ? String(sum.count) : "…"} />
                  <Line l="Fundo inicial" r={brl(session.opening_amount)} />
                  {sum?.cashSales !== null && sum?.cashSales !== undefined && (
                    <Line l="Vendas em dinheiro (líquido)" r={brl(sum.cashSales)} />
                  )}
                  <Line l="Suprimentos" r={sum ? brl(sum.sup) : "…"} />
                  <Line l="Sangrias" r={sum ? `-${brl(sum.san)}` : "…"} />
                  {Number(sum?.cashRefunds || 0) > 0 && (
                    <Line l="Estornos em dinheiro" r={`-${brl(sum?.cashRefunds)}`} />
                  )}
                  {session.blind_closing ? (
                    <div className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground flex items-center gap-2">
                      <EyeOff className="h-4 w-4 text-primary shrink-0" />
                      Modo Fechamento Cego ativo: o saldo esperado será revelado apenas após o
                      fechamento.
                    </div>
                  ) : (
                    <Line l="Dinheiro esperado na gaveta" r={brl(sum?.expectedCash)} strong />
                  )}
                </div>

                <div className="space-y-3 rounded-xl border bg-card p-5">
                  <h2 className="text-xl font-bold uppercase">
                    Sangria / Suprimento (com Comprovante)
                  </h2>
                  <Input
                    inputMode="decimal"
                    placeholder="Valor (R$)"
                    disabled={!canOperateMovement}
                    value={mvAmount}
                    onChange={(e) => setMvAmount(e.target.value)}
                  />
                  <Input
                    placeholder="Motivo / Observação (ex: Troco, Pagamento fornecedor)"
                    disabled={!canOperateMovement}
                    value={mvReason}
                    onChange={(e) => setMvReason(e.target.value)}
                  />
                  <div className="flex gap-2">
                    <Button
                      variant="secondary"
                      className="flex-1"
                      disabled={!canOperateMovement}
                      onClick={() => handleMovement("sangria")}
                    >
                      <ArrowDownCircle className="h-4 w-4 mr-1.5 text-destructive" /> Sangria
                    </Button>
                    <Button
                      variant="secondary"
                      className="flex-1"
                      disabled={!canOperateMovement}
                      onClick={() => handleMovement("suprimento")}
                    >
                      <ArrowUpCircle className="h-4 w-4 mr-1.5 text-emerald-400" /> Suprimento
                    </Button>
                  </div>
                  <div className="max-h-36 space-y-1.5 overflow-auto text-xs pt-1">
                    {sum?.movs.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between rounded bg-muted/40 px-2.5 py-1.5"
                      >
                        <span>
                          <strong>{enumLabel(m.kind)}</strong> · {dateTime(m.created_at)}{" "}
                          {m.reason ? `— ${m.reason}` : ""}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold">{brl(m.amount)}</span>
                          <button
                            type="button"
                            title="Reimprimir comprovante"
                            onClick={() =>
                              setReceipt(
                                buildMovementReceipt({
                                  kind: m.kind === "suprimento" ? "suprimento" : "sangria",
                                  amount: Number(m.amount),
                                  reason: m.reason || "",
                                  operatorName:
                                    permissions?.full_name || permissions?.email || "Operador",
                                  terminalName: session.terminal_name || "PDV",
                                  shiftLabel: session.shift_label || "Integral",
                                }),
                              )
                            }
                            className="text-muted-foreground hover:text-primary"
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              {(isOwner || closeCashMode !== "none") && (
                <div className="max-w-xl space-y-3 rounded-xl border border-primary/40 bg-card p-5">
                  <h2 className="text-xl font-bold uppercase">
                    Fechamento de Caixa ({session.shift_label})
                  </h2>
                  {!canCloseThisCash ? (
                    <p className="text-xs text-amber-400">
                      Este caixa pertence a outro operador. Seu cargo permite fechar apenas o seu
                      próprio caixa.
                    </p>
                  ) : (
                    <>
                      <div className="space-y-1">
                        <label className="text-xs text-muted-foreground">
                          Valor contado na gaveta (R$)
                        </label>
                        <Input
                          inputMode="decimal"
                          placeholder="0,00"
                          value={counted}
                          onChange={(e) => setCounted(e.target.value)}
                          className="h-12 text-xl font-mono"
                        />
                      </div>

                      {counted.trim() !== "" && !session.blind_closing && (
                        <Line
                          l="Diferença apurada (Contado - Esperado)"
                          r={brl(diffAmount)}
                          strong
                        />
                      )}

                      {hasDivergence && (
                        <div className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3">
                          <label className="text-xs font-semibold text-amber-400 flex items-center gap-1">
                            <AlertTriangle className="h-4 w-4" />
                            Justificativa obrigatória de diferença
                          </label>
                          <Input
                            placeholder="Explique o motivo da sobra ou falta de caixa..."
                            value={justification}
                            onChange={(e) => setJustification(e.target.value)}
                          />
                        </div>
                      )}

                      <Button
                        variant="destructive"
                        size="lg"
                        className="w-full font-bold"
                        onClick={handleCloseCash}
                      >
                        Encerrar Turno e Fechar Caixa
                      </Button>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {activeTab === "terminais" && (
        <div className="space-y-4">
          {registers.length < maxRegisters && (
            <form
              onSubmit={handleCreateTerminal}
              className="flex flex-wrap gap-2 rounded-xl border bg-card p-4"
            >
              <Input
                placeholder="Código (ex: PDV-03)"
                value={newTermCode}
                onChange={(e) => setNewTermCode(e.target.value)}
                className="w-40 uppercase"
              />
              <Input
                placeholder="Nome do Terminal (ex: Caixa 03 — Delivery)"
                value={newTermName}
                onChange={(e) => setNewTermName(e.target.value)}
                className="flex-1 min-w-[220px]"
              />
              <Button type="submit">
                <Plus className="h-4 w-4 mr-1" /> Novo Terminal
              </Button>
            </form>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {registers.map((r) => {
              const activeSession = allOpenSessions.find((s) => s.register_id === r.id);
              return (
                <div key={r.id} className="rounded-xl border bg-card p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-primary">{r.terminal_code}</span>
                    <Badge variant={activeSession ? "default" : "secondary"}>
                      {activeSession ? `Em uso (${activeSession.shift_label})` : "Livre"}
                    </Badge>
                  </div>
                  <div className="font-semibold">{r.name}</div>
                  {activeSession && (
                    <div className="text-xs text-muted-foreground">
                      Aberto em {dateTime(activeSession.opened_at)} · Fundo{" "}
                      {brl(activeSession.opening_amount)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {activeTab === "historico" && (
        <div className="space-y-4">
          <div className="rounded-xl border bg-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold uppercase text-sm">Resumo de Fechamento Diário</div>
              <Input
                type="date"
                value={dailyDate}
                onChange={(e) => setDailyDate(e.target.value)}
                className="w-44 h-9"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <div className="rounded-lg bg-muted/40 p-3">
                <div className="text-[11px] uppercase text-muted-foreground">Sessões no Dia</div>
                <div className="font-display text-xl font-bold">
                  {dailySummary.totalSessions} ({dailySummary.openSessions} abertas)
                </div>
              </div>
              <div className="rounded-lg bg-muted/40 p-3">
                <div className="text-[11px] uppercase text-muted-foreground">
                  Fundo Inicial Total
                </div>
                <div className="font-display text-xl font-bold">
                  {brl(dailySummary.totalOpening)}
                </div>
              </div>
              <div className="rounded-lg bg-muted/40 p-3">
                <div className="text-[11px] uppercase text-muted-foreground">Total Esperado</div>
                <div className="font-display text-xl font-bold">
                  {brl(dailySummary.totalExpected)}
                </div>
              </div>
              <div className="rounded-lg bg-muted/40 p-3">
                <div className="text-[11px] uppercase text-muted-foreground">Total Contado</div>
                <div className="font-display text-xl font-bold text-emerald-400">
                  {brl(dailySummary.totalCounted)}
                </div>
              </div>
              <div className="rounded-lg bg-muted/40 p-3">
                <div className="text-[11px] uppercase text-muted-foreground">
                  Divergência Líquida
                </div>
                <div
                  className={`font-display text-xl font-bold ${
                    Math.abs(dailySummary.totalDiff) > 0.009 ? "text-amber-400" : "text-emerald-400"
                  }`}
                >
                  {brl(dailySummary.totalDiff)}
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold uppercase text-muted-foreground">
              Sessões & Relatório de Divergências ({filteredHistory.length})
            </h3>
            <Button
              size="sm"
              variant={onlyDivergent ? "default" : "outline"}
              onClick={() => setOnlyDivergent((v) => !v)}
            >
              <AlertTriangle className="h-3.5 w-3.5 mr-1.5 text-amber-400" />
              {onlyDivergent ? "Mostrando Apenas Divergências" : "Filtrar Divergências"}
            </Button>
          </div>

          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-muted-foreground">
                <tr>
                  <th className="p-3">Terminal / Turno</th>
                  <th>Abertura</th>
                  <th className="text-right">Esperado</th>
                  <th className="text-right">Contado</th>
                  <th className="text-right">Diferença</th>
                  <th>Justificativa</th>
                  <th className="text-right">Conferência Gerente</th>
                </tr>
              </thead>
              <tbody>
                {filteredHistory.length === 0 && (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-muted-foreground">
                      {onlyDivergent
                        ? "Nenhuma sessão com divergência no histórico."
                        : "Nenhuma sessão de caixa registrada ainda."}
                    </td>
                  </tr>
                )}
                {filteredHistory.map((s) => {
                  const diff = Number(s.difference_amount || 0);
                  return (
                    <tr key={s.id} className="border-b last:border-0">
                      <td className="p-3">
                        <div className="font-semibold">{s.terminal_name || "PDV-01"}</div>
                        <div className="text-xs text-muted-foreground">
                          Turno: {s.shift_label} · {s.status === "open" ? "Em aberto" : "Fechado"}
                        </div>
                      </td>
                      <td className="text-xs">{dateTime(s.opened_at)}</td>
                      <td className="text-right font-mono">
                        {s.status === "closed" ? brl(s.expected_amount) : "—"}
                      </td>
                      <td className="text-right font-mono">
                        {s.status === "closed" ? brl(s.counted_amount) : "—"}
                      </td>
                      <td
                        className={`text-right font-mono font-bold ${
                          Math.abs(diff) > 0.009 ? "text-amber-400" : "text-emerald-400"
                        }`}
                      >
                        {s.status === "closed" ? brl(diff) : "—"}
                      </td>
                      <td className="max-w-xs text-xs text-muted-foreground">
                        {s.difference_justification || "—"}
                      </td>
                      <td className="p-2 text-right">
                        {s.status === "open" ? (
                          <Badge variant="outline">Aberto</Badge>
                        ) : s.manager_reviewed_at ? (
                          <Badge variant="secondary" className="gap-1 text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Conferido
                          </Badge>
                        ) : canViewProfits ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleManagerReview(s.id)}
                          >
                            Conferir
                          </Button>
                        ) : (
                          <span className="text-xs text-muted-foreground">Pendente</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === "movimentacoes" && (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th className="p-3">Data / Hora</th>
                <th>Tipo</th>
                <th>Motivo / Observação</th>
                <th className="text-right">Valor</th>
                <th className="text-right">Comprovante</th>
              </tr>
            </thead>
            <tbody>
              {allMovements.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-muted-foreground">
                    Nenhuma sangria ou suprimento registrado ainda.
                  </td>
                </tr>
              )}
              {allMovements.map((m) => (
                <tr key={m.id} className="border-b last:border-0">
                  <td className="p-3 text-xs">{dateTime(m.created_at)}</td>
                  <td>
                    <Badge
                      variant={m.kind === "suprimento" ? "default" : "destructive"}
                      className="uppercase"
                    >
                      {enumLabel(m.kind)}
                    </Badge>
                  </td>
                  <td className="text-xs text-muted-foreground">{m.reason || "—"}</td>
                  <td className="text-right font-mono font-bold">{brl(m.amount)}</td>
                  <td className="p-2 text-right">
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        setReceipt(
                          buildMovementReceipt({
                            kind: m.kind === "suprimento" ? "suprimento" : "sangria",
                            amount: Number(m.amount),
                            reason: m.reason || "",
                            operatorName:
                              permissions?.full_name || permissions?.email || "Operador",
                            terminalName: "PDV",
                            shiftLabel: "Histórico",
                          }),
                        )
                      }
                    >
                      <Printer className="h-4 w-4 mr-1" /> Imprimir
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AlertDialog open={closeConfirmOpen} onOpenChange={setCloseConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Fechar este caixa definitivamente?</AlertDialogTitle>
            <AlertDialogDescription>
              O fechamento encerra o turno e não pode ser desfeito. Confira o valor contado antes de
              confirmar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction onClick={executeCloseCash}>Fechar caixa</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Receipt data={receipt} />
    </div>
  );
}

const Line = ({ l, r, strong }: { l: string; r: string; strong?: boolean }) => (
  <div
    className={`flex justify-between ${strong ? "border-t pt-2 text-lg font-bold text-primary" : ""}`}
  >
    <span>{l}</span>
    <span>{r}</span>
  </div>
);
