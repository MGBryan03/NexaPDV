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

/**
 * Máquina de estados canônica da licença (correção 16/12/2026, print
 * do Superadmin: formulário "Ativo" x badge "Pendente" na mesma
 * empresa).
 *
 * Fonte única de verdade: `saas_subscriptions` (status bruto +
 * expires_at + trial_ends_at + grace_until). `companies` NÃO tem
 * status/plano de licença. O estado EFETIVO é derivado aqui com a
 * MESMA precedência de `public.get_company_license_state`
 * (migration 202612150010), que é quem decide can_write no banco:
 *
 * 1. aliases de suspensão (suspended/suspenso/bloqueado/canceled/
 *    cancelado/inativo) => suspended, sem escrita;
 * 2. trialing: trial vencido => grace_period se dentro da
 *    tolerância, senão expired; trial vigente => trialing;
 * 3. active/ativo/past_due: vencimento passado => grace_period se
 *    dentro da tolerância, senão expired; vigente => active
 *    (past_due vigente => grace_period);
 * 4. pending_activation: vencimento passado => expired, senão
 *    pending_activation (onboarding, escrita básica liberada);
 * 5. qualquer outro valor (incl. vazio/ausente numa linha existente)
 *    => unknown no front, SEM escrita: o banco trata desconhecido
 *    como suspended (fail-closed). Nunca mascarar desconhecido como
 *    "Pendente" (badge antigo) nem como "Ativo" (primeira opção do
 *    <select> quando o value não existe nas opções — causa do print:
 *    status fora do enum de 4 valores do front, ex. trialing, caía
 *    no fallback Pendente da lista e o formulário exibia "Ativo").
 *
 * Tolerância: grace_until explícito vence; senão expires_at +
 * grace_period_days do plano (padrão 5, igual ao SQL).
 *
 * Toda exibição (badge, formulário, filtro, contadores, Minha
 * Assinatura) deriva de resolveLicenseState; o <select> do
 * Superadmin edita o status BRUTO canônico e mostra o efetivo ao
 * lado, com aviso quando divergem ou quando há rascunho não salvo.
 */
export type CanonicalSubscriptionStatus =
  "pending_activation" | "active" | "trialing" | "past_due" | "suspended";

export type EffectiveLicenseState =
  | "active"
  | "trialing"
  | "grace_period"
  | "expired"
  | "suspended"
  | "pending_activation"
  | "unknown";

export const CANONICAL_SUBSCRIPTION_STATUSES: readonly CanonicalSubscriptionStatus[] = [
  "active",
  "pending_activation",
  "trialing",
  "past_due",
  "suspended",
];

const STATUS_ALIASES: Record<string, CanonicalSubscriptionStatus> = {
  active: "active",
  ativo: "active",
  pending_activation: "pending_activation",
  trialing: "trialing",
  past_due: "past_due",
  suspended: "suspended",
  suspenso: "suspended",
  bloqueado: "suspended",
  canceled: "suspended",
  cancelled: "suspended",
  cancelado: "suspended",
  inativo: "suspended",
};

/** Normaliza alias conhecido; desconhecido/vazio => null (não mascara). */
export function normalizeSubscriptionStatus(
  raw: string | null | undefined,
): CanonicalSubscriptionStatus | null {
  const key = String(raw ?? "")
    .trim()
    .toLowerCase();
  return STATUS_ALIASES[key] ?? null;
}

export interface LicenseStateInput {
  status?: string | null;
  expires_at?: string | null;
  trial_ends_at?: string | null;
  grace_until?: string | null;
  grace_period_days?: number | null;
}

export interface LicenseState {
  /** Status como veio do banco (trim/lower), "" se ausente. */
  rawStatus: string;
  /** Status bruto normalizado, null se desconhecido. */
  normalizedStatus: CanonicalSubscriptionStatus | null;
  effective: EffectiveLicenseState;
  /** Espelha can_write_operations do banco. */
  canWrite: boolean;
  /** Licença vigente para uso/renovação: active, trialing ou tolerância. */
  isVigente: boolean;
  /** Rótulo único do estado efetivo (badge/filtro/contador). */
  label: string;
  variant: "default" | "secondary" | "destructive" | "outline";
  /**
   * Divergência bruto x efetivo (ou desconhecido) que a tela deve
   * mostrar em vez de esconder; null quando bruto e efetivo batem.
   */
  divergence: string | null;
}

const EFFECTIVE_LABELS: Record<Exclude<EffectiveLicenseState, "unknown">, string> = {
  active: "Ativo",
  trialing: "Em avaliação",
  grace_period: "Em tolerância",
  expired: "Vencido",
  suspended: "Suspenso",
  pending_activation: "Aguardando ativação",
};

const EFFECTIVE_VARIANTS: Record<EffectiveLicenseState, LicenseState["variant"]> = {
  active: "default",
  trialing: "secondary",
  grace_period: "destructive",
  expired: "destructive",
  suspended: "secondary",
  pending_activation: "outline",
  unknown: "destructive",
};

function parseTime(iso?: string | null): number | null {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? null : t;
}

export function resolveLicenseState(
  input: LicenseStateInput | null | undefined,
  now: Date = new Date(),
): LicenseState {
  const rawStatus = String(input?.status ?? "")
    .trim()
    .toLowerCase();
  const normalizedStatus = normalizeSubscriptionStatus(rawStatus);
  const nowMs = now.getTime();
  const expiresMs = parseTime(input?.expires_at);
  const trialEndsMs = parseTime(input?.trial_ends_at);
  const graceDays = Math.max(0, input?.grace_period_days ?? 5);
  const graceDeadlineMs =
    parseTime(input?.grace_until) ??
    (expiresMs !== null ? expiresMs + graceDays * 24 * 60 * 60 * 1000 : null);
  const inGrace = graceDeadlineMs !== null && graceDeadlineMs >= nowMs;

  let effective: EffectiveLicenseState;
  let canWrite = false;
  if (normalizedStatus === "suspended") {
    effective = "suspended";
  } else if (normalizedStatus === "trialing") {
    if (trialEndsMs !== null && trialEndsMs < nowMs) {
      effective = inGrace ? "grace_period" : "expired";
      canWrite = inGrace;
    } else {
      effective = "trialing";
      canWrite = true;
    }
  } else if (normalizedStatus === "active" || normalizedStatus === "past_due") {
    if (expiresMs !== null && expiresMs < nowMs) {
      effective = inGrace ? "grace_period" : "expired";
      canWrite = inGrace;
    } else {
      effective = normalizedStatus === "past_due" ? "grace_period" : "active";
      canWrite = true;
    }
  } else if (normalizedStatus === "pending_activation") {
    if (expiresMs !== null && expiresMs < nowMs) {
      effective = "expired";
    } else {
      effective = "pending_activation";
      canWrite = true;
    }
  } else {
    effective = "unknown";
  }

  const label =
    effective === "unknown"
      ? `Status desconhecido${rawStatus ? `: ${rawStatus}` : " (sem assinatura)"}`
      : EFFECTIVE_LABELS[effective];

  let divergence: string | null = null;
  if (effective === "unknown") {
    divergence =
      `Status bruto "${rawStatus || "(vazio)"}" fora do conjunto canônico ` +
      `(${CANONICAL_SUBSCRIPTION_STATUSES.join(", ")}). O banco trata ` +
      "desconhecido como suspenso (sem escrita); escolha um status " +
      "canônico e salve para corrigir o dado.";
  } else if (normalizedStatus !== null && rawStatus !== normalizedStatus) {
    divergence = `Status bruto "${rawStatus}" é alias de "${normalizedStatus}".`;
  } else if (
    normalizedStatus !== null &&
    normalizedStatus !== effective &&
    !(normalizedStatus === "past_due" && effective === "grace_period")
  ) {
    divergence =
      `Status bruto "${normalizedStatus}" com estado efetivo ` +
      `"${effective}" (${label}) pelo vencimento/tolerância.`;
  } else if (normalizedStatus === "past_due") {
    divergence = 'Status bruto "past_due" (inadimplente) em período de tolerância.';
  }

  return {
    rawStatus,
    normalizedStatus,
    effective,
    canWrite,
    isVigente: effective === "active" || effective === "trialing" || effective === "grace_period",
    label,
    variant: EFFECTIVE_VARIANTS[effective],
    divergence,
  };
}

/**
 * Contadores exaustivos do Superadmin: cada empresa cai em exatamente
 * um balde pelo estado efetivo, então ativos + aguardando +
 * suspensos/vencidos = total (antes trialing/desconhecido sumiam dos
 * KPIs e o badge caía em "Pendente" sem entrar no contador).
 */
export function summarizeLicenseStates(
  rows: LicenseStateInput[],
  now: Date = new Date(),
): { total: number; active: number; pending: number; suspendedOrPastDue: number } {
  let active = 0;
  let pending = 0;
  let suspendedOrPastDue = 0;
  for (const row of rows) {
    const { effective } = resolveLicenseState(row, now);
    if (effective === "active" || effective === "trialing") active += 1;
    else if (effective === "pending_activation") pending += 1;
    else suspendedOrPastDue += 1;
  }
  return { total: rows.length, active, pending, suspendedOrPastDue };
}

export interface SubscriptionLike extends LicenseStateInput {
  plan_code: string;
  status: string;
}

export interface InvoiceLike {
  plan_code: string;
  status: string;
  due_date?: string | null;
  kind?: string | null;
  billing_cycle?: string | null;
  cancelled_reason?: string | null;
}

/** Rank dos planos dos cards (fonte da verdade) p/ upgrade/downgrade. */
export const PLAN_RANK: Record<string, number> = {
  essencial: 1,
  pro: 2,
  business: 3,
  enterprise: 4,
};

export function isLegacyPlanCode(code: string | null | undefined): boolean {
  return !(String(code ?? "").toLowerCase() in PLAN_RANK);
}

/**
 * Preço exibido/cobrado por ciclo: anual é o TOTAL do ano com 2 meses
 * grátis (10x mensal) cobrado de uma vez — nunca mensalidade.
 */
export function planCyclePrice(
  monthlyPrice: number,
  cycle: "monthly" | "yearly",
): { total: number; monthlyEquivalent: number; label: string } {
  if (cycle === "yearly") {
    const total = Math.round(monthlyPrice * 10 * 100) / 100;
    return { total, monthlyEquivalent: total / 12, label: "/ano (2 meses grátis)" };
  }
  return { total: monthlyPrice, monthlyEquivalent: monthlyPrice, label: "/mês" };
}

export type InvoiceKind =
  | "paid"
  | "refunded"
  | "cancelled"
  | "rejected"
  | "activation"
  | "renewal"
  | "plan_change"
  | "downgrade"
  | "unknown";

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

/** Assinatura vigente: estado efetivo active/trialing/tolerância. */
export function isSubscriptionActive(
  subscription: SubscriptionLike | null | undefined,
  now: Date = new Date(),
): boolean {
  if (!subscription) return false;
  return resolveLicenseState(subscription, now).isVigente;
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
  if (status === "cancelled" || status === "rejected") {
    // Substituída/recusada/expirada: só histórico, sem QR e sem
    // bloquear card. O motivo fica visível (auditoria da troca).
    return {
      kind: status,
      badgeLabel: status === "rejected" ? "Recusada" : "Cancelada",
      showPix: false,
      pixTitle: null,
      note: invoice.cancelled_reason || null,
    };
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
    // Status de fatura desconhecido não é "pago": exibe o bruto, sem
    // QR e sem bloquear card (fail-safe, sem mascarar).
    return {
      kind: "unknown",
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
    const isDowngrade =
      invoice.kind === "downgrade" ||
      (PLAN_RANK[invoice.plan_code] ?? 0) < (PLAN_RANK[subscription!.plan_code] ?? 0);
    if (isDowngrade) {
      return {
        kind: "downgrade",
        badgeLabel: status === "overdue" ? "Downgrade vencido" : "Downgrade aguardando aprovação",
        showPix: true,
        pixTitle: `Pague via PIX para confirmar a troca para o plano ${invoice.plan_code.toUpperCase()}`,
        note:
          `Seu plano atual (${subscription!.plan_code.toUpperCase()}) segue ativo` +
          `${expiresLabel ? ` até ${expiresLabel}` : ""}; o downgrade aprovado vale a partir do fim do ciclo já pago, sem corte imediato.`,
      };
    }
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
  const suspended = normalizeSubscriptionStatus(subscription?.status) === "suspended";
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
    // com fatura de renovação pendente do mesmo plano. O rótulo segue
    // o estado efetivo (avaliação/tolerância não viram "Ativo").
    const effective = resolveLicenseState(subscription, now).effective;
    const vigenteLabel =
      effective === "trialing"
        ? "Plano Atual — Em avaliação"
        : effective === "grace_period"
          ? "Plano Atual — Em tolerância"
          : "Plano Atual — Ativo";
    return pendingForPlan
      ? { isCurrent, label: vigenteLabel, disabled: true }
      : { isCurrent, label: "Renovar Plano Atual", disabled: false };
  }

  if (pendingForPlan) {
    // Só o plano alvo da fatura pendente aguarda; os demais não.
    const isDowngrade =
      pendingForPlan.kind === "downgrade" ||
      (subscription != null &&
        (PLAN_RANK[planCode] ?? 0) < (PLAN_RANK[subscription.plan_code] ?? 0));
    return {
      isCurrent,
      label: !active
        ? "Aguardando Aprovação"
        : isDowngrade
          ? "Downgrade aguardando aprovação"
          : "Upgrade aguardando aprovação",
      disabled: true,
    };
  }

  if (!subscription) {
    return { isCurrent, label: "Escolher este Plano", disabled: false };
  }
  if (isCurrent) {
    return {
      isCurrent,
      label:
        normalizeSubscriptionStatus(subscription.status) === "past_due"
          ? "Renovar Plano Atual"
          : "Ativar este Plano",
      disabled: false,
    };
  }
  return { isCurrent, label: "Mudar para este Plano", disabled: false };
}
