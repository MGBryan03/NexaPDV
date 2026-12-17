import { createFileRoute } from "@tanstack/react-router";
import { FeatureGate } from "@/components/FeatureGate";
import { parseMoneyInput } from "@/lib/money";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import FinancialManagement from "@/pages/FinancialManagement";
import { useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Clock, CreditCard, Gift, Percent, Plus, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  addCustomerCredit,
  createGiftCard,
  fetchCustomerCredits,
  fetchGiftCards,
  fetchPaymentFees,
  fetchSalePayments,
  togglePaymentReconciled,
  updatePaymentFeeConfig,
} from "@/repositories/payments.repository";
import { ADVANCED_PAYMENT_LABELS } from "@/services/payments.service";
import { brl, dateTime, enumLabel, errMsg, percentBR } from "@/utils/format";
import { usePermissions } from "@/hooks/usePermissions";
import { PageLoadingSkeleton } from "@/components/PageFeedback";

export const Route = createFileRoute("/_authenticated/financeiro")({
  head: () => ({ meta: [{ title: "Financeiro & Conciliação — NexaPDV" }] }),
  component: () => (
    <FeatureGate module="financeiro">
      <FinanceiroPage />
    </FeatureGate>
  ),
});

const parseMoney = (v: string) => parseMoneyInput(v);

function FinanceiroPage() {
  const qc = useQueryClient();
  // Emitir vale/crédito e alterar taxas é configuração financeira
  // (custos/configuração); conciliar é operação do financeiro.
  // Licença suspensa desabilita toda escrita.
  const {
    canViewCosts,
    canConfigureCompany,
    licenseCanWrite,
    isLoading: loadingPerms,
  } = usePermissions();
  const canIssue = licenseCanWrite && (canViewCosts || canConfigureCompany);
  const { data: payments = [], isLoading: loadingPayments } = useQuery({
    queryKey: ["sale-payments"],
    queryFn: () => fetchSalePayments(150),
  });
  const { data: fees = [], isLoading: loadingFees } = useQuery({
    queryKey: ["payment-fee-configs"],
    queryFn: fetchPaymentFees,
  });
  const { data: giftCards = [], isLoading: loadingGiftCards } = useQuery({
    queryKey: ["gift-cards"],
    queryFn: fetchGiftCards,
  });
  const { data: credits = [], isLoading: loadingCredits } = useQuery({
    queryKey: ["customer-credits"],
    queryFn: fetchCustomerCredits,
  });

  const [gcCode, setGcCode] = useState("");
  const [gcAmount, setGcAmount] = useState("");
  const [gcCustomer, setGcCustomer] = useState("");

  const [ccKey, setCcKey] = useState("");
  const [ccName, setCcName] = useState("");
  const [ccAmount, setCcAmount] = useState("");

  const totalBruto = payments.reduce((a, b) => a + Number(b.amount), 0);
  const totalTaxas = payments.reduce((a, b) => a + Number(b.card_fee_amount), 0);
  const totalLiquido = Math.max(totalBruto - totalTaxas, 0);
  const pendentesConciliacao = payments.filter((p) => !p.reconciled).length;

  async function handleToggleReconcile(id: string, current: boolean) {
    if (!canIssue) return void toast.error("Escrita bloqueada para seu cargo ou licença.");
    try {
      await togglePaymentReconciled(id, !current);
      qc.invalidateQueries({ queryKey: ["sale-payments"] });
      toast.success(!current ? "Lançamento conciliado!" : "Conciliação desmarcada.");
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

  async function handleCreateGiftCard(e: React.FormEvent) {
    e.preventDefault();
    if (!canIssue) return void toast.error("Seu cargo não pode emitir vale-presente.");
    const val = parseMoney(gcAmount);
    if (!gcCode.trim() || val <= 0)
      return void toast.error("Informe o código e o valor do vale-presente.");
    try {
      await createGiftCard({ code: gcCode, initial_balance: val, customer_name: gcCustomer });
      setGcCode("");
      setGcAmount("");
      setGcCustomer("");
      qc.invalidateQueries({ queryKey: ["gift-cards"] });
      toast.success("Vale-presente emitido com sucesso!");
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  async function handleAddCustomerCredit(e: React.FormEvent) {
    e.preventDefault();
    if (!canIssue) return void toast.error("Seu cargo não pode adicionar crédito de cliente.");
    const val = parseMoney(ccAmount);
    if (!ccKey.trim() || !ccName.trim() || val <= 0) {
      return void toast.error("Preencha telefone/ID, nome do cliente e valor.");
    }
    try {
      await addCustomerCredit({ customer_key: ccKey, customer_name: ccName, amount: val });
      setCcKey("");
      setCcName("");
      setCcAmount("");
      qc.invalidateQueries({ queryKey: ["customer-credits"] });
      toast.success("Crédito adicionado ao cliente!");
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  if (loadingPerms) return <PageLoadingSkeleton rows={5} cards={4} />;

  return (
    <div className="space-y-6">
      <Tabs defaultValue="erp" className="w-full">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b pb-4">
          <div>
            <h1 className="text-3xl font-bold uppercase tracking-tight">Módulo Financeiro</h1>
            <p className="text-sm text-muted-foreground">
              Gestão financeira completa, fluxo de caixa, DRE e conciliação de vendas PDV.
            </p>
          </div>

          <TabsList className="h-11">
            <TabsTrigger value="erp" className="px-4 font-semibold">
              Gestão Financeira (ERP)
            </TabsTrigger>
            <TabsTrigger value="pdv-conciliacao" className="px-4 font-semibold">
              Conciliação PDV, Taxas & Vales
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="erp" className="pt-2">
          <FinancialManagement />
        </TabsContent>
        <TabsContent value="pdv-conciliacao" className="space-y-6 pt-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border bg-card p-4">
              <div className="text-xs uppercase text-muted-foreground">Total Bruto Recebido</div>
              <div className="font-display text-2xl font-bold">{brl(totalBruto)}</div>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <div className="text-xs uppercase text-muted-foreground">Taxas de Maquininha</div>
              <div className="font-display text-2xl font-bold text-amber-400">
                -{brl(totalTaxas)}
              </div>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <div className="text-xs uppercase text-muted-foreground">Líquido a Receber</div>
              <div className="font-display text-2xl font-bold text-emerald-400">
                {brl(totalLiquido)}
              </div>
            </div>
            <div className="rounded-xl border bg-card p-4">
              <div className="text-xs uppercase text-muted-foreground">
                Pendentes de Conciliação
              </div>
              <div className="font-display text-2xl font-bold text-primary">
                {pendentesConciliacao}
              </div>
            </div>
          </div>

          <Tabs defaultValue="reconciliation">
            <TabsList>
              <TabsTrigger value="reconciliation" className="gap-1.5">
                <CreditCard className="h-4 w-4" /> Conciliação ({payments.length})
              </TabsTrigger>
              <TabsTrigger value="fees" className="gap-1.5">
                <Percent className="h-4 w-4" /> Taxas de Cartão
              </TabsTrigger>
              <TabsTrigger value="giftcards" className="gap-1.5">
                <Gift className="h-4 w-4" /> Vales-Presente ({giftCards.length})
              </TabsTrigger>
              <TabsTrigger value="credits" className="gap-1.5">
                <Wallet className="h-4 w-4" /> Crédito de Clientes ({credits.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="reconciliation" className="pt-4">
              <div className="overflow-x-auto rounded-xl border bg-card">
                <table className="w-full text-sm">
                  <thead className="border-b text-left text-muted-foreground">
                    <tr>
                      <th className="p-3">Data</th>
                      <th>Modalidade</th>
                      <th className="text-right">Bruto</th>
                      <th className="text-right">Taxa</th>
                      <th className="text-right">Líquido</th>
                      <th className="text-right">Conciliação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadingPayments ? (
                      <tr>
                        <td colSpan={6} className="p-6 text-center text-muted-foreground">
                          Carregando recebimentos...
                        </td>
                      </tr>
                    ) : payments.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-6 text-center text-muted-foreground">
                          Nenhum recebimento registrado ainda.
                        </td>
                      </tr>
                    ) : null}
                    {payments.map((p) => (
                      <tr key={p.id} className="border-b last:border-0">
                        <td className="p-3 text-xs">{dateTime(p.created_at)}</td>
                        <td>
                          <span className="font-medium">
                            {ADVANCED_PAYMENT_LABELS[p.payment_method] ||
                              enumLabel(p.payment_method)}
                          </span>
                          {p.installments > 1 && (
                            <span className="text-xs text-muted-foreground">
                              {" "}
                              ({p.installments}x)
                            </span>
                          )}
                        </td>
                        <td className="text-right font-mono">{brl(p.amount)}</td>
                        <td className="text-right font-mono text-xs text-amber-400">
                          {p.card_fee_amount > 0
                            ? `-${brl(p.card_fee_amount)} (${percentBR(p.card_fee_percent, 2)})`
                            : "—"}
                        </td>
                        <td className="text-right font-mono font-semibold text-emerald-400">
                          {brl(p.net_amount)}
                        </td>
                        <td className="p-2 text-right">
                          <Button
                            size="sm"
                            variant={p.reconciled ? "secondary" : "outline"}
                            disabled={!canIssue}
                            onClick={() => handleToggleReconcile(p.id, p.reconciled)}
                          >
                            {p.reconciled ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5 mr-1 text-emerald-400" />{" "}
                                Conciliado
                              </>
                            ) : (
                              <>
                                <Clock className="h-3.5 w-3.5 mr-1" /> Conferir
                              </>
                            )}
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </TabsContent>
            <TabsContent value="fees" className="pt-4">
              {loadingFees ? (
                <p className="text-sm text-muted-foreground">Carregando taxas...</p>
              ) : fees.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhuma taxa de cartão configurada.</p>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {fees.map((f) => (
                  <div key={f.id} className="rounded-xl border bg-card p-4 space-y-3">
                    <div className="font-bold">
                      {ADVANCED_PAYMENT_LABELS[f.payment_method] || enumLabel(f.payment_method)}
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="text-muted-foreground">Taxa Base (%)</span>
                        <Input
                          type="number"
                          step="0.01"
                          disabled={!canIssue}
                          defaultValue={f.fee_percent}
                          onBlur={(e) =>
                            updatePaymentFeeConfig(f.id, {
                              fee_percent: Number(e.target.value) || 0,
                              extra_installment_percent: f.extra_installment_percent,
                              settlement_days: f.settlement_days,
                            }).then(() => {
                              qc.invalidateQueries({ queryKey: ["payment-fee-configs"] });
                              toast.success("Taxa atualizada!");
                            })
                          }
                        />
                      </div>
                      <div>
                        <span className="text-muted-foreground">Adic. por Parcela (%)</span>
                        <Input
                          type="number"
                          step="0.01"
                          disabled={!canIssue}
                          defaultValue={f.extra_installment_percent}
                          onBlur={(e) =>
                            updatePaymentFeeConfig(f.id, {
                              fee_percent: f.fee_percent,
                              extra_installment_percent: Number(e.target.value) || 0,
                              settlement_days: f.settlement_days,
                            }).then(() => {
                              qc.invalidateQueries({ queryKey: ["payment-fee-configs"] });
                              toast.success("Taxa por parcela atualizada!");
                            })
                          }
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="giftcards" className="pt-4 space-y-4">
              {canIssue && (
                <form
                  onSubmit={handleCreateGiftCard}
                  className="flex flex-wrap gap-2 rounded-xl border bg-card p-4"
                >
                  <Input
                    placeholder="Código (ex: VALE-100)"
                    value={gcCode}
                    onChange={(e) => setGcCode(e.target.value)}
                    className="w-44 uppercase"
                  />
                  <Input
                    placeholder="Valor (R$)"
                    inputMode="decimal"
                    value={gcAmount}
                    onChange={(e) => setGcAmount(e.target.value)}
                    className="w-32"
                  />
                  <Input
                    placeholder="Cliente beneficiado (opcional)"
                    value={gcCustomer}
                    onChange={(e) => setGcCustomer(e.target.value)}
                    className="flex-1 min-w-[180px]"
                  />
                  <Button type="submit">
                    <Plus className="h-4 w-4 mr-1" /> Emitir Vale-Presente
                  </Button>
                </form>
              )}
              {loadingGiftCards ? (
                <p className="text-sm text-muted-foreground">Carregando vales-presente...</p>
              ) : giftCards.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum vale-presente emitido.</p>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {giftCards.map((gc) => (
                  <div key={gc.id} className="rounded-xl border bg-card p-4 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-primary">{gc.code}</span>
                      <Badge variant={gc.active ? "default" : "secondary"}>
                        {gc.active ? "Ativo" : "Utilizado"}
                      </Badge>
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {gc.customer_name || "Portador"}
                    </div>
                    <div className="pt-1 text-sm">
                      Saldo:{" "}
                      <span className="font-bold text-emerald-400">{brl(gc.current_balance)}</span>{" "}
                      <span className="text-xs text-muted-foreground">
                        / {brl(gc.initial_balance)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </TabsContent>

            <TabsContent value="credits" className="pt-4 space-y-4">
              {canIssue && (
                <form
                  onSubmit={handleAddCustomerCredit}
                  className="flex flex-wrap gap-2 rounded-xl border bg-card p-4"
                >
                  <Input
                    placeholder="Telefone ou ID do cliente"
                    value={ccKey}
                    onChange={(e) => setCcKey(e.target.value)}
                    className="w-48"
                  />
                  <Input
                    placeholder="Nome do cliente"
                    value={ccName}
                    onChange={(e) => setCcName(e.target.value)}
                    className="flex-1 min-w-[180px]"
                  />
                  <Input
                    placeholder="Crédito a adicionar (R$)"
                    inputMode="decimal"
                    value={ccAmount}
                    onChange={(e) => setCcAmount(e.target.value)}
                    className="w-40"
                  />
                  <Button type="submit">
                    <Plus className="h-4 w-4 mr-1" /> Adicionar Crédito
                  </Button>
                </form>
              )}
              {loadingCredits ? (
                <p className="text-sm text-muted-foreground">Carregando créditos...</p>
              ) : credits.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nenhum crédito de cliente registrado.
                </p>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {credits.map((c) => (
                  <div key={c.id} className="rounded-xl border bg-card p-4">
                    <div className="font-bold">{c.customer_name}</div>
                    <div className="text-xs text-muted-foreground font-mono">{c.customer_key}</div>
                    <div className="mt-2 text-lg font-bold text-emerald-400">{brl(c.balance)}</div>
                  </div>
                ))}
              </div>
            </TabsContent>
          </Tabs>
        </TabsContent>
      </Tabs>
    </div>
  );
}
