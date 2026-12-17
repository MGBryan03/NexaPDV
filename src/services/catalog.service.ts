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

export function buildCatalogCsv(
  products: Product20[],
  opts: { includeIdealStock?: boolean; includeCost?: boolean } = {},
): string {
  // Estoque ideal/reposição é estoque avançado (Pro+): fora do plano
  // a coluna nem sai na exportação. Custo só sai para quem pode ver
  // custos (can_view_costs) — estoquista exporta sem a coluna.
  // Preço online/sync de e-commerce (Enterprise) nunca foram exportados.
  const includeIdealStock = opts.includeIdealStock === true;
  const includeCost = opts.includeCost === true;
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
    ...(includeCost ? ["Custo"] : []),
    "Preco_Venda",
    "Estoque_Atual",
    "Estoque_Minimo",
    ...(includeIdealStock ? ["Estoque_Ideal"] : []),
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
    ...(includeCost ? [String(p.cost ?? 0).replace(".", ",")] : []),
    String(p.price ?? 0).replace(".", ","),
    String(p.stock ?? 0).replace(".", ","),
    String(p.min_stock ?? 0).replace(".", ","),
    ...(includeIdealStock ? [String(p.ideal_stock ?? 0).replace(".", ",")] : []),
    p.active ? "SIM" : "NAO",
  ]);

  return "\uFEFF" + [headers.join(";"), ...rows.map((r) => r.join(";"))].join("\n");
}

export function exportCatalogToCsv(
  products: Product20[],
  opts: { includeIdealStock?: boolean; includeCost?: boolean } = {},
) {
  const blob = new Blob([buildCatalogCsv(products, opts)], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `catalogo-nexapdv-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function importCatalogFromCsvText(
  text: string,
  opts: { advancedStock?: boolean } = {},
): Promise<number> {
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

  const header = lines[0].split(sep).map((h) => cleanStr(h).toLowerCase());
  const idealIdx = header.indexOf("estoque_ideal");
  const activeIdx = header.indexOf("ativo");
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
      opening_stock: parseNum(cols[11]),
      opening_reason: "Saldo inicial (importação CSV)",
      min_stock: parseNum(cols[12]),
      // Sem estoque avançado (Pro+), estoque ideal da planilha é
      // ignorado (não entra pela importação o que a tela não mostra).
      ideal_stock: opts.advancedStock && idealIdx >= 0 ? parseNum(cols[idealIdx]) : 0,
      active: cleanStr(cols[activeIdx >= 0 ? activeIdx : 14]).toUpperCase() !== "NAO",
    };
  });

  // 38.2: produto nasce zerado e o saldo da planilha entra como
  // movimentação de abertura no ledger, na mesma transação.
  const { data, error } = await supabase.rpc("create_products_with_opening_stock_tx", {
    p_products: records,
  });
  if (error) throw error;
  const created = (data as { created?: number } | null)?.created;
  return typeof created === "number" ? created : records.length;
}

export function computeReplenishmentSuggestions(products: Product20[]) {
  // Reposição olha o disponível (38.3), não o físico com reserva/avaria.
  const availableOf = (p: Product20) =>
    availableStock({
      physical: Number(p.stock || 0),
      reserved: Number(p.reserved_stock || 0),
      damaged: Number(p.damaged_stock || 0),
    });
  return products
    .filter((p) => p.active && availableOf(p) <= Number(p.min_stock))
    .map((p) => {
      const target =
        Number(p.ideal_stock) > Number(p.min_stock)
          ? Number(p.ideal_stock)
          : Math.max(1, Number(p.min_stock) * 2);
      const suggestedQty = Math.max(1, Number((target - availableOf(p)).toFixed(3)));
      const estimatedCost = Number((suggestedQty * Number(p.cost || 0)).toFixed(2));
      return {
        ...p,
        targetStock: target,
        suggestedQty,
        estimatedCost,
      };
    })
    .sort((a, b) => availableOf(a) - availableOf(b));
}
