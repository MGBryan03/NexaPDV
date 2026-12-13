import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { QRCodeSVG } from "qrcode.react";
import { fetchActiveSaasPlans } from "@/services/superadmin.service";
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
import {
  getSubscriptionDashboard,
  applyPromoCoupon,
  toggleAutoRenew,
  requestPlanChangeAndGenerateInvoice,
  processPaymentWebhookEvent,
  getSaasBillingSettings,
  buildPixCopyPastePayload,
} from "@/services/subscription.service";

export const Route = createFileRoute("/_authenticated/minha-assinatura")({
  component: MinhaAssinaturaPage,
});

function MinhaAssinaturaPage() {
  const qc = useQueryClient();
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("monthly");
  const [paymentMethod, setPaymentMethod] = useState<"pix" | "credit_card" | "boleto">("pix");
  const [couponInput, setCouponInput] = useState("");
  const [busy, setBusy] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["my-subscription-dashboard"],
    queryFn: async () => {
      const companyId = await getCurrentCompanyId();
      if (!companyId) throw new Error("Empresa não identificada.");
      return { companyId, ...(await getSubscriptionDashboard(companyId)) };
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const sub = data?.subscription;
  const plans = data?.plans || [];
  const invoices = data?.invoices || [];
  const announcements = data?.announcements || [];

  const { data: saasBilling } = useQuery({
    queryKey: ["saas-billing-settings"],
    queryFn: getSaasBillingSettings,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  });

  const { data: dbPlans } = useQuery({
    queryKey: ["public-saas-plans"],
    queryFn: fetchActiveSaasPlans,
    staleTime: 30_000,
  });

  const synchronizedPlans = useMemo(() => {
    const fallbackPlans = [
      {
        code: "essencial",
        name: "NexaPDV Essencial",
        monthlyPrice: 100.0,
        priceSuffix: "/mês",
        setupFeeLabel: "Implantação: R$ 400,00",
        idealFor: "Ideal para pequenos bares, adegas e comércios de bairro.",
        highlights: [
          "1 terminal de caixa",
          "Frente de caixa completa",
          "Cadastro de produtos",
          "Controle de estoque básico",
          "Histórico de vendas",
          "Abertura e fechamento de caixa",
          "Comprovantes não fiscais",
          "Hospedagem e manutenção",
          "Atualizações de segurança",
          "Suporte básico",
        ],
      },
      {
        code: "pro",
        name: "NexaPDV Pro",
        monthlyPrice: 159.9,
        priceSuffix: "/mês",
        setupFeeLabel: "Implantação: R$ 700,00",
        badge: "Principal oferta",
        idealFor: "Ideal para estabelecimentos que precisam de maior controle operacional.",
        highlights: [
          "Tudo do plano Essencial",
          "Até 3 terminais de caixa",
          "Múltiplos operadores",
          "Cargos e permissões",
          "PDV 2.0",
          "Pagamentos divididos",
          "Estoque avançado",
          "Inventário de produtos",
          "Dashboard administrativo",
          "Relatórios avançados",
          "Personalização de comprovantes",
        ],
      },
      {
        code: "business",
        name: "NexaPDV Business",
        monthlyPrice: 229.9,
        priceSuffix: "/mês",
        setupFeeLabel: "Implantação: R$ 1.000,00",
        idealFor: "Ideal para empresas que desejam centralizar toda a gestão fiscal e financeira.",
        highlights: [
          "Tudo do plano Pro",
          "Até 5 terminais de caixa",
          "Emissão fiscal NFC-e / NF-e",
          "Gestão financeira completa",
          "Contas a pagar e receber",
          "Controle de fiado",
          "Cadastro de fornecedores",
          "Gestão de compras",
          "CRM de clientes",
          "Programa de fidelidade",
          "Controle de lucratividade",
          "Módulo específico do segmento",
          "Suporte prioritário",
        ],
      },
      {
        code: "enterprise",
        name: "NexaPDV Enterprise",
        monthlyPrice: 349.9,
        priceSuffix: "/mês, a partir de",
        setupFeeLabel: "Implantação: a partir de R$ 1.800,00",
        idealFor:
          "Ideal para empresas maiores com múltiplas filiais, API e operação fiscal avançada.",
        highlights: [
          "Tudo do plano Business",
          "Múltiplas filiais",
          "Módulo fiscal completo (NFC-e / NF-e e XML)",
          "Terminais adicionais conforme contrato",
          "Funcionamento offline",
          "Aplicativo desktop avançado",
          "Acesso à API",
          "Integração com e-commerce",
          "Sincronização de estoque",
          "Integrações comerciais",
          "Treinamento especializado",
          "Suporte prioritário com prazo contratual",
        ],
      },
    ];

    if (!dbPlans || dbPlans.length === 0) return fallbackPlans;

    return dbPlans.map((p) => ({
      code: p.code,
      name: p.name,
      monthlyPrice: Number(p.monthly_price),
      priceSuffix: p.price_suffix || "/mês",
      setupFeeLabel:
        p.setup_fee_label ||
        `Implantação: R$ ${Number(p.setup_fee || 0)
          .toFixed(2)
          .replace(".", ",")}`,
      badge: p.badge_label || undefined,
      idealFor: p.ideal_for || "",
      highlights: p.features && p.features.length > 0 ? p.features : [],
    }));
  }, [dbPlans]);

  const pendingInvoice = useMemo(
    () =>
      invoices.find(
        (inv) => inv.status === "pending" || inv.status === ("awaiting_approval" as string),
      ) || null,
    [invoices],
  );

  const hasPendingPayment =
    sub?.status === ("pending_payment" as string) || Boolean(pendingInvoice);

  const daysRemaining = useMemo(() => {
    if (!sub?.expires_at) return null;
    const diff = new Date(sub.expires_at).getTime() - Date.now();
    return Math.ceil(diff / (1000 * 60 * 60 * 24));
  }, [sub?.expires_at]);

  const isTrialActive = useMemo(() => {
    if (!sub?.trial_ends_at) return false;
    return new Date(sub.trial_ends_at).getTime() > Date.now();
  }, [sub?.trial_ends_at]);

  async function handleApplyCoupon() {
    if (!data?.companyId) return;
    setBusy(true);
    try {
      const res = await applyPromoCoupon(data.companyId, couponInput);
      toast.success(`Cupom ${res.code} aplicado! ${res.discountPercent}% de desconto.`);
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
      await requestPlanChangeAndGenerateInvoice({
        companyId: data.companyId,
        targetPlanCode: planCode,
        billingCycle,
        paymentMethod,
      });
      toast.success("Fatura gerada! Confira abaixo na lista de cobranças.");
      qc.invalidateQueries({ queryKey: ["my-subscription-dashboard"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSimulateWebhookApproved(invoiceId: string) {
    setBusy(true);
    try {
      await processPaymentWebhookEvent({
        invoiceId,
        eventType: "payment.approved",
      });
      toast.success("Pagamento confirmado e assinatura renovada automaticamente!");
      qc.invalidateQueries({ queryKey: ["my-subscription-dashboard"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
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

      {daysRemaining !== null && daysRemaining <= 5 && daysRemaining >= 0 && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-center gap-2.5 text-xs text-amber-300">
          <Clock className="h-4 w-4 shrink-0" />
          <span>
            <strong>Aviso de Vencimento:</strong> sua licença vence em{" "}
            <strong>{daysRemaining} dia(s)</strong> (
            {new Date(sub.expires_at!).toLocaleDateString("pt-BR")}).
          </span>
        </div>
      )}

      {sub.status === "past_due" && (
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
            <Badge variant={sub.status === "active" ? "default" : "destructive"}>
              {sub.status === "active"
                ? "Ativa"
                : sub.status === "past_due"
                  ? "Em Tolerância"
                  : sub.status === "pending_activation"
                    ? "Aguardando Ativação"
                    : "Suspensa"}
            </Badge>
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
            checked={sub.auto_renew}
            onChange={async (e) => {
              await toggleAutoRenew(data.companyId, e.target.checked);
              toast.success(
                e.target.checked
                  ? "Renovação automática ativada."
                  : "Renovação automática desativada.",
              );
              qc.invalidateQueries({ queryKey: ["my-subscription-dashboard"] });
            }}
          />
          <RefreshCw className="h-3.5 w-3.5 text-emerald-400" />
          Renovação automática
        </label>
      </div>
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
              <option value="pix">PIX (Liberação imediata)</option>
              <option value="credit_card">Cartão de Crédito</option>
              <option value="boleto">Boleto Bancário</option>
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <div className="font-semibold flex items-center gap-1.5">
            <Tag className="h-3.5 w-3.5 text-amber-400" />
            Cupom Promocional
            {sub.applied_coupon && (
              <Badge variant="default">
                {sub.applied_coupon} (-{sub.discount_percent}%)
              </Badge>
            )}
          </div>
          <div className="flex gap-2">
            <Input
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value)}
              placeholder="Ex: BEMVINDO20 ou NEXA10"
              className="h-8 text-xs uppercase"
            />
            <Button size="sm" variant="secondary" disabled={busy} onClick={handleApplyCoupon}>
              Aplicar
            </Button>
          </div>
        </div>
      </div>

      {/* Cards dos Planos Oficiais (Sincronizados com SuperAdmin) */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {synchronizedPlans.map((plan) => {
          const isCurrent = sub.plan_code === plan.code;
          const displayPrice =
            billingCycle === "yearly" ? (plan.monthlyPrice * 10) / 12 : plan.monthlyPrice;
          const discountedPrice =
            sub.discount_percent > 0
              ? displayPrice * (1 - sub.discount_percent / 100)
              : displayPrice;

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
                    <Badge variant="default">Plano Atual</Badge>
                  ) : plan.badge ? (
                    <Badge variant="secondary">{plan.badge}</Badge>
                  ) : null}
                </div>

                <div className="mt-3">
                  {sub.discount_percent > 0 && (
                    <div className="text-xs line-through text-muted-foreground">
                      R$ {displayPrice.toFixed(2).replace(".", ",")}
                    </div>
                  )}
                  <div className="flex items-baseline gap-1 flex-wrap">
                    <span className="text-3xl font-bold text-emerald-500">
                      R$ {discountedPrice.toFixed(2).replace(".", ",")}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {billingCycle === "yearly" ? "/mês (anual)" : plan.priceSuffix}
                    </span>
                  </div>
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

              <Button
                className="w-full mt-6"
                size="sm"
                variant={isCurrent ? "secondary" : "default"}
                disabled={busy || hasPendingPayment}
                onClick={() => handleSelectPlan(plan.code)}
              >
                {hasPendingPayment
                  ? "Aguardando Aprovação"
                  : isCurrent
                    ? "Renovar Plano Atual"
                    : "Mudar para este Plano"}
              </Button>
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
            const isPending = inv.status === "pending" || inv.status === "overdue";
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
                      Plano <span className="uppercase">{inv.plan_code}</span> — R${" "}
                      {Number(inv.final_amount).toFixed(2).replace(".", ",")}
                      <Badge
                        variant={
                          inv.status === "paid"
                            ? "default"
                            : inv.status === "overdue"
                              ? "destructive"
                              : "outline"
                        }
                      >
                        {inv.status === "paid"
                          ? "Pago"
                          : inv.status === "pending"
                            ? "Aguardando Aprovação"
                            : inv.status === "overdue"
                              ? "Vencido"
                              : "Estornado"}
                      </Badge>
                    </div>
                    <div className="text-muted-foreground mt-0.5">
                      Forma: {inv.payment_method.toUpperCase()} • Vencimento:{" "}
                      {new Date(inv.due_date).toLocaleDateString("pt-BR")}
                      {inv.paid_at
                        ? ` • Pago em: ${new Date(inv.paid_at).toLocaleString("pt-BR")}`
                        : ""}
                    </div>
                  </div>
                </div>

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
                            <div className="font-semibold text-sm">
                              Pague via PIX para liberar seu plano
                            </div>
                            <div className="text-muted-foreground">
                              Favorecido: <strong>{saasBilling?.receiver_name}</strong>{" "}
                              {saasBilling?.bank_name ? `(${saasBilling.bank_name})` : ""}
                            </div>
                            <div className="text-muted-foreground">
                              Valor exato:{" "}
                              <strong className="text-emerald-500">
                                R$ {Number(inv.final_amount).toFixed(2).replace(".", ",")}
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
                            <strong>Aguardando aprovação do administrador:</strong> após pagar,
                            envie o comprovante para o suporte para ativação imediata.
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
