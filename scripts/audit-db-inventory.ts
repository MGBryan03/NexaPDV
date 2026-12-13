import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const INVENTORY_PATH = path.join(ROOT, "docs/inventory/supabase-dev-inventory.json");
const REPORT_PATH = path.join(ROOT, "docs/PHASE36-1-DB-INVENTORY-DIFF.md");

if (!fs.existsSync(INVENTORY_PATH)) {
  console.error(`❌ Arquivo não encontrado: ${INVENTORY_PATH}`);
  console.error("Salve primeiro o JSON extraído do Supabase Dev neste caminho.");
  process.exit(1);
}

interface InventoryTable {
  schema?: string;
  table?: string;
  rls_enabled?: boolean;
}

interface InventoryNamed {
  name?: string;
}

interface InventoryBucket {
  name?: string;
  public?: boolean;
}

interface InventoryExtension {
  name?: string;
  version?: string;
}

interface SupabaseInventory {
  exported_at?: string;
  tables?: InventoryTable[];
  columns?: { schema?: string }[];
  constraints?: unknown[];
  indexes?: unknown[];
  triggers?: unknown[];
  functions_and_rpcs?: InventoryNamed[];
  views?: InventoryNamed[];
  enums?: InventoryNamed[];
  rls_policies?: unknown[];
  storage_buckets?: InventoryBucket[];
  extensions?: InventoryExtension[];
}

const rawInventory: SupabaseInventory = JSON.parse(fs.readFileSync(INVENTORY_PATH, "utf-8"));

function walkFiles(dir: string, exts: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git" || entry.name === "dist") continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(fullPath);
    }
  }
  return results;
}

function readAllText(files: string[]): string {
  return files.map((f) => fs.readFileSync(f, "utf-8")).join("\n");
}

function extractMatches(text: string, regex: RegExp): Set<string> {
  const set = new Set<string>();
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match[1]) set.add(match[1].replace(/["`']/g, "").trim().toLowerCase());
  }
  return set;
}

// 1. Dados do Supabase Remoto (Dev)
const remotePublicTables = new Set<string>(
  (rawInventory.tables || [])
    .filter((t) => t.schema === "public")
    .map((t) => String(t.table).toLowerCase()),
);

const remoteTablesWithoutRls = (rawInventory.tables || []).filter(
  (t) => t.schema === "public" && !t.rls_enabled,
);

const remoteFunctions = new Set<string>(
  (rawInventory.functions_and_rpcs || []).map((f) => String(f.name).toLowerCase()),
);

const remoteViews = new Set<string>(
  (rawInventory.views || []).map((v) => String(v.name).toLowerCase()),
);

const remoteEnums = new Set<string>(
  (rawInventory.enums || []).map((e) => String(e.name).toLowerCase()),
);

// 2. Supabase Migrations
const supabaseMigrationFiles = walkFiles(path.join(ROOT, "supabase/migrations"), [".sql"]);
const supabaseMigrationsSql = readAllText(supabaseMigrationFiles);

const migrationCreatedTables = extractMatches(
  supabaseMigrationsSql,
  /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?([a-zA-Z0-9_"]+)/gi,
);

const migrationCreatedFunctions = extractMatches(
  supabaseMigrationsSql,
  /create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?([a-zA-Z0-9_"]+)/gi,
);

const migrationCreatedViews = extractMatches(
  supabaseMigrationsSql,
  /create\s+(?:or\s+replace\s+)?view\s+(?:public\.)?([a-zA-Z0-9_"]+)/gi,
);

const migrationCreatedEnums = extractMatches(
  supabaseMigrationsSql,
  /create\s+type\s+(?:public\.)?([a-zA-Z0-9_"]+)\s+as\s+enum/gi,
);

// 3. Drizzle (se existir)
const drizzleFiles = [...walkFiles(path.join(ROOT, "drizzle"), [".ts", ".sql"])];
const drizzleText = readAllText(drizzleFiles);
const drizzleTables = extractMatches(
  drizzleText,
  /(?:pgTable|mysqlTable|sqliteTable|create\s+table\s+(?:if\s+not\s+exists\s+)?)\s*\(?\s*["'`]([a-zA-Z0-9_]+)["'`]/gi,
);

// 4. Tipagens TypeScript (src/integrations/supabase/types.ts e src/types/database.ts)
const typeFiles = [
  path.join(ROOT, "src/integrations/supabase/types.ts"),
  path.join(ROOT, "src/types/database.ts"),
].filter((f) => fs.existsSync(f));
const typesText = readAllText(typeFiles);

const typedTables = extractMatches(typesText, /^\s{6}([a-zA-Z0-9_]+):\s*\{\s*Row:/gm);

const typedFunctions = extractMatches(
  typesText,
  /Functions:\s*\{[\s\S]*?^\s{6}([a-zA-Z0-9_]+):\s*\{/gm,
);

// 5. Uso real no Frontend / Serviços (src/)
const srcFiles = walkFiles(path.join(ROOT, "src"), [".ts", ".tsx"]);
const srcText = readAllText(srcFiles);

const usedTablesInCode = extractMatches(srcText, /\.from\(\s*["'`]([a-zA-Z0-9_]+)["'`]\s*\)/g);

const usedRpcsInCode = extractMatches(srcText, /\.rpc\(\s*["'`]([a-zA-Z0-9_]+)["'`]/g);

// Helpers de diferença
const diff = (a: Set<string>, b: Set<string>) => [...a].filter((item) => !b.has(item)).sort();

const onlyInRemoteNotInMigrations = diff(remotePublicTables, migrationCreatedTables);
const onlyInMigrationsNotInRemote = diff(migrationCreatedTables, remotePublicTables);
const onlyInRemoteNotInTypes = diff(remotePublicTables, typedTables);
const usedInCodeMissingInRemote = diff(
  usedTablesInCode,
  new Set([...remotePublicTables, ...remoteViews]),
);
const usedInCodeMissingInTypes = diff(usedTablesInCode, typedTables);

const funcsOnlyInRemoteNotInMigrations = diff(remoteFunctions, migrationCreatedFunctions);
const funcsOnlyInMigrationsNotInRemote = diff(migrationCreatedFunctions, remoteFunctions);
const rpcsUsedInCodeMissingInRemote = diff(usedRpcsInCode, remoteFunctions);
const rpcsUsedInCodeMissingInTypes = diff(usedRpcsInCode, typedFunctions);

const formatList = (items: string[]) =>
  items.length === 0
    ? "_Nenhuma divergência encontrada._"
    : items.map((i) => `- \`${i}\``).join("\n");

const report = `# Relatório de Auditoria — Etapa 36.1 (Inventário Completo & Divergências)

- **Data da auditoria:** ${new Date().toISOString()}
- **Exportação do Supabase Dev:** ${rawInventory.exported_at || "N/A"}
- **Migrations Supabase encontradas:** ${supabaseMigrationFiles.length} arquivos
- **Arquivos Drizzle encontrados:** ${drizzleFiles.length} arquivos
- **Arquivos de Tipos encontrados:** ${typeFiles.map((f) => path.relative(ROOT, f)).join(", ") || "Nenhum"}

---

## 1. Resumo Quantitativo do Banco Remoto (Supabase Dev)

| Categoria | Quantidade |
| :--- | :---: |
| Tabelas (\`public\`) | ${(rawInventory.tables || []).filter((t) => t.schema === "public").length} |
| Colunas (\`public\`) | ${(rawInventory.columns || []).filter((c) => c.schema === "public").length} |
| Constraints (PK, FK, UNIQUE, CHECK) | ${(rawInventory.constraints || []).length} |
| Índices (\`public\`) | ${(rawInventory.indexes || []).length} |
| Triggers (\`public\`) | ${(rawInventory.triggers || []).length} |
| Funções SQL & RPCs (\`public\`) | ${(rawInventory.functions_and_rpcs || []).length} |
| Views (\`public\`) | ${(rawInventory.views || []).length} |
| Enums (\`public\`) | ${(rawInventory.enums || []).length} |
| Políticas RLS (\`public\` + \`storage\`) | ${(rawInventory.rls_policies || []).length} |
| Buckets de Storage | ${(rawInventory.storage_buckets || []).length} |
| Extensões PostgreSQL | ${(rawInventory.extensions || []).length} |

---

## 2. Alerta Crítico de Segurança: Tabelas Públicas SEM RLS Habilitado
${
  remoteTablesWithoutRls.length === 0
    ? "_Todas as tabelas públicas possuem RLS habilitado._"
    : remoteTablesWithoutRls.map((t) => `- \`public.${t.table}\` (RLS desabilitado)`).join("\n")
}

---

## 3. Divergências de Tabelas

### 3.1. Existem no Supabase Remoto, mas NÃO aparecem em \`supabase/migrations/\`
*(Risco alto: estruturas criadas manualmente no painel que quebram a reprodutibilidade)*
${formatList(onlyInRemoteNotInMigrations)}

### 3.2. Existem em \`supabase/migrations/\`, mas NÃO estão no Supabase Remoto
${formatList(onlyInMigrationsNotInRemote)}

### 3.3. Existem no Supabase Remoto, mas faltam nas tipagens (\`types.ts\` / \`database.ts\`)
${formatList(onlyInRemoteNotInTypes)}

### 3.4. Usadas no Frontend/Serviços (\`.from(...)\`), mas INEXISTENTES no Supabase Remoto
${formatList(usedInCodeMissingInRemote)}

### 3.5. Usadas no Frontend/Serviços (\`.from(...)\`), mas SEM tipagem TypeScript
${formatList(usedInCodeMissingInTypes)}

---

## 4. Divergências de Funções SQL e RPCs

### 4.1. Existem no Supabase Remoto, mas NÃO aparecem em \`supabase/migrations/\`
${formatList(funcsOnlyInRemoteNotInMigrations)}

### 4.2. Existem em \`supabase/migrations/\`, mas NÃO estão no Supabase Remoto
${formatList(funcsOnlyInMigrationsNotInRemote)}

### 4.3. Chamadas no Código (\`.rpc(...)\`), mas INEXISTENTES no Supabase Remoto
${formatList(rpcsUsedInCodeMissingInRemote)}

### 4.4. Chamadas no Código (\`.rpc(...)\`), mas SEM tipagem TypeScript
${formatList(rpcsUsedInCodeMissingInTypes)}

---

## 5. Views, Enums, Storage & Extensões (Remoto vs Migrations)
- **Views no Remoto:** ${[...remoteViews].join(", ") || "Nenhuma"}
- **Views nas Migrations:** ${[...migrationCreatedViews].join(", ") || "Nenhuma"}
- **Enums no Remoto:** ${[...remoteEnums].join(", ") || "Nenhum"}
- **Enums nas Migrations:** ${[...migrationCreatedEnums].join(", ") || "Nenhum"}
- **Buckets Storage:** ${(rawInventory.storage_buckets || []).map((b) => `${b.name} (public=${b.public})`).join(", ") || "Nenhum"}
- **Extensões Instaladas:** ${(rawInventory.extensions || []).map((e) => `${e.name}@${e.version}`).join(", ") || "Nenhuma"}
- **Tabelas mapeadas no Drizzle:** ${drizzleTables.size > 0 ? [...drizzleTables].sort().join(", ") : "Nenhum schema Drizzle ativo"}
`;

fs.mkdirSync(path.dirname(REPORT_PATH), { recursive: true });
fs.writeFileSync(REPORT_PATH, report, "utf-8");

console.log("✅ Auditoria da Etapa 36.1 concluída com sucesso!");
console.log(`📄 Relatório gerado em: ${path.relative(ROOT, REPORT_PATH)}`);
console.log("\n--- Resumo Rápido ---");
console.log(`Tabelas só no remoto (fora das migrations): ${onlyInRemoteNotInMigrations.length}`);
console.log(`Tabelas só nas migrations (fora do remoto): ${onlyInMigrationsNotInRemote.length}`);
console.log(`Tabelas usadas no código mas ausentes no remoto: ${usedInCodeMissingInRemote.length}`);
console.log(
  `RPCs usadas no código mas ausentes no remoto: ${rpcsUsedInCodeMissingInRemote.length}`,
);
console.log(`Tabelas públicas sem RLS: ${remoteTablesWithoutRls.length}`);
