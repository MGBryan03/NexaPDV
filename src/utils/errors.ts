import { ZodError } from "zod";

const ERROR_TRANSLATIONS: Array<[RegExp, string]> = [
  [/PIN do gerente inválido/i, "PIN do gerente inválido. Autorização negada."],
  [/permission denied/i, "Permissão negada para esta operação. Contate o administrador."],
  [/Estoque insuficiente/i, "Estoque insuficiente para concluir a operação."],
  [/Caixa fechado/i, "Caixa fechado. Abra o caixa antes de registrar vendas."],
  [/Licença inativa/i, "Sua licença está inativa ou pendente de ativação."],
  [/Invalid login credentials/i, "E-mail ou senha incorretos."],
  [/Failed to fetch|NetworkError/i, "Falha de conexão com o servidor. Verifique sua internet."],
];

export function formatAppError(error: unknown): string {
  if (error instanceof ZodError) {
    return error.errors[0]?.message || "Dados inválidos no formulário.";
  }

  let rawMessage = "Erro inesperado ao processar a operação.";

  if (typeof error === "string") {
    rawMessage = error;
  } else if (error && typeof error === "object" && "message" in error) {
    rawMessage = String((error as { message: unknown }).message);
  }

  for (const [pattern, friendlyMessage] of ERROR_TRANSLATIONS) {
    if (pattern.test(rawMessage)) {
      return friendlyMessage;
    }
  }

  return rawMessage;
}
