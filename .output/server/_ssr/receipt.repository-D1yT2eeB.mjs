import { i as supabase, r as getCurrentCompanyId } from "./client-CXoBwr5G.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/receipt.repository-D1yT2eeB.mjs
var DEFAULT_RECEIPT_SETTINGS = {
	store_name: "SUA EMPRESA",
	cnpj: "",
	address: "",
	city: "",
	phone: "",
	pix_key: "",
	logo_url: "",
	paper_width: "58mm",
	footer_message: "Obrigado e volte sempre!",
	show_barcode: true,
	printer_name: "",
	silent_print: false,
	auto_print_on_sale: true,
	next_receipt_number: 1
};
async function fetchReceiptSettings() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) return {
		company_id: "",
		...DEFAULT_RECEIPT_SETTINGS
	};
	const { data } = await supabase.from("receipt_settings").select("*").eq("company_id", companyId).maybeSingle();
	if (!data) return {
		company_id: companyId,
		...DEFAULT_RECEIPT_SETTINGS
	};
	return {
		...DEFAULT_RECEIPT_SETTINGS,
		...data,
		company_id: companyId
	};
}
async function saveReceiptSettings(input) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { error } = await supabase.from("receipt_settings").upsert({
		company_id: companyId,
		...input,
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	}, { onConflict: "company_id" });
	if (error) throw error;
}
async function allocateReceiptNumber(saleId) {
	const { data, error } = await supabase.rpc("allocate_next_receipt_number", { _sale_id: saleId ?? null });
	if (error) throw error;
	return Number(data || 1);
}
async function registerReceiptPrint(saleId) {
	const { data, error } = await supabase.rpc("register_receipt_print", { _sale_id: saleId });
	if (error) throw error;
	return Number(data || 1);
}
//#endregion
export { saveReceiptSettings as a, registerReceiptPrint as i, allocateReceiptNumber as n, fetchReceiptSettings as r, DEFAULT_RECEIPT_SETTINGS as t };
