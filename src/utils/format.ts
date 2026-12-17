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
