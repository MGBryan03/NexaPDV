import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { fetchActiveSaasPlans } from "@/services/superadmin.service";
import { PLAN_CATALOG } from "@/lib/commercial-catalog";
import {
  CreditCard,
  Check,
  Sparkles,
  Tag,
  AlertTriangle,
  Clock,
  Receipt,
  RefreshCw,
  Megaphone,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { getCurrentCompanyId } from "@/integrations/supabase/client";
import { usePermissions } from "@/hooks/usePermissions";
import { isOwnerSlug } from "@/lib/permissions";
import {
  isLegacyPlanCode,
  planCyclePrice,
  resolveInvoiceDisplay,
  resolveLicenseState,
  resolvePlanCardState,
} from "@/lib/subscription-state";
import {
  getSubscriptionDashboard,
  applyPromoCoupon,
  toggleAutoRenew,
  requestPlanChangeAndGenerateInvoice,
  setInvoiceCustomerNote,
  cancelPendingInvoice,
  getSaasBillingSettings,
  buildPixCopyPastePayload,
} from "@/services/subscription.service";
import { brl, percentBR, plural } from "@/utils/format";
import { PageLoadingSkeleton } from "@/components/PageFeedback";

export const Route = createFileRoute("/_authenticated/minha-assinatura")({
  head: () => ({ meta: [{ title: "Minha Assinatura — NexaPDV" }] }),
  component: MinhaAssinaturaPage,
});

function MinhaAssinaturaPage() {
  const qc = useQueryClient();
  // Self-guard: consulta é do proprietário/gerente; escrita comercial
  // só do proprietário (can_manage_subscription) ou superadmin.
  // Sem consulta, nenhuma query da assinatura é montada.
  const {
    isSuperadmin,
    permissions,
    canConfigureCompany,
    canManageSubscription,
    isLoading: loadingPerms,
  } = usePermissions();
  const canConsultBilling = isSuperadmin || canConfigureCompany;
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("monthly");
  const [paymentMethod, setPaymentMethod] = useState<"pix" | "credit_card" | "boleto">("pix");
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountPercent: number;
  } | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["my-subscription-dashboard"],
    enabled: canConsultBilling,
    queryFn: async () => {
      const companyId = await getCurrentCompanyId();
      if (!companyId) throw new Error("Empresa não identificada.");
      return { companyId, ...(await getSubscriptionDashboard(companyId)) };
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const sub = data?.subscription;
  const invoices = data?.invoices || [];
  const announcements = data?.announcements || [];

  const { data: saasBilling } = useQuery({
    queryKey: ["saas-billing-settings"],
    enabled: canConsultBilling,
    queryFn: getSaasBillingSettings,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const { data: dbPlans } = useQuery({
    queryKey: ["public-saas-plans"],
    enabled: canConsultBilling,
    queryFn: fetchActiveSaasPlans,
    staleTime: 30_000,
  });

  const synchronizedPlans = useMemo(() => {
    // Fallback idêntico ao catálogo canônico (cards = saas_plans.features
    // = módulos liberados). Fiscal não é anunciado em nenhum plano até
    // provedor/certificado homologados.
    const fallbackPlans = PLAN_CATALOG.map((plan) => ({
      code: plan.code,
      name: plan.name,
      monthlyPrice: plan.monthlyPrice,
      priceSuffix: plan.code === "enterprise" ? "/mês, a partir de" : "/mês",
      setupFeeLabel:
        plan.code === "enterprise"
          ? "Implantação: a partir de R$ 1.800,00"
          : `Implantação: ${brl(plan.setupFee)}`,
      badge: plan.code === "pro" ? "Principal oferta" : undefined,
      idealFor:
        plan.code === "essencial"
          ? "Ideal para pequenos bares, adegas e comércios de bairro."
          : plan.code === "pro"
            ? "Ideal para estabelecimentos que precisam de maior controle operacional."
            : plan.code === "business"
              ? "Ideal para empresas que desejam centralizar toda a gestão do estabelecimento."
              : "Ideal para empresas maiores, com integrações personalizadas sob orçamento.",
      highlights: plan.highlights,
    }));

    if (!dbPlans || dbPlans.length === 0) return fallbackPlans;

    return dbPlans
      .filter((p) => ["essencial", "pro", "business", "enterprise"].includes(p.code))
      .map((p) => ({
        code: p.code,
        name: p.name,
        monthlyPrice: Number(p.monthly_price),
        priceSuffix: p.price_suffix || "/mês",
        setupFeeLabel: p.setup_fee_label || `Implantação: ${brl(Number(p.setup_fee || 0))}`,
        badge: p.badge_label || undefined,
        idealFor: p.ideal_for || "",
        highlights: p.features && p.features.length > 0 ? p.features : [],
      }));
  }, [dbPlans]);

  // Estado por relação fatura x assinatura (src/lib/subscription-state):
  // fatura pendente do plano já ativo é renovação, não "aguardando
  // aprovação para liberar"; só o card alvo de um upgrade pendente
  // aguarda. Superadmin vê o mesmo estado da empresa selecionada.
  // Revisão 8 §5.2: gerente consulta; escrita comercial (gerar/cancelar
  // fatura, cupom, comprovante, renovação) é só do proprietário ou do
  // superadmin. O banco recusa de qualquer forma; a tela só reflete.
  const canWriteBilling =
    isSuperadmin || canManageSubscription || isOwnerSlug(permissions?.role_slug);

  const daysRemaining = useMemo(() => {
    if (!sub?.expires_at) return null;
    const diff = new Date(sub.expires_at).getTime() - Date.now();
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  }, [sub?.expires_at]);

  // Estado efetivo canônico (mesma máquina do Superadmin/banco):
  // badge, banners e cards não derivam cada um do status bruto.
  const license = useMemo(() => (sub ? resolveLicenseState(sub) : null), [sub]);

  const isTrialActive = useMemo(() => {
    if (!sub?.trial_ends_at || !license) return false;
    // Trial só é "avaliação ativa" com licença vigente em avaliação/
    // ativa; suspensa/aguardando/vencida não exibe banner de trial.
    if (license.effective !== "trialing" && license.effective !== "active") return false;
    return new Date(sub.trial_ends_at).getTime() > Date.now();
  }, [sub?.trial_ends_at, license]);

  async function handleApplyCoupon() {
    if (!data?.companyId) return;
    setBusy(true);
    try {
      const res = await applyPromoCoupon(data.companyId, couponInput);
      setAppliedCoupon({ code: res.code, discountPercent: res.discountPercent });
      toast.success(
        `Cupom ${res.code} válido! ${percentBR(res.discountPercent)} de desconto na próxima fatura gerada.`,
      );
      setCouponInput("");
      qc.invalidateQueries({ queryKey: ["my-subscription-dashboard"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSelectPlan(planCode: string) {
    if (!data?.companyId) return;
    setBusy(true);
    try {
      const invoice = await requestPlanChangeAndGenerateInvoice({
        companyId: data.companyId,
        targetPlanCode: planCode,
        billingCycle,
        paymentMethod,
        couponCode: appliedCoupon?.code || null,
      });
      setAppliedCoupon(null);
      toast.success(
        invoice.reused
          ? "Você já tem esta fatura pendente; ela continua sendo a única válida."
          : "Fatura gerada! Ela é a única pendente válida — qualquer fatura anterior foi cancelada automaticamente.",
      );
      qc.invalidateQueries({ queryKey: ["my-subscription-dashboard"] });
      qc.invalidateQueries({ queryKey: ["my-company-plan-context"] });
      qc.invalidateQueries({ queryKey: ["current-company"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (loadingPerms) return <PageLoadingSkeleton rows={5} cards={3} />;
  if (!canConsultBilling) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="rounded-xl border bg-card p-6 text-center space-y-2">
          <h1 className="text-xl font-bold">Assinatura restrita à gestão</h1>
          <p className="text-sm text-muted-foreground">
            Somente proprietário ou gerente consulta a assinatura da empresa.
          </p>
        </div>
      </div>
    );
  }
  if (isLoading) {
    return <div className="p-6 text-sm text-muted-foreground">Carregando assinatura...</div>;
  }

  if (error || !sub) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          {(error as Error)?.message || "Erro ao carregar dados da assinatura."}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4 md:p-6 max-w-6xl mx-auto">
      {/* Comunicados Ativos do Super Admin */}
      {announcements.map((ann) => (
        <div
          key={ann.id}
          className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 flex items-start gap-3 text-xs"
        >
          <Megaphone className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold text-emerald-300">{ann.title}</div>
            <div className="text-muted-foreground mt-0.5">{ann.message}</div>
          </div>
        </div>
      ))}

      {/* Avisos de Período de Avaliação, Vencimento ou Tolerância */}
      {isTrialActive && (
        <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 p-3.5 flex items-center gap-2.5 text-xs text-sky-300">
          <Sparkles className="h-4 w-4 shrink-0" />
          <span>
            <strong>Período de Avaliação Ativo:</strong> você está testando o NexaPDV gratuitamente
            até <strong>{new Date(sub.trial_ends_at!).toLocaleDateString("pt-BR")}</strong>.
          </span>
        </div>
      )}

      {license?.isVigente && daysRemaining !== null && daysRemaining <= 5 && daysRemaining >= 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-center gap-2.5 text-xs text-amber-300">
          <Clock className="h-4 w-4 shrink-0" />
          <span>
            <strong>Aviso de Vencimento:</strong> sua licença vence em{" "}
            <strong>{plural(daysRemaining, "dia", "dias")}</strong> (
            {new Date(sub.expires_at!).toLocaleDateString("pt-BR")}).
          </span>
        </div>
      )}

      {license?.effective === "grace_period" && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 flex items-center gap-2.5 text-xs text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            <strong>Período de Tolerância Ativo:</strong> regularize sua fatura pendente até{" "}
            <strong>
              {sub.grace_until ? new Date(sub.grace_until).toLocaleDateString("pt-BR") : "breve"}
            </strong>{" "}
            para evitar suspensão automática.
          </span>
        </div>
      )}

      {/* Cabeçalho & Status Atual */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-5">
        <div>
          <div className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-emerald-500" />
            <h1 className="text-xl font-bold tracking-tight">Minha Assinatura</h1>
            {license && <Badge variant={license.variant}>{license.label}</Badge>}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Plano atual: <strong className="uppercase">{sub.plan_code}</strong> • Ciclo:{" "}
            <strong>{sub.billing_cycle === "yearly" ? "Anual" : "Mensal"}</strong>
            {sub.expires_at
              ? ` • Próximo vencimento: ${new Date(sub.expires_at).toLocaleDateString("pt-BR")}`
              : ""}
          </p>
        </div>

        <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
          <input
            type="checkbox"
            disabled={!canWriteBilling}
            checked={sub.auto_renew}
            onChange={async (e) => {
              await toggleAutoRenew(data.companyId, e.target.checked);
              toast.success(
                e.target.checked
                  ? "Renovação automática ativada: a fatura será gerada, o pagamento Pix continua manual."
                  : "Renovação automática desativada.",
              );
              qc.invalidateQueries({ queryKey: ["my-subscription-dashboard"] });
            }}
          />
          <RefreshCw className="h-3.5 w-3.5 text-emerald-400" />
          <span>
            Renovação automática
            <span className="block text-[10px] text-muted-foreground">
              gera a fatura no vencimento; pagamento Pix é manual
            </span>
          </span>
        </label>
      </div>
      {!canWriteBilling && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-600 dark:text-amber-400">
          Você está consultando a assinatura como gerente. Alterar plano, gerar ou cancelar fatura e
          mudar a renovação automática são ações do proprietário da empresa.
        </div>
      )}
      {license?.divergence && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-300">
          {license.divergence}
        </div>
      )}
      {isSuperadmin && (
        <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 p-3.5 text-xs text-sky-300">
          <strong>Visão superadmin:</strong> esta tela mostra a assinatura da empresa selecionada.
          Aprovação de faturas é feita no painel Superadmin; o plano ativo da empresa não depende de
          pagamento nesta tela.
        </div>
      )}

      {sub.scheduled_plan_code && sub.scheduled_plan_effective_at && (
        <div className="rounded-xl border border-sky-500/40 bg-sky-500/10 p-3.5 text-xs text-sky-300">
          <strong>Downgrade agendado:</strong> seu plano atual segue ativo até{" "}
          {new Date(sub.scheduled_plan_effective_at).toLocaleDateString("pt-BR")}; a partir daí vale
          o plano <strong className="uppercase">{sub.scheduled_plan_code}</strong> já pago.
        </div>
      )}

      {/* Ciclo de Cobrança, Forma de Pagamento e Cupom Promocional */}
      <div className="grid gap-3 md:grid-cols-2 rounded-xl border bg-card p-4 text-xs">
        <div className="space-y-2">
          <div className="font-semibold">Ciclo e Forma de Pagamento</div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={billingCycle === "monthly" ? "default" : "outline"}
              onClick={() => setBillingCycle("monthly")}
            >
              Mensal
            </Button>
            <Button
              size="sm"
              variant={billingCycle === "yearly" ? "default" : "outline"}
              onClick={() => setBillingCycle("yearly")}
            >
              Anual (2 meses grátis)
            </Button>
            <select
              className="rounded-md border bg-background px-2.5 py-1.5 text-xs"
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
            >
              <option value="pix">PIX (confirmação manual)</option>
              <option value="credit_card" disabled>
                Cartão de Crédito (em breve)
              </option>
              <option value="boleto" disabled>
                Boleto Bancário (em breve)
              </option>
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <div className="font-semibold flex items-center gap-1.5">
            <Tag className="h-3.5 w-3.5 text-amber-400" />
            Cupom Promocional
            {appliedCoupon && (
              <Badge variant="default">
                {appliedCoupon.code} (-{percentBR(appliedCoupon.discountPercent)} na próxima fatura)
              </Badge>
            )}
          </div>
          <div className="flex gap-2">
            <Input
              disabled={!canWriteBilling}
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value)}
              placeholder="Digite seu cupom, se tiver"
              className="h-8 text-xs uppercase"
            />
            <Button
              size="sm"
              variant="secondary"
              disabled={busy || !canWriteBilling}
              onClick={handleApplyCoupon}
            >
              Aplicar
            </Button>
          </div>
        </div>
      </div>

      {/* Cards dos Planos Oficiais (Sincronizados com SuperAdmin) */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {synchronizedPlans.map((plan) => {
          const isCurrent = sub.plan_code === plan.code;
          const cyclePrice = planCyclePrice(plan.monthlyPrice, billingCycle);
          const displayPrice = cyclePrice.total;
          const discountPercent = appliedCoupon?.discountPercent || 0;
          const discountedPrice =
            discountPercent > 0 ? displayPrice * (1 - discountPercent / 100) : displayPrice;

          return (
            <div
              key={plan.code}
              className={`rounded-xl border p-5 flex flex-col justify-between bg-card ${
                isCurrent
                  ? "border-emerald-500 ring-1 ring-emerald-500/40"
                  : plan.badge
                    ? "border-emerald-500/60"
                    : ""
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-base font-bold">{plan.name}</h2>
                  {isCurrent ? (
                    <Badge variant={license?.isVigente ? "default" : "outline"}>
                      {license?.isVigente ? "Plano Atual" : "Plano contratado"}
                    </Badge>
                  ) : plan.badge ? (
                    <Badge variant="secondary">{plan.badge}</Badge>
                  ) : null}
                </div>

                <div className="mt-3">
                  {discountPercent > 0 && (
                    <div className="text-xs line-through text-muted-foreground">
                      {brl(displayPrice)}
                    </div>
                  )}
                  <div className="flex items-baseline gap-1 flex-wrap">
                    <span className="text-3xl font-bold text-emerald-500">
                      {brl(discountedPrice)}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {billingCycle === "yearly" ? cyclePrice.label : plan.priceSuffix}
                    </span>
                  </div>
                  {billingCycle === "yearly" && (
                    <div className="text-[11px] text-muted-foreground">
                      Total anual cobrado de uma vez no PIX (equivale a R${" "}
                      {brl(cyclePrice.monthlyEquivalent)}/mês).
                    </div>
                  )}
                  <div className="text-xs font-medium text-foreground/90 mt-1">
                    {plan.setupFeeLabel}
                  </div>
                </div>

                <div className="my-4 border-t" />

                <ul className="space-y-2 text-xs">
                  {plan.highlights.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <Check className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <p className="text-[11px] text-muted-foreground mt-4">{plan.idealFor}</p>
              </div>

              {(() => {
                const card = resolvePlanCardState({
                  subscription: sub,
                  invoices,
                  planCode: plan.code,
                  viewerIsSuperadmin: isSuperadmin,
                });
                return (
                  <Button
                    className="w-full mt-6"
                    size="sm"
                    variant={isCurrent ? "secondary" : "default"}
                    disabled={busy || card.disabled || !canWriteBilling}
                    onClick={() => handleSelectPlan(plan.code)}
                  >
                    {card.label}
                  </Button>
                );
              })()}
            </div>
          );
        })}
      </div>

      {/* Histórico de Faturas e Webhooks de Pagamento */}
      <div className="rounded-xl border bg-card divide-y text-xs">
        <div className="p-4 font-bold text-sm flex items-center gap-2">
          <Receipt className="h-4 w-4 text-emerald-500" />
          Histórico de Faturas & Cobranças
        </div>

        {invoices.length === 0 ? (
          <div className="p-5 text-muted-foreground">
            Nenhuma fatura gerada ainda. Selecione um plano acima para gerar sua primeira cobrança.
          </div>
        ) : (
          invoices.map((inv) => {
            const display = resolveInvoiceDisplay({ subscription: sub, invoice: inv });
            const isPending = display.showPix;
            const invPixPayload =
              isPending && inv.payment_method === "pix" && saasBilling?.pix_key
                ? buildPixCopyPastePayload({
                    pixKey: saasBilling.pix_key,
                    receiverName: saasBilling.receiver_name || "NEXAPDV",
                    receiverCity: saasBilling.receiver_city || "SAO PAULO",
                    amount: Number(inv.final_amount || 0),
                    txId: `NEXA${
                      String(inv.id || "")
                        .replace(/[^a-zA-Z0-9]/g, "")
                        .slice(0, 16) || "PLAN"
                    }`,
                  })
                : "";

            return (
              <div key={inv.id} className="p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-bold flex items-center gap-2">
                      Plano <span className="uppercase">{inv.plan_code}</span>
                      {isLegacyPlanCode(inv.plan_code) ? " (plano legado, fora de venda)" : ""} — R${" "}
                      {brl(Number(inv.final_amount))}
                      {inv.billing_cycle === "yearly" ? " (total anual, 2 meses grátis)" : ""}
                      <Badge
                        variant={
                          display.kind === "paid"
                            ? "default"
                            : inv.status === "overdue" || display.kind === "unknown"
                              ? "destructive"
                              : "outline"
                        }
                      >
                        {display.badgeLabel}
                      </Badge>
                    </div>
                    <div className="text-muted-foreground mt-0.5">
                      Forma: {inv.payment_method.toUpperCase()} • Ciclo:{" "}
                      {inv.billing_cycle === "yearly" ? "Anual" : "Mensal"}
                      {inv.coupon_code ? ` • Cupom: ${inv.coupon_code}` : ""} • Vencimento:{" "}
                      {new Date(inv.due_date).toLocaleDateString("pt-BR")}
                      {inv.paid_at
                        ? ` • Pago em: ${new Date(inv.paid_at).toLocaleString("pt-BR")}`
                        : ""}
                    </div>
                  </div>
                </div>

                {display.note && !display.showPix && (
                  <div className="text-muted-foreground">{display.note}</div>
                )}
                {/* Área PIX (QR Code + Copia e Cola) visível apenas enquanto a fatura está pendente */}
                {isPending && inv.payment_method === "pix" && (
                  <div className="rounded-xl border bg-muted/30 p-4">
                    {invPixPayload ? (
                      <div className="flex flex-col sm:flex-row items-center gap-4">
                        <div className="rounded-xl bg-white p-3 shadow-sm shrink-0">
                          <QRCodeSVG value={invPixPayload} size={160} level="M" />
                        </div>

                        <div className="flex-1 w-full space-y-2.5 text-xs">
                          <div className="space-y-0.5">
                            <div className="font-semibold text-sm">{display.pixTitle}</div>
                            {display.note && (
                              <div className="text-muted-foreground">{display.note}</div>
                            )}
                            <div className="text-muted-foreground">
                              Favorecido: <strong>{saasBilling?.receiver_name}</strong>{" "}
                              {saasBilling?.bank_name ? `(${saasBilling.bank_name})` : ""}
                            </div>
                            <div className="text-muted-foreground">
                              Valor exato:{" "}
                              <strong className="text-emerald-500">
                                {brl(Number(inv.final_amount))}
                              </strong>
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-semibold uppercase text-muted-foreground">
                              PIX Copia e Cola
                            </label>
                            <div className="flex gap-2">
                              <Input
                                readOnly
                                value={invPixPayload}
                                className="h-9 text-xs font-mono"
                              />
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => {
                                  navigator.clipboard.writeText(invPixPayload);
                                  toast.success("Código PIX Copia e Cola copiado!");
                                }}
                              >
                                Copiar
                              </Button>
                            </div>
                          </div>

                          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-600 dark:text-amber-400">
                            <strong>Após pagar,</strong> envie o comprovante para o suporte para
                            confirmação
                            {display.kind === "activation"
                              ? " e ativação imediata."
                              : display.kind === "renewal"
                                ? " da renovação."
                                : " do upgrade."}
                          </div>
                          <div className="space-y-1.5">
                            <label className="text-[11px] font-semibold uppercase text-muted-foreground">
                              Comprovante / observação para o suporte
                            </label>
                            <div className="flex flex-wrap gap-2">
                              <Input
                                disabled={!canWriteBilling}
                                value={noteDrafts[inv.id] ?? inv.customer_note ?? ""}
                                onChange={(e) =>
                                  setNoteDrafts((prev) => ({ ...prev, [inv.id]: e.target.value }))
                                }
                                placeholder="Ex.: Pix pago às 14:32, comprovante enviado no WhatsApp"
                                className="h-9 text-xs flex-1 min-w-56"
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                disabled={busy || !canWriteBilling}
                                onClick={async () => {
                                  setBusy(true);
                                  try {
                                    await setInvoiceCustomerNote(
                                      inv.id,
                                      noteDrafts[inv.id] ?? inv.customer_note ?? "",
                                    );
                                    toast.success("Comprovante/observação registrado na fatura.");
                                    qc.invalidateQueries({
                                      queryKey: ["my-subscription-dashboard"],
                                    });
                                  } catch (e) {
                                    toast.error((e as Error).message);
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                              >
                                Registrar
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={busy || !canWriteBilling}
                                onClick={async () => {
                                  setBusy(true);
                                  try {
                                    await cancelPendingInvoice(inv.id);
                                    toast.success(
                                      "Fatura pendente cancelada. Seu plano atual não mudou.",
                                    );
                                    qc.invalidateQueries({
                                      queryKey: ["my-subscription-dashboard"],
                                    });
                                  } catch (e) {
                                    toast.error((e as Error).message);
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                              >
                                Cancelar esta fatura
                              </Button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
                        Chave PIX do administrador ainda não configurada no SuperAdmin. Entre em
                        contato com o suporte.
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
