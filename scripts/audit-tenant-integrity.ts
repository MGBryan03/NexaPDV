import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const MIGRATIONS_DIR = path.join(ROOT, "supabase/migrations");

const targetTables = [
  "products",
  "product_categories",
  "product_variants",
  "product_variations",
  "sales",
  "sale_items",
  "purchases",
  "purchase_items",
  "suppliers",
  "customers",
  "stock_movements",
  "inventory_movements",
  "payments",
  "sale_payments",
  "online_orders",
  "external_orders",
  "integrations",
  "integration_keys",
  "stock_reservations",
  "reservations",
  "user_profiles",
  "company_roles",
  "cash_registers",
  "saas_subscriptions",
  "saas_plans",
  "licenses",
];

const files = fs
  .readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort();

const combinedSql = files
  .map((f) => fs.readFileSync(path.join(MIGRATIONS_DIR, f), "utf-8"))
  .join("\n");

console.log("=== AUDITORIA DE TABELAS E FKs (ETAPA 36.6) ===\n");

for (const tbl of targetTables) {
  const createRegex = new RegExp(
    `create\\s+table\\s+(?:if\\s+not\\s+exists\\s+)?(?:public\\.)?${tbl}\\s*\\(([\\s\\S]*?)\\);`,
    "gi"
  );
  const matches = [...combinedSql.matchAll(createRegex)];
  if (matches.length > 0) {
    console.log(`✅ TABELA: public.${tbl}`);
    const body = matches[matches.length - 1][1];
    const lines = body
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("--"));
    for (const line of lines) {
      if (
        /references|company_id|status|active|deleted_at|on delete/i.test(line)
      ) {
        console.log(`   └─ ${line}`);
      }
    }
    console.log("");
  }
}

// Também verifica ALTER TABLE ADD CONSTRAINT / REFERENCES nas migrations
const alterRefs = [
  ...combinedSql.matchAll(
    /alter\s+table\s+(?:if\s+exists\s+)?(?:public\.)?([a-z0-9_]+)[\s\S]*?references\s+(?:public\.)?([a-z0-9_]+)[\s\S]*?;/gi
  ),
];
if (alterRefs.length > 0) {
  console.log("=== ALTER TABLE COM REFERENCES ===");
  for (const m of alterRefs) {
    console.log(`- ${m[1]} -> ${m[2]}: ${m[0].replace(/\s+/g, " ")}`);
  }
}
