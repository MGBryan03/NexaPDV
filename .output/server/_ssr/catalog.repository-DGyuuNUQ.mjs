import { i as supabase, r as getCurrentCompanyId } from "./client-CXoBwr5G.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/catalog.repository-DGyuuNUQ.mjs
async function fetchCategories() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) return [];
	const { data, error } = await supabase.from("product_categories").select("*").eq("company_id", companyId).eq("active", true).order("name");
	if (error) throw error;
	return data || [];
}
async function createCategory(name, parentId) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { error } = await supabase.from("product_categories").insert({
		company_id: companyId,
		name: name.trim(),
		parent_id: parentId || null
	});
	if (error) throw error;
}
async function fetchBrands() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) return [];
	const { data, error } = await supabase.from("product_brands").select("*").eq("company_id", companyId).eq("active", true).order("name");
	if (error) throw error;
	return data || [];
}
async function createBrand(name) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { error } = await supabase.from("product_brands").insert({
		company_id: companyId,
		name: name.trim()
	});
	if (error) throw error;
}
async function fetchAllProductBarcodes() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) return [];
	const { data, error } = await supabase.from("product_barcodes").select("*").eq("company_id", companyId);
	if (error) throw error;
	return data || [];
}
async function addProductBarcode(productId, barcode, label) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { error } = await supabase.from("product_barcodes").insert({
		company_id: companyId,
		product_id: productId,
		barcode: barcode.trim(),
		label: label?.trim() || null
	});
	if (error) throw error;
}
async function removeProductBarcode(id) {
	const { error } = await supabase.from("product_barcodes").delete().eq("id", id);
	if (error) throw error;
}
async function fetchAllProductVariants() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) return [];
	const { data, error } = await supabase.from("product_variants").select("*").eq("company_id", companyId).eq("active", true).order("name");
	if (error) throw error;
	return data || [];
}
async function addProductVariant(params) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { error } = await supabase.from("product_variants").insert({
		company_id: companyId,
		product_id: params.product_id,
		name: params.name.trim(),
		sku: params.sku?.trim() || null,
		barcode: params.barcode?.trim() || null,
		price: params.price ?? null,
		stock: params.stock
	});
	if (error) throw error;
}
async function removeProductVariant(id) {
	const { error } = await supabase.from("product_variants").delete().eq("id", id);
	if (error) throw error;
}
async function fetchProductBatches() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) return [];
	const { data, error } = await supabase.from("product_batches").select("*, products(name, sku, unit)").eq("company_id", companyId).order("expiration_date", {
		ascending: true,
		nullsFirst: false
	});
	if (error) throw error;
	return data || [];
}
async function createProductBatch(params) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { error } = await supabase.from("product_batches").insert({
		company_id: companyId,
		product_id: params.product_id,
		batch_number: params.batch_number.trim().toUpperCase(),
		expiration_date: params.expiration_date || null,
		quantity: params.quantity
	});
	if (error) throw error;
}
async function fetchPriceHistory(limit = 80) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) return [];
	const { data, error } = await supabase.from("product_price_history").select("*, products(name, sku)").eq("company_id", companyId).order("created_at", { ascending: false }).limit(limit);
	if (error) throw error;
	return data || [];
}
//#endregion
export { createProductBatch as a, fetchBrands as c, fetchProductBatches as d, removeProductBarcode as f, createCategory as i, fetchCategories as l, addProductVariant as n, fetchAllProductBarcodes as o, removeProductVariant as p, createBrand as r, fetchAllProductVariants as s, addProductBarcode as t, fetchPriceHistory as u };
