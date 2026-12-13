import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";

export interface ProductCategory {
  id: string;
  company_id: string;
  name: string;
  parent_id: string | null;
  active: boolean;
}

export interface ProductBrand {
  id: string;
  company_id: string;
  name: string;
  active: boolean;
}

export interface ProductBarcode {
  id: string;
  product_id: string;
  barcode: string;
  label: string | null;
}

export interface ProductVariant {
  id: string;
  product_id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  price: number | null;
  stock: number;
  active: boolean;
}

export interface ProductBatch {
  id: string;
  product_id: string;
  batch_number: string;
  expiration_date: string | null;
  quantity: number;
  products?: { name: string; sku: string | null; unit: string };
}

export interface PriceHistoryEntry {
  id: string;
  product_id: string;
  old_price: number | null;
  new_price: number | null;
  old_cost: number | null;
  new_cost: number | null;
  created_at: string;
  products?: { name: string; sku: string | null };
}

export async function fetchCategories(): Promise<ProductCategory[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) return [];
  const { data, error } = await supabase
    .from("product_categories")
    .select("*")
    .eq("company_id", companyId)
    .eq("active", true)
    .order("name");
  if (error) throw error;
  return (data || []) as ProductCategory[];
}

export async function createCategory(name: string, parentId?: string | null): Promise<void> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");
  const { error } = await supabase.from("product_categories").insert({
    company_id: companyId,
    name: name.trim(),
    parent_id: parentId || null,
  });
  if (error) throw error;
}

export async function fetchBrands(): Promise<ProductBrand[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) return [];
  const { data, error } = await supabase
    .from("product_brands")
    .select("*")
    .eq("company_id", companyId)
    .eq("active", true)
    .order("name");
  if (error) throw error;
  return (data || []) as ProductBrand[];
}

export async function createBrand(name: string): Promise<void> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");
  const { error } = await supabase.from("product_brands").insert({
    company_id: companyId,
    name: name.trim(),
  });
  if (error) throw error;
}

export async function fetchAllProductBarcodes(): Promise<ProductBarcode[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) return [];
  const { data, error } = await supabase
    .from("product_barcodes")
    .select("*")
    .eq("company_id", companyId);
  if (error) throw error;
  return (data || []) as ProductBarcode[];
}

export async function addProductBarcode(
  productId: string,
  barcode: string,
  label?: string,
): Promise<void> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");
  const { error } = await supabase.from("product_barcodes").insert({
    company_id: companyId,
    product_id: productId,
    barcode: barcode.trim(),
    label: label?.trim() || null,
  });
  if (error) throw error;
}

export async function removeProductBarcode(id: string): Promise<void> {
  const { error } = await supabase.from("product_barcodes").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchAllProductVariants(): Promise<ProductVariant[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) return [];
  const { data, error } = await supabase
    .from("product_variants")
    .select("*")
    .eq("company_id", companyId)
    .eq("active", true)
    .order("name");
  if (error) throw error;
  return (data || []) as ProductVariant[];
}

export async function addProductVariant(params: {
  product_id: string;
  name: string;
  sku?: string;
  barcode?: string;
  price?: number | null;
  stock: number;
}): Promise<void> {
  // Saldo de abertura da variação é alocado do físico do pai no servidor
  // (38.5), com permissão validada no banco — sem escrita direta de estoque.
  const { error } = await supabase.rpc("create_product_variant_tx", {
    _product_id: params.product_id,
    _name: params.name.trim(),
    _sku: params.sku?.trim() || undefined,
    _barcode: params.barcode?.trim() || undefined,
    _price: params.price ?? undefined,
    _opening_stock: Number(params.stock || 0),
  });
  if (error) throw error;
}

export async function removeProductVariant(id: string): Promise<void> {
  const { error } = await supabase.from("product_variants").delete().eq("id", id);
  if (error) throw error;
}

export async function fetchProductBatches(): Promise<ProductBatch[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) return [];
  const { data, error } = await supabase
    .from("product_batches")
    .select("*, products(name, sku, unit)")
    .eq("company_id", companyId)
    .order("expiration_date", { ascending: true, nullsFirst: false });
  if (error) throw error;
  return (data || []) as unknown as ProductBatch[];
}

export async function createProductBatch(params: {
  product_id: string;
  batch_number: string;
  expiration_date: string | null;
  quantity: number;
}): Promise<void> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa não identificada.");
  const { error } = await supabase.from("product_batches").insert({
    company_id: companyId,
    product_id: params.product_id,
    batch_number: params.batch_number.trim().toUpperCase(),
    expiration_date: params.expiration_date || null,
    quantity: params.quantity,
  });
  if (error) throw error;
}

export async function fetchPriceHistory(limit = 80): Promise<PriceHistoryEntry[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) return [];
  const { data, error } = await supabase
    .from("product_price_history")
    .select("*, products(name, sku)")
    .eq("company_id", companyId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []) as unknown as PriceHistoryEntry[];
}
