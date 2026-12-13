import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";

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
  cost: number;
  stock: number;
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
  if (!companyId) throw new Error("Empresa não identificada.");

  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) throw new Error("A planilha está vazia ou sem linhas de dados.");

  const sep = lines[0].includes(";") ? ";" : ",";
  const parseNum = (v?: string) =>
    Math.max(0, Number((v || "0").replace(/"/g, "").replace(",", ".")) || 0);
  const cleanStr = (v?: string) => (v || "").replace(/^"|"$/g, "").trim();

  const records = lines.slice(1).map((line) => {
    const cols = line.split(sep);
    const unit = cleanStr(cols[6]).toUpperCase() || "UN";
    const weightedFlag = cleanStr(cols[7]).toUpperCase();
    return {
      company_id: companyId,
      sku: cleanStr(cols[0]) || null,
      barcode: cleanStr(cols[1]) || null,
      name: cleanStr(cols[2]) || "Produto Importado",
      category: cleanStr(cols[3]) || "Geral",
      subcategory: cleanStr(cols[4]) || null,
      brand_name: cleanStr(cols[5]) || null,
      unit,
      is_weighted:
        weightedFlag === "SIM" || weightedFlag === "TRUE" || unit === "KG" || unit === "G",
      location: cleanStr(cols[8]) || null,
      cost: parseNum(cols[9]),
      price: parseNum(cols[10]),
      stock: parseNum(cols[11]),
      min_stock: parseNum(cols[12]),
      ideal_stock: parseNum(cols[13]),
      active: cleanStr(cols[14]).toUpperCase() !== "NAO",
    };
  });

  const { error } = await supabase.from("products").insert(records);
  if (error) throw error;
  return records.length;
}

export function computeReplenishmentSuggestions(products: Product20[]) {
  return products
    .filter((p) => p.active && Number(p.stock) <= Number(p.min_stock))
    .map((p) => {
      const target =
        Number(p.ideal_stock) > Number(p.min_stock)
          ? Number(p.ideal_stock)
          : Math.max(1, Number(p.min_stock) * 2);
      const suggestedQty = Math.max(1, Number((target - Number(p.stock)).toFixed(3)));
      const estimatedCost = Number((suggestedQty * Number(p.cost || 0)).toFixed(2));
      return {
        ...p,
        targetStock: target,
        suggestedQty,
        estimatedCost,
      };
    })
    .sort((a, b) => Number(a.stock) - Number(b.stock));
}
