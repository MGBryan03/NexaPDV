/**
 * Estado da tela /minha-assinatura (correção 16/12/2026).
 *
 * Causa raiz do bug dos prints: a página tratava QUALQUER fatura
 * pendente como "aguardando aprovação para liberar o plano" — todos
 * os cards ficavam desabilitados com esse rótulo e o QR Pix pedia
 * pagamento para liberar um plano que já estava ATIVO (Essencial,
 * vencimento 18/12/2026, com uma fatura pendente do mesmo plano).
 *
 * Regra corrigida, por relação entre fatura e assinatura:
 * - assinatura ativa + fatura pendente do MESMO plano = renovação do
 *   próximo ciclo. O plano atual continua ativo; o QR, quando
 *   exibido, é de renovação — nunca de "liberação" do plano vigente.
 * - assinatura ativa + fatura pendente de OUTRO plano = upgrade/troca
 *   aguardando pagamento/aprovação. Só o card do plano alvo fica
 *   aguardando; o atual segue "Plano Atual — Ativo" e os demais
 *   planos continuam com ação de troca disponível.
 * - sem assinatura ativa (ausente, pending_activation ou suspensa) +
 *   fatura pendente = ativação/reativação: aí sim o pagamento libera.
 * - fatura paga/estornada é só histórico: sem QR e sem bloquear card.
 * - superadmin vendo a empresa vê o mesmo estado coerente da empresa
 *   (a tela é da empresa selecionada); nenhum atalho esconde fatura
 *   nem transforma plano ativo em "aguardando aprovação".
 */

export interface SubscriptionLike {
  plan_code: string;
  status: string;
  expires_at?: string | null;
}

export interface InvoiceLike {
  plan_code: string;
  status: string;
  due_date?: string | null;
}

export type InvoiceKind = "paid" | "refunded" | "activation" | "renewal" | "plan_change";

export interface InvoiceDisplay {
  kind: InvoiceKind;
  /** Rótulo do selo no histórico de faturas. */
  badgeLabel: string;
  /** QR Pix só para fatura realmente pendente de pagamento. */
  showPix: boolean;
  /** Título da área Pix; nunca "liberar" plano já ativo. */
  pixTitle: string | null;
  /** Nota de coerência exibida junto à fatura (quando necessária). */
  note: string | null;
}

export interface PlanCardState {
  isCurrent: boolean;
  label: string;
  disabled: boolean;
}

const PENDING_STATUSES = new Set(["pending", "overdue", "awaiting_approval"]);

export function isPendingInvoice(invoice: InvoiceLike): boolean {
  return PENDING_STATUSES.has(String(invoice.status || "").toLowerCase());
}

/** Assinatura vigente: status active e vencimento ausente ou futuro. */
export function isSubscriptionActive(
  subscription: SubscriptionLike | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!subscription || subscription.status !== "active") return false;
  if (!subscription.expires_at) return true;
  const expires = new Date(subscription.expires_at).getTime();
  return Number.isNaN(expires) || expires > now.getTime();
}

function formatDate(iso?: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString("pt-BR");
}

export function resolveInvoiceDisplay(params: {
  subscription: SubscriptionLike | null | undefined;
  invoice: InvoiceLike;
  now?: Date;
}): InvoiceDisplay {
  const { subscription, invoice } = params;
  const now = params.now ?? new Date();
  const status = String(invoice.status || "").toLowerCase();

  if (status === "paid") {
    return { kind: "paid", badgeLabel: "Pago", showPix: false, pixTitle: null, note: null };
  }
  if (status === "refunded") {
    return {
      kind: "refunded",
      badgeLabel: "Estornado",
      showPix: false,
      pixTitle: null,
      note: null,
    };
  }
  if (!isPendingInvoice(invoice)) {
    return {
      kind: "paid",
      badgeLabel: status || "—",
      showPix: false,
      pixTitle: null,
      note: null,
    };
  }

  const active = isSubscriptionActive(subscription, now);
  const samePlan = Boolean(subscription) && subscription!.plan_code === invoice.plan_code;
  const expiresLabel = formatDate(subscription?.expires_at);

  if (active && samePlan) {
    return {
      kind: "renewal",
      badgeLabel: status === "overdue" ? "Renovação vencida" : "Renovação pendente",
      showPix: true,
      pixTitle: "Pague via PIX para renovar seu plano",
      note:
        `Seu plano atual já está ativo${expiresLabel ? ` até ${expiresLabel}` : ""}. ` +
        "Esta cobrança é da renovação do próximo ciclo e não bloqueia o uso atual.",
    };
  }

  if (active && !samePlan) {
    return {
      kind: "plan_change",
      badgeLabel: status === "overdue" ? "Upgrade vencido" : "Upgrade aguardando aprovação",
      showPix: true,
      pixTitle: `Pague via PIX para confirmar a troca para o plano ${invoice.plan_code.toUpperCase()}`,
      note:
        `Seu plano atual (${subscription!.plan_code.toUpperCase()}) segue ativo` +
        `${expiresLabel ? ` até ${expiresLabel}` : ""} enquanto o upgrade não é aprovado.`,
    };
  }

  // Sem assinatura vigente: o pagamento é o que ativa/reativa.
  const suspended = subscription?.status === "suspended";
  return {
    kind: "activation",
    badgeLabel: status === "overdue" ? "Vencido" : "Aguardando Aprovação",
    showPix: true,
    pixTitle: suspended
      ? "Pague via PIX para reativar seu plano"
      : "Pague via PIX para liberar seu plano",
    note: null,
  };
}

export function resolvePlanCardState(params: {
  subscription: SubscriptionLike | null | undefined;
  invoices: InvoiceLike[];
  planCode: string;
  /** Superadmin vê o estado da empresa, sem atalho nem bloqueio extra. */
  viewerIsSuperadmin?: boolean;
  now?: Date;
}): PlanCardState {
  const { subscription, invoices, planCode } = params;
  const now = params.now ?? new Date();
  const isCurrent = Boolean(subscription) && subscription!.plan_code === planCode;
  const active = isSubscriptionActive(subscription, now);
  const pendingForPlan = invoices.find(
    (invoice) => invoice.plan_code === planCode && isPendingInvoice(invoice),
  );

  if (isCurrent && active) {
    // Plano vigente nunca aparece como "aguardando aprovação", mesmo
    // com fatura de renovação pendente do mesmo plano.
    return pendingForPlan
      ? { isCurrent, label: "Plano Atual — Ativo", disabled: true }
      : { isCurrent, label: "Renovar Plano Atual", disabled: false };
  }

  if (pendingForPlan) {
    // Só o plano alvo da fatura pendente aguarda; os demais não.
    return {
      isCurrent,
      label: active ? "Upgrade aguardando aprovação" : "Aguardando Aprovação",
      disabled: true,
    };
  }

  if (!subscription) {
    return { isCurrent, label: "Escolher este Plano", disabled: false };
  }
  if (isCurrent) {
    return {
      isCurrent,
      label: subscription.status === "past_due" ? "Renovar Plano Atual" : "Ativar este Plano",
      disabled: false,
    };
  }
  return { isCurrent, label: "Mudar para este Plano", disabled: false };
}
