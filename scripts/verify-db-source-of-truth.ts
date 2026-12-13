import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SUPABASE_MIGRATIONS_DIR = path.join(ROOT, "supabase/migrations");
const DRIZZLE_MIGRATIONS_DIR = path.join(ROOT, "drizzle/migrations");
const SUPABASE_TYPES = path.join(ROOT, "src/integrations/supabase/types.ts");
const DATABASE_TYPES = path.join(ROOT, "src/types/database.ts");

const errors: string[] = [];

// 1. Verifica fonte oficial Supabase
if (!fs.existsSync(SUPABASE_MIGRATIONS_DIR)) {
  errors.push("Diretório oficial 'supabase/migrations/' não encontrado.");
} else {
  const sqlFiles = fs
    .readdirSync(SUPABASE_MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  if (sqlFiles.length === 0) {
    errors.push("Nenhuma migration oficial encontrada em 'supabase/migrations/'.");
  } else {
    console.log(`✅ Fonte oficial ativa: supabase/migrations/ (${sqlFiles.length} migrations)`);
  }
}

// 2. Verifica preservação do legado Drizzle sem novos arquivos paralelos
if (fs.existsSync(DRIZZLE_MIGRATIONS_DIR)) {
  const drizzleSqlFiles = fs
    .readdirSync(DRIZZLE_MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  if (!drizzleSqlFiles.includes("0000_migration.sql")) {
    errors.push("Histórico legado 'drizzle/migrations/0000_migration.sql' foi removido.");
  }

  const unauthorizedDrizzleMigrations = drizzleSqlFiles.filter((f) => f !== "0000_migration.sql");
  if (unauthorizedDrizzleMigrations.length > 0) {
    errors.push(
      `Conflito de fonte de verdade: novas migrations detectadas em 'drizzle/migrations/': ${unauthorizedDrizzleMigrations.join(", ")}. Mova para 'supabase/migrations/'.`,
    );
  } else {
    console.log("✅ Histórico legado Drizzle preservado sem conflitos DDL.");
  }
}

// 3. Verifica contratos de tipagem
for (const typeFile of [SUPABASE_TYPES, DATABASE_TYPES]) {
  if (!fs.existsSync(typeFile)) {
    errors.push(`Arquivo de contrato TypeScript ausente: ${path.relative(ROOT, typeFile)}`);
  }
}

if (errors.length > 0) {
  console.error("\n❌ Falha na verificação da Fonte Única de Verdade (Etapa 36.2):");
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log("✅ Etapa 36.2 validada: supabase/migrations/ é a única fonte oficial de verdade.");
