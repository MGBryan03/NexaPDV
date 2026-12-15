import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { availableStock } from "@/lib/stock-rules";

export interface Product20 {
  id: string;
  company_id: string;
  name: string;
  sku: string | null;
  barcode: string | null;
  category: string;
  subcategory: string | null;
  brand_name: string | null;
  unit: string;
  is_weighted: boolean;
  location: string | null;
  price: number;
  /** Preço online do canal (38.9); null = usa o preço presencial. */
  online_price?: number | null;
  /** Se o produto é sincronizado com o e-commerce White Label (38.9). */
  sync_online?: boolean;
  cost: number;
  stock: number;
  reserved_stock?: number;
  damaged_stock?: number;
  min_stock: number;
  ideal_stock: number;
  active: boolean;
  is_favorite?: boolean;
}

export const PRODUCT_UNITS = ["UN", "KG", "G", "L", "ML", "CX", "PCT", "M", "PAR"];

export function exportCatalogToCsv(products: Product20[]) {
  const headers = [
    "SKU",
    "Codigo_Barras",
    "Nome",
    "Categoria",
    "Subcategoria",
    "Marca",
    "Unidade",
    "Por_Peso",
    "Localizacao",
    "Custo",
    "Preco_Venda",
    "Estoque_Atual",
    "Estoque_Minimo",
    "Estoque_Ideal",
    "Ativo",
  ];

  const rows = products.map((p) => [
    p.sku || "",
    p.barcode || "",
    `"${(p.name || "").replace(/"/g, '""')}"`,
    `"${(p.category || "").replace(/"/g, '""')}"`,
    `"${(p.subcategory || "").replace(/"/g, '""')}"`,
    `"${(p.brand_name || "").replace(/"/g, '""')}"`,
    p.unit || "UN",
    p.is_weighted ? "SIM" : "NAO",
    `"${(p.location || "").replace(/"/g, '""')}"`,
    String(p.cost ?? 0).replace(".", ","),
    String(p.price ?? 0).replace(".", ","),
    String(p.stock ?? 0).replace(".", ","),
    String(p.min_stock ?? 0).replace(".", ","),
    String(p.ideal_stock ?? 0).replace(".", ","),
    p.active ? "SIM" : "NAO",
  ]);

  const csvContent = "\uFEFF" + [headers.join(";"), ...rows.map((r) => r.join(";"))].join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `catalogo-nexapdv-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function importCatalogFromCsvText(text: string): Promise<number> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) throw new Error("Empresa n?o identificada.");
  const { parseProductCsv } = await import("@/lib/import-validation");
  const { data: ex } = await supabase.from("products").select("sku, barcode").eq("company_id", companyId);
  const prev = parseProductCsv(text, { skus: (ex ?? []).map((p) => p.sku).filter((v): v is string => Boolean(v)), barcodes: (ex ?? []).map((p) => p.barcode).filter((v): v is string => Boolean(v)) });
  if (prev.hasErrors) { const err = prev.issues.find((i) => i.severity === "erro"); throw new Error(err ? `Linha ${err.line} (${err.field}): ${err.message}` : "Planilha com erros."); }
  const records = prev.rows.map((r) => { const unit = (r.unit || "UN").toUpperCase(); return { company_id: companyId, sku: r.sku || null, barcode: r.barcode || null, name: r.name, category: r.category || "Geral", subcategory: null, brand_name: r.supplier || null, unit, is_weighted: unit === "KG" || unit === "G", location: null, cost: r.cost ?? 0, price: r.price, opening_stock: r.stock, opening_reason: "Saldo inicial (importa??o CSV)", min_stock: 0, ideal_stock: 0, active: true }; });
  const { data, error } = await supabase.rpc("create_products_with_opening_stock_tx", { _company_id: companyId, _records: records });
  if (error) throw new Error(error.message);
  return Number(data || records.length);
}
