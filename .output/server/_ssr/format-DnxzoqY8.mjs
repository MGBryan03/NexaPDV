import { s as ZodError } from "../_libs/zod.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/format-DnxzoqY8.mjs
var ERROR_TRANSLATIONS = [
	[/PIN do gerente inválido/i, "PIN do gerente inválido. Autorização negada."],
	[/permission denied/i, "Permissão negada para esta operação. Contate o administrador."],
	[/Estoque insuficiente/i, "Estoque insuficiente para concluir a operação."],
	[/Caixa fechado/i, "Caixa fechado. Abra o caixa antes de registrar vendas."],
	[/Licença inativa/i, "Sua licença está inativa ou pendente de ativação."],
	[/Invalid login credentials/i, "E-mail ou senha incorretos."],
	[/Failed to fetch|NetworkError/i, "Falha de conexão com o servidor. Verifique sua internet."]
];
function formatAppError(error) {
	if (error instanceof ZodError) return error.errors[0]?.message || "Dados inválidos no formulário.";
	let rawMessage = "Erro inesperado ao processar a operação.";
	if (typeof error === "string") rawMessage = error;
	else if (error && typeof error === "object" && "message" in error) rawMessage = String(error.message);
	for (const [pattern, friendlyMessage] of ERROR_TRANSLATIONS) if (pattern.test(rawMessage)) return friendlyMessage;
	return rawMessage;
}
var roundMoney = (value) => Math.round((Number(value || 0) + Number.EPSILON) * 100) / 100;
var brl = (v) => new Intl.NumberFormat("pt-BR", {
	style: "currency",
	currency: "BRL"
}).format(Number(v ?? 0));
var dateTime = (iso) => new Intl.DateTimeFormat("pt-BR", {
	timeZone: "America/Sao_Paulo",
	day: "2-digit",
	month: "2-digit",
	year: "numeric",
	hour: "2-digit",
	minute: "2-digit"
}).format(new Date(iso));
var paymentLabel = {
	dinheiro: "Dinheiro",
	pix: "PIX",
	debito: "Cartão de Débito",
	credito: "Cartão de Crédito"
};
var errMsg = formatAppError;
var PAYMENT_LABEL = {
	dinheiro: "Dinheiro",
	pix: "PIX",
	debito: "Cartão de Débito",
	credito: "Cartão de Crédito",
	fiado: "Fiado / A Prazo",
	multiplo: "Múltiplas Formas"
};
//#endregion
export { paymentLabel as a, errMsg as i, brl as n, roundMoney as o, dateTime as r, PAYMENT_LABEL as t };
