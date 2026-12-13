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
