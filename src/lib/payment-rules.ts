/**
 * Regras puras de pagamento (38.13), espelhando a validação definitiva do
 * checkout no banco (`checkout_sale_v2`). A UI usa estas regras para falhar
 * cedo com a mesma semântica; o servidor recalcula tudo e é a fonte final.
 *
 * Estados honestos de pagamento:
 * - `manual_registered`: o operador informou que recebeu (dinheiro, Pix
 *   estático conferido no aplicativo do banco, cartão na maquininha). É um
 *   registro manual — nunca apresentado como confirmação de provedor.
 * - `charge_generated`: uma cobrança foi gerada e o cliente recebeu as
 *   instruções (ex.: BR Code Pix estático exibido), sem evidência de
 *   recebimento.
 * - `provider_confirmed`: um provedor comprovou o recebimento (webhook
 *   assinado). Só existe com `verifiedByProvider = true`; sem evidência, o
 *   estado é rebaixado para `manual_registered`, nunca promovido.
 *
 * Troco líquido: `amount` de cada modalidade é o valor APLICADO à venda.
 * Σ modalidades aplicadas = total devido (ou total - saldo a receber, no
 * parcial). O valor entregue pelo cliente fica em `amountReceived` e o troco
 * em `changeAmount`; o dinheiro líquido que fica na gaveta é o dinheiro
 * aplicado (recebido - troco).
 */

export type PaymentStatus = "manual_registered" | "charge_generated" | "provider_confirmed";

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  manual_registered: "Registrado manualmente pelo operador",
  charge_generated: "Cobrança gerada — aguardando recebimento",
  provider_confirmed: "Confirmado pelo provedor",
};

export interface PaymentRuleInput {
  method: string;
  /** Valor entregue/informado pelo cliente nesta modalidade. */
  amount: number;
  installments?: number;
  status?: PaymentStatus | string;
  captureMode?: string;
  verifiedByProvider?: boolean;
  referenceCode?: string | null;
}

export interface AppliedPayment {
  method: string;
  /** Valor aplicado à venda (líquido de troco). */
  amount: number;
  /** Valor entregue pelo cliente. */
  amountReceived: number;
  /** Parcela do troco alocada a esta modalidade (só dinheiro). */
  changeAmount: number;
  installments: number;
  status: PaymentStatus;
  captureMode: string;
  verifiedByProvider: boolean;
  referenceCode: string | null;
}

export interface PaymentEvaluation {
  valid: boolean;
  errors: string[];
  appliedPayments: AppliedPayment[];
  /** Σ valores entregues. */
  totalReceived: number;
  /** Σ valores aplicados à venda. */
  totalApplied: number;
  change: number;
  /** Saldo que vira conta a receber (pagamento parcial/fiado). */
  remaining: number;
  /** Dinheiro líquido que fica na gaveta (recebido em dinheiro - troco). */
  cashNet: number;
}

export const MAX_INSTALLMENTS = 12;

function round2(value: number): number {
  return Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
}

/**
 * Normaliza o estado sem nunca inventar confirmação: `provider_confirmed`
 * exige evidência do provedor; sem ela, vira registro manual.
 */
export function normalizePaymentStatus(input: {
  status?: string | null;
  verifiedByProvider?: boolean;
}): PaymentStatus {
  if (input.status === "provider_confirmed" && input.verifiedByProvider === true) {
    return "provider_confirmed";
  }
  if (input.status === "charge_generated") return "charge_generated";
  return "manual_registered";
}

export function evaluatePayments(params: {
  total: number;
  payments: PaymentRuleInput[];
  allowPartial?: boolean;
}): PaymentEvaluation {
  const total = round2(Math.max(0, params.total));
  const errors: string[] = [];
  const inputs = Array.isArray(params.payments) ? params.payments : [];

  if (inputs.length === 0 && total > 0) {
    errors.push("Informe ao menos uma forma de pagamento.");
  }

  const normalized = inputs.map((p) => {
    const method = String(p.method || "")
      .trim()
      .toLowerCase();
    const amountReceived = round2(p.amount);
    // Ausente = 1x; explícito 0/negativo/NaN é inválido, não vira 1x em silêncio.
    const installments = p.installments === undefined ? 1 : Math.trunc(Number(p.installments));
    if (!method) errors.push("Forma de pagamento não informada.");
    if (!(amountReceived > 0)) {
      errors.push(`Valor inválido na forma de pagamento ${method || "—"}.`);
    }
    if (installments < 1 || installments > MAX_INSTALLMENTS) {
      errors.push(
        `Parcelamento inválido (${installments}x): permitido de 1 a ${MAX_INSTALLMENTS}x.`,
      );
    }
    if (installments > 1 && method !== "credito") {
      errors.push("Parcelamento só é permitido no cartão de crédito.");
    }
    const verifiedByProvider = p.verifiedByProvider === true;
    return {
      method,
      amountReceived,
      installments: method === "credito" ? Math.max(1, installments) : 1,
      status: normalizePaymentStatus({ status: p.status, verifiedByProvider }),
      captureMode: String(p.captureMode || "manual"),
      verifiedByProvider,
      referenceCode: p.referenceCode?.trim() || null,
    };
  });

  // Cobrança gerada e fiado são promessa de recebimento, não recebimento:
  // entram no Σ aplicado (= total devido), mas o valor vira saldo a receber.
  const isPendingReceipt = (p: (typeof normalized)[number]) =>
    p.status === "charge_generated" || p.method === "fiado";
  const totalPromised = round2(normalized.reduce((acc, p) => acc + p.amountReceived, 0));
  const totalReceived = round2(
    normalized.filter((p) => !isPendingReceipt(p)).reduce((acc, p) => acc + p.amountReceived, 0),
  );
  const cashReceived = round2(
    normalized
      .filter((p) => p.method === "dinheiro" && !isPendingReceipt(p))
      .reduce((acc, p) => acc + p.amountReceived, 0),
  );

  const excess = round2(Math.max(0, totalPromised - total));
  const change = round2(Math.min(cashReceived, excess));
  if (excess > change + 0.009) {
    errors.push(
      "Valor pago acima do total sem dinheiro suficiente para troco: reduza Pix/cartão ao valor devido.",
    );
  }

  const pendingReceipt = round2(
    normalized.filter((p) => isPendingReceipt(p)).reduce((acc, p) => acc + p.amountReceived, 0),
  );
  const remaining = round2(Math.max(0, total - (totalReceived - change)));
  if (remaining - pendingReceipt > 0.009 && !params.allowPartial) {
    errors.push(`Valor pago (${totalReceived}) é menor que o total da venda (${total}).`);
  }

  // Troco sai do dinheiro: aloca nas modalidades em dinheiro, da última
  // para a primeira, para o aplicado somar exatamente o devido.
  let changeLeft = change;
  const appliedPayments: AppliedPayment[] = normalized.map((p) => ({
    method: p.method,
    amount: p.amountReceived,
    amountReceived: p.amountReceived,
    changeAmount: 0,
    installments: p.installments,
    status: p.status,
    captureMode: p.captureMode,
    verifiedByProvider: p.verifiedByProvider,
    referenceCode: p.referenceCode,
  }));
  for (let i = appliedPayments.length - 1; i >= 0 && changeLeft > 0; i--) {
    const payment = appliedPayments[i];
    if (!payment || payment.method !== "dinheiro") continue;
    const allocated = round2(Math.min(payment.amountReceived, changeLeft));
    payment.changeAmount = allocated;
    payment.amount = round2(payment.amountReceived - allocated);
    changeLeft = round2(changeLeft - allocated);
  }

  const totalApplied = round2(appliedPayments.reduce((acc, p) => acc + p.amount, 0));
  const cashNet = round2(
    appliedPayments.filter((p) => p.method === "dinheiro").reduce((acc, p) => acc + p.amount, 0),
  );

  return {
    valid: errors.length === 0,
    errors,
    appliedPayments,
    totalReceived,
    totalApplied,
    change,
    remaining,
    cashNet,
  };
}

export interface CardFeeConfigLike {
  feePercent: number;
  extraInstallmentPercent?: number;
  settlementDays?: number;
}

/** Taxa efetiva: base + adicional por parcela além da primeira. */
export function effectiveFeePercent(config: CardFeeConfigLike, installments: number): number {
  const n = Math.max(1, Math.trunc(installments || 1));
  return round2(
    Number(config.feePercent || 0) + Number(config.extraInstallmentPercent || 0) * (n - 1),
  );
}

export function cardFee(params: {
  amount: number;
  installments: number;
  config: CardFeeConfigLike;
}): { feePercent: number; feeAmount: number; netAmount: number } {
  const amount = round2(params.amount);
  const feePercent = effectiveFeePercent(params.config, params.installments);
  const feeAmount = round2((amount * feePercent) / 100);
  return { feePercent, feeAmount, netAmount: round2(amount - feeAmount) };
}

export interface InstallmentReceivable {
  installmentNumber: number;
  installmentCount: number;
  grossAmount: number;
  feePercent: number;
  feeAmount: number;
  netAmount: number;
  expectedDate: string;
}

function addDaysIso(base: Date, days: number): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * Recebíveis de cartão por parcela: bruto dividido em centavos (resíduo na
 * última parcela), taxa da configuração da empresa e vencimento por
 * `settlement_days` + 30 dias por parcela seguinte.
 */
export function installmentSchedule(params: {
  amount: number;
  installments: number;
  config: CardFeeConfigLike;
  saleDate?: Date;
}): InstallmentReceivable[] {
  const amount = round2(params.amount);
  const count = Math.max(1, Math.trunc(params.installments || 1));
  const saleDate = params.saleDate ?? new Date();
  const settlementDays = Math.max(0, Math.trunc(params.config.settlementDays ?? 30));
  const { feePercent } = cardFee({ amount, installments: count, config: params.config });

  const baseGross = Math.floor((amount * 100) / count) / 100;
  const schedule: InstallmentReceivable[] = [];
  let allocated = 0;
  for (let i = 1; i <= count; i++) {
    const grossAmount = i === count ? round2(amount - allocated) : round2(baseGross);
    allocated = round2(allocated + grossAmount);
    const feeAmount = round2((grossAmount * feePercent) / 100);
    schedule.push({
      installmentNumber: i,
      installmentCount: count,
      grossAmount,
      feePercent,
      feeAmount,
      netAmount: round2(grossAmount - feeAmount),
      expectedDate: addDaysIso(saleDate, settlementDays + 30 * (i - 1)),
    });
  }
  return schedule;
}

/** Saldo parcial/fiado vira conta a receber com vencimento definido. */
export function receivableForRemaining(params: {
  remaining: number;
  dueInDays?: number;
  saleDate?: Date;
}): { amount: number; dueDate: string } | null {
  const amount = round2(params.remaining);
  if (amount <= 0.009) return null;
  return {
    amount,
    dueDate: addDaysIso(params.saleDate ?? new Date(), Math.max(0, params.dueInDays ?? 30)),
  };
}
