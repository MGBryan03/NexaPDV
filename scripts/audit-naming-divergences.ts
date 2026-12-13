import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const INVENTORY_PATH = path.join(ROOT, "docs/inventory/supabase-dev-inventory.json");
const REPORT_PATH = path.join(ROOT, "docs/PHASE36-3-NAMING-AUDIT.md");

interface InventoryColumn {
  schema?: string;
  table?: string;
  column?: string;
  data_type?: string;
  is_nullable?: boolean | string;
  column_default?: string | null;
}

interface NamingInventory {
  columns?: InventoryColumn[];
  tables?: unknown[];
  functions_and_rpcs?: unknown[];
}

const inventory: NamingInventory = fs.existsSync(INVENTORY_PATH)
  ? JSON.parse(fs.readFileSync(INVENTORY_PATH, "utf-8"))
  : { columns: [], tables: [], functions_and_rpcs: [] };

// 1. Verifica colunas reais no Supabase Dev para as tabelas críticas
const targetTables = [
  "products",
  "product_variants",
  "companies",
  "user_profiles",
  "company_users",
];
const remoteColumnsSummary: Record<string, string[]> = {};

for (const tbl of targetTables) {
  const cols = (inventory.columns || [])
    .filter((c) => c.schema === "public" && c.table === tbl)
    .map(
      (c) =>
        `${c.column} (${c.data_type}, nullable=${c.is_nullable}, default=${c.column_default ?? "null"})`,
    );
  remoteColumnsSummary[tbl] = cols;
}

// 2. Varredura em todo o repositório (src, supabase/migrations, supabase/functions, drizzle)
function walkFiles(dir: string, exts: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".git", "dist", "inventory"].includes(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(fullPath);
    }
  }
  return results;
}

const filesToScan = [
  ...walkFiles(path.join(ROOT, "src"), [".ts", ".tsx"]),
  ...walkFiles(path.join(ROOT, "supabase"), [".sql", ".ts"]),
];

const termsToSearch = [
  // Divergência 1: Custo
  "cost_price",
  ".cost",
  "cost:",
  '"cost"',
  "'cost'",
  // Divergência 2: Estoque
  "stock_qty",
  ".stock",
  "stock:",
  '"stock"',
  "'stock'",
  // Divergência 3: Segmento
  "business_segment",
  "segment",
  // Divergência 4: Associação de funcionários
  "company_users",
  "user_profiles",
];

type Hit = { file: string; line: number; text: string };
const hitsByTerm: Record<string, Hit[]> = {};
for (const term of termsToSearch) hitsByTerm[term] = [];

for (const file of filesToScan) {
  const rel = path.relative(ROOT, file).replace(/\\/g, "/");
  const lines = fs.readFileSync(file, "utf-8").split(/\r?\n/);
  lines.forEach((lineText, idx) => {
    for (const term of termsToSearch) {
      if (lineText.includes(term)) {
        hitsByTerm[term].push({
          file: rel,
          line: idx + 1,
          text: lineText.trim().slice(0, 140),
        });
      }
    }
  });
}

let md = `# Auditoria de Nomenclatura — Etapa 36.3\n\n`;
md += `## 1. Colunas Reais Instaladas no Supabase Dev\n\n`;

for (const tbl of targetTables) {
  md += `### Tabela \`public.${tbl}\`\n`;
  if (remoteColumnsSummary[tbl].length === 0) {
    md += `_Tabela NÃO existe no Supabase Dev._\n\n`;
  } else {
    md += remoteColumnsSummary[tbl].map((c) => `- \`${c}\``).join("\n") + "\n\n";
  }
}

md += `## 2. Ocorrências no Código, Migrations e Edge Functions\n\n`;
for (const term of termsToSearch) {
  const hits = hitsByTerm[term];
  md += `### Termo \`${term}\` (${hits.length} ocorrências)\n`;
  if (hits.length === 0) {
    md += `_Nenhuma ocorrência._\n\n`;
  } else {
    const groupedFiles = [...new Set(hits.map((h) => h.file))];
    md += `- **Arquivos (${groupedFiles.length}):** ${groupedFiles.map((f) => `\`${f}\``).join(", ")}\n`;
    md += hits
      .slice(0, 25)
      .map((h) => `  - \`${h.file}:${h.line}\` → \`${h.text}\``)
      .join("\n");
    if (hits.length > 25) md += `\n  - _... e mais ${hits.length - 25} ocorrências._`;
    md += `\n\n`;
  }
}

fs.writeFileSync(REPORT_PATH, md, "utf-8");
console.log("✅ Varredura da Etapa 36.3 concluída!");
console.log(`📄 Relatório gerado em: ${path.relative(ROOT, REPORT_PATH)}`);
for (const tbl of targetTables) {
  console.log(`- public.${tbl}: ${remoteColumnsSummary[tbl].length} colunas no remoto`);
}
