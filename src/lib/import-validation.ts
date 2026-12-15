/**
 * Fase 40.11 — Validação de importação de produtos (planilha/CSV).
 *
 * Regras: código de barras preserva zeros iniciais (sempre string);
 * SKU/código sem duplicidade; nome padronizado; preço com separador
 * decimal pt-BR ou en e precisão de centavos; custo ausente é
 * identificado (não inventado); quantidade/unidade validadas; fornecedor
 * opcional; estoque inicial auditável (motivo de abertura). A importação
 * nunca sobrescreve silenciosamente: conflitos com o cadastro existente
 * viram erro de prévia para conferência humana antes de confirmar.
 */

export interface ImportProductRow {
  line: number;
  name: string;
  sku: string;
  barcode: string;
  category: string;
  price: number;
  cost: number | null;
  stock: number;
  unit: string;
  supplier: string;
}

export interface ImportIssue {
  line: number;
  field: string;
  severity: "erro" | "aviso";
  message: string;
}

export interface ImportPreview {
  rows: ImportProductRow[];
  issues: ImportIssue[];
  hasErrors: boolean;
}

/** "1.234,56" -> 1234.56; "1234.56" -> 1234.56; inválido -> NaN. */
export function parseImportMoney(raw: string): number {
  const s = String(raw ?? "")
    .trim()
    .replace(/^R\$\s*/i, "");
  if (!s) return NaN;
  const normalized = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) return NaN;
  return Number(normalized);
}

export function normalizeProductName(raw: string): string {
  return String(raw ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

const HEADER_ALIASES: Record<string, string[]> = {
  name: ["nome", "produto", "descricao", "descrição"],
  sku: ["sku", "codigo", "código", "referencia", "referência"],
  barcode: ["codigo_barras", "código_barras", "ean", "gtin", "barras"],
  category: ["categoria", "grupo"],
  price: ["preco_venda", "preço_venda", "preco", "preço", "valor"],
  cost: ["preco_custo", "preço_custo", "custo"],
  stock: ["estoque", "quantidade", "qtd", "saldo"],
  unit: ["unidade", "un"],
  supplier: ["fornecedor"],
};

function splitCsvLine(line: string, separator: string): string[] {
  const out: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i++;
      } else quoted = !quoted;
    } else if (ch === separator && !quoted) {
      out.push(current.trim());
      current = "";
    } else current += ch;
  }
  out.push(current.trim());
  return out;
}

export function parseProductCsv(
  text: string,
  existing: { skus?: string[]; barcodes?: string[] } = {},
): ImportPreview {
  const lines = String(text ?? "")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  const issues: ImportIssue[] = [];
  const rows: ImportProductRow[] = [];
  if (lines.length < 2) {
    return {
      rows,
      issues: [
        { line: 1, field: "arquivo", severity: "erro", message: "CSV sem linhas de produto." },
      ],
      hasErrors: true,
    };
  }

  const separator = lines[0].includes(";") ? ";" : ",";
  const headers = splitCsvLine(lines[0], separator).map((h) => h.toLowerCase());
  const column = (field: string) => headers.findIndex((h) => HEADER_ALIASES[field].includes(h));
  const idx = {
    name: column("name"),
    sku: column("sku"),
    barcode: column("barcode"),
    category: column("category"),
    price: column("price"),
    cost: column("cost"),
    stock: column("stock"),
    unit: column("unit"),
    supplier: column("supplier"),
  };
  if (idx.name < 0 || idx.price < 0) {
    issues.push({
      line: 1,
      field: "cabecalho",
      severity: "erro",
      message: "Cabeçalho precisa de nome e preço de venda.",
    });
    return { rows, issues, hasErrors: true };
  }

  const seenSku = new Map<string, number>();
  const seenBarcode = new Map<string, number>();
  const existingSkus = new Set((existing.skus ?? []).map((s) => s.trim().toLowerCase()));
  const existingBarcodes = new Set((existing.barcodes ?? []).map((s) => s.trim()));

  for (let i = 1; i < lines.length; i++) {
    const line = i + 1;
    const cols = splitCsvLine(lines[i], separator);
    const get = (pos: number) => (pos >= 0 ? (cols[pos] ?? "").trim() : "");

    const name = normalizeProductName(get(idx.name));
    const sku = get(idx.sku);
    // Código de barras como string: zeros iniciais preservados.
    const barcode = get(idx.barcode).replace(/\s/g, "");
    const price = parseImportMoney(get(idx.price));
    const costRaw = get(idx.cost);
    const cost = costRaw ? parseImportMoney(costRaw) : null;
    const stockRaw = get(idx.stock);
    const stock = stockRaw ? Number(stockRaw.replace(",", ".")) : 0;

    if (!name) issues.push({ line, field: "nome", severity: "erro", message: "Nome vazio." });
    if (!Number.isFinite(price) || price < 0)
      issues.push({
        line,
        field: "preco",
        severity: "erro",
        message: `Preço inválido: "${get(idx.price)}".`,
      });
    if (costRaw && (!Number.isFinite(cost) || (cost as number) < 0))
      issues.push({
        line,
        field: "custo",
        severity: "erro",
        message: `Custo inválido: "${costRaw}".`,
      });
    if (!costRaw)
      issues.push({
        line,
        field: "custo",
        severity: "aviso",
        message: "Custo ausente (será importado sem custo).",
      });
    if (!Number.isFinite(stock) || stock < 0)
      issues.push({
        line,
        field: "estoque",
        severity: "erro",
        message: `Estoque inválido: "${stockRaw}".`,
      });
    if (barcode && !/^\d{8,14}$/.test(barcode))
      issues.push({
        line,
        field: "codigo_barras",
        severity: "aviso",
        message: `Código de barras fora do padrão EAN: "${barcode}".`,
      });

    if (sku) {
      const key = sku.toLowerCase();
      if (seenSku.has(key))
        issues.push({
          line,
          field: "sku",
          severity: "erro",
          message: `SKU duplicado na planilha (linha ${seenSku.get(key)}).`,
        });
      else seenSku.set(key, line);
      if (existingSkus.has(key))
        issues.push({
          line,
          field: "sku",
          severity: "erro",
          message: "SKU já existe no cadastro; importação não sobrescreve.",
        });
    }
    if (barcode) {
      if (seenBarcode.has(barcode))
        issues.push({
          line,
          field: "codigo_barras",
          severity: "erro",
          message: `Código de barras duplicado na planilha (linha ${seenBarcode.get(barcode)}).`,
        });
      else seenBarcode.set(barcode, line);
      if (existingBarcodes.has(barcode))
        issues.push({
          line,
          field: "codigo_barras",
          severity: "erro",
          message: "Código de barras já existe no cadastro; importação não sobrescreve.",
        });
    }

    rows.push({
      line,
      name,
      sku,
      barcode,
      category: get(idx.category),
      price: Number.isFinite(price) ? price : 0,
      cost: cost !== null && Number.isFinite(cost) ? cost : null,
      stock: Number.isFinite(stock) ? stock : 0,
      unit: get(idx.unit) || "un",
      supplier: get(idx.supplier),
    });
  }

  return { rows, issues, hasErrors: issues.some((i) => i.severity === "erro") };
}
