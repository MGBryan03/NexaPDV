import { formatAppError } from "./errors";

export const roundMoney = (value: number): number =>
  Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;

export const brl = (v: number | string | null | undefined) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(v ?? 0));

export const dateTime = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));

export const paymentLabel: Record<string, string> = {
  dinheiro: "Dinheiro",
  pix: "PIX",
  debito: "Cartão de Débito",
  credito: "Cartão de Crédito",
};

export const errMsg = formatAppError;

export const PAYMENT_LABEL: Record<string, string> = {
  dinheiro: "Dinheiro",
  pix: "PIX",
  debito: "Cartão de Débito",
  credito: "Cartão de Crédito",
  fiado: "Fiado / A Prazo",
  multiplo: "Múltiplas Formas",
  transferencia: "Transferência",
  vale_presente: "Vale Presente",
  vale_alimentacao: "Vale Alimentação",
  vale_refeicao: "Vale Refeição",
  credito_cliente: "Crédito do Cliente",
  conta_receber: "Baixa de Conta a Receber",
  sem_reembolso: "Sem Reembolso",
};

/** Máscaras de exibição PT-BR (QA 17/12): telefone/WhatsApp, CPF e CNPJ. */
export function formatPhoneBR(raw: string | null | undefined): string {
  const digits = String(raw ?? "")
    .replace(/\D/g, "")
    .replace(/^55(?=\d{10,11}$)/, "");
  if (digits.length === 11)
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  if (digits.length === 10)
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  return String(raw ?? "");
}

export function formatCpfBR(raw: string | null | undefined): string {
  const d = String(raw ?? "").replace(/\D/g, "");
  return d.length === 11
    ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
    : String(raw ?? "");
}

export function formatCnpjBR(raw: string | null | undefined): string {
  const d = String(raw ?? "").replace(/\D/g, "");
  return d.length === 14
    ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`
    : String(raw ?? "");
}

/** Decimal PT-BR para exibição (vírgula), sem depender de moeda. */
export function decimalBR(value: number | string | null | undefined, digits = 2): string {
  return Number(value ?? 0).toLocaleString("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** Percentual PT-BR: 12.5 -> "12,5%"; inteiros sem casas por padrão. */
export function percentBR(value: number | string | null | undefined, digits?: number): string {
  const num = Number(value ?? 0);
  const places = digits ?? (Number.isInteger(num) ? 0 : 1);
  return `${decimalBR(num, places)}%`;
}

/** Pluralização PT-BR: plural(1,"venda","vendas") -> "1 venda". */
export function plural(count: number, singular: string, pluralForm: string): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

/** Máscara progressiva de telefone/WhatsApp para inputs. */
export function maskPhoneInput(raw: string): string {
  const d = String(raw ?? "")
    .replace(/\D/g, "")
    .replace(/^55(?=\d{10,11}$)/, "")
    .slice(0, 11);
  if (d.length <= 2) return d ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** Máscara progressiva de CNPJ para inputs. */
export function maskCnpjInput(raw: string): string {
  const d = String(raw ?? "")
    .replace(/\D/g, "")
    .slice(0, 14);
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

/** Máscara progressiva CPF (até 11 dígitos) ou CNPJ (12–14) para inputs. */
export function maskCpfCnpjInput(raw: string): string {
  const d = String(raw ?? "").replace(/\D/g, "");
  if (d.length > 11) return maskCnpjInput(d);
  const cpf = d.slice(0, 11);
  if (cpf.length <= 3) return cpf;
  if (cpf.length <= 6) return `${cpf.slice(0, 3)}.${cpf.slice(3)}`;
  if (cpf.length <= 9) return `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6)}`;
  return `${cpf.slice(0, 3)}.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-${cpf.slice(9)}`;
}

/**
 * Rótulos PT-BR para enums crus que vazavam na UI (status/kind/tipo).
 * Valor fora do mapa aparece humanizado (sem underscore), nunca cru
 * em inglês quando conhecido.
 */
export const ENUM_LABELS: Record<string, string> = {
  active: "Ativo",
  inactive: "Inativo",
  pending: "Pendente",
  pending_activation: "Aguardando ativação",
  past_due: "Inadimplente",
  suspended: "Suspenso",
  cancelled: "Cancelado",
  canceled: "Cancelado",
  completed: "Concluído",
  failed: "Falhou",
  delivered: "Entregue",
  processing: "Processando",
  retry: "Aguardando nova tentativa",
  dead_letter: "Falha definitiva",
  open: "Aberto",
  closed: "Fechado",
  paid: "Pago",
  overdue: "Vencido",
  draft: "Rascunho",
  ordered: "Aprovado",
  received: "Recebido",
  partially_received: "Recebido parcial",
  returned: "Devolvido",
  authorized: "Autorizado",
  rejected: "Recusado",
  refunded: "Estornado",
  partially_refunded: "Parcialmente revertido",
  sangria: "Sangria",
  suprimento: "Suprimento",
  income: "Receita",
  expense: "Despesa",
  renewal: "Renovação",
  upgrade: "Troca de plano",
  downgrade: "Troca de plano",
  subscription: "Assinatura",
  setup: "Implantação",
  monthly: "Mensal",
  yearly: "Anual",
  trial: "Avaliação",
  trialing: "Em avaliação",
  em_andamento: "Em andamento",
  resolvido: "Resolvido",
  aberto: "Aberto",
  manual_registered: "Registrado manualmente",
  verified: "Verificado",
  no_subscriber: "Sem assinante",
};

export function enumLabel(raw: string | null | undefined): string {
  const key = String(raw ?? "").trim();
  if (!key) return "—";
  return ENUM_LABELS[key.toLowerCase()] ?? key.replaceAll("_", " ");
}
