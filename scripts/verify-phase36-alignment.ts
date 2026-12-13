import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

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

const errors: string[] = [];

// 1. Verificar balanceamento de blocos $$ e integridade das migrations SQL
const migrationFiles = walkFiles(path.join(ROOT, "supabase/migrations"), [".sql"]).sort();
let allMigrationsSql = "";

for (const file of migrationFiles) {
  const rel = path.relative(ROOT, file).replace(/\\/g, "/");
  const content = fs.readFileSync(file, "utf-8");
  allMigrationsSql += "\n" + content;

  const dollarMatches = content.match(/\$\$/g) || [];
  if (dollarMatches.length % 2 !== 0) {
    errors.push(
      `Arquivo SQL com bloco $$ incompleto ou cortado: ${rel} (${dollarMatches.length} ocorrências)`,
    );
  }
}

// 2. Verificar se as funções críticas da 36.3 estão versionadas nas migrations
const requiredFunctions = [
  "auth_company_id",
  "current_company_id",
  "is_superadmin",
  "get_my_permissions",
  "prevent_permanent_record_delete",
  "protect_company_plan_fields",
  "protect_user_profile_critical_fields",
  "superadmin_set_company_segment",
  "adjust_stock",
  "checkout_sale_v2",
  "apply_stock_movement_tx",
  "run_commercial_integrity_audit",
];

for (const fn of requiredFunctions) {
  const regex = new RegExp(
    `create\\s+(?:or\\s+replace\\s+)?function\\s+(?:public\\.)?${fn}\\s*\\(`,
    "i",
  );
  if (!regex.test(allMigrationsSql)) {
    errors.push(`Função crítica ausente em supabase/migrations/: public.${fn}`);
  }
}

// 3. Verificar ausência de termos proibidos/legados em src/, supabase/migrations/ e supabase/functions/
const codeFiles = [
  ...walkFiles(path.join(ROOT, "src"), [".ts", ".tsx"]),
  ...walkFiles(path.join(ROOT, "supabase/migrations"), [".sql"]),
  ...walkFiles(path.join(ROOT, "supabase/functions"), [".ts"]),
];

const forbiddenPatterns: Array<{ label: string; regex: RegExp; allowedFiles?: string[] }> = [
  {
    label: "Tabela inexistente 'company_users'",
    regex: /\bcompany_users\b/,
  },
  {
    label: "Coluna inexistente 'stock_qty'",
    regex: /\bstock_qty\b/,
  },
  {
    label: "Coluna legada 'cost_price' em products/onboarding/migrations",
    regex: /\bcost_price\b/,
    // Permitido apenas se sale_items usar cost_price histórico em financial-erp.service.ts
    allowedFiles: ["src/services/financial-erp.service.ts"],
  },
];

for (const file of codeFiles) {
  const rel = path.relative(ROOT, file).replace(/\\/g, "/");
  const lines = fs.readFileSync(file, "utf-8").split(/\r?\n/);

  lines.forEach((line, idx) => {
    for (const rule of forbiddenPatterns) {
      if (rule.allowedFiles?.includes(rel)) continue;
      if (rule.regex.test(line)) {
        errors.push(`${rule.label} encontrada em ${rel}:${idx + 1} → ${line.trim().slice(0, 100)}`);
      }
    }
  });
}

// 4. Verificar se nexapdv-fiscal/index.ts usa user_profiles corretamente (id e status)
const fiscalFnPath = path.join(ROOT, "supabase/functions/nexapdv-fiscal/index.ts");
if (fs.existsSync(fiscalFnPath)) {
  const fiscalCode = fs.readFileSync(fiscalFnPath, "utf-8");
  if (fiscalCode.includes('.from("user_profiles")') && fiscalCode.includes('.eq("user_id"')) {
    errors.push(
      "supabase/functions/nexapdv-fiscal/index.ts ainda filtra 'user_id' em 'user_profiles' (o correto é 'id').",
    );
  }
}

console.log("=== RELATÓRIO DE ALINHAMENTO — ETAPAS 36.1 A 36.3 ===");
console.log(`Migrations SQL verificadas: ${migrationFiles.length}`);
console.log(`Arquivos de código/Edge Functions verificados: ${codeFiles.length}`);

if (errors.length > 0) {
  console.error(`\n❌ Foram encontradas ${errors.length} pendência(s):`);
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  "\n✅ 100% ALINHADO! Nenhuma divergência de nomenclatura, SQL cortado ou função ausente.",
);
