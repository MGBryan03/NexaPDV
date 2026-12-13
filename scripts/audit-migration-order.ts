import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const MIGRATIONS_DIR = path.join(ROOT, "supabase/migrations");
const REPORT_PATH = path.join(ROOT, "docs/PHASE36-5-MIGRATION-ORDER-AUDIT.md");

const files = fs
  .readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort();

const knownTables = new Set<string>(["users", "sessions", "buckets", "objects"]);
const knownFunctions = new Set<string>([
  "gen_random_uuid",
  "now",
  "coalesce",
  "nullif",
  "greatest",
  "least",
  "round",
  "abs",
  "lower",
  "upper",
  "trim",
  "length",
  "substr",
  "regexp_replace",
  "md5",
  "format",
  "jsonb_build_object",
  "jsonb_agg",
  "jsonb_array_elements",
  "jsonb_array_length",
  "to_jsonb",
  "row_to_json",
  "date_trunc",
  "make_interval",
  "set_config",
  "current_setting",
  "uid",
  "jwt",
  "role",
  "similarity",
  "show_trgm",
]);

type Issue = { file: string; type: string; target: string; detail: string };
const issues: Issue[] = [];
const summaryRows: Array<{
  file: string;
  tablesCreated: number;
  functionsCreated: number;
  triggersCreated: number;
  policiesCreated: number;
  issuesCount: number;
}> = [];

for (const file of files) {
  const fullPath = path.join(MIGRATIONS_DIR, file);
  const sql = fs.readFileSync(fullPath, "utf-8");
  const cleanSql = sql.replace(/--.*$/gm, "");
  const fileIssuesBefore = issues.length;

  // 1. Tabelas criadas
  const createdTables = [
    ...cleanSql.matchAll(
      /create\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\.)?["']?([a-zA-Z0-9_]+)["']?/gi,
    ),
  ]
    .map((m) => m[1].toLowerCase())
    .filter((t) => t !== "public");
  for (const t of createdTables) knownTables.add(t);

  // 2. Funções criadas
  const createdFuncs = [
    ...cleanSql.matchAll(
      /create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?["']?([a-zA-Z0-9_]+)["']?\s*\(/gi,
    ),
  ].map((m) => m[1].toLowerCase());
  for (const f of createdFuncs) knownFunctions.add(f);

  // 3. ALTER TABLE (ignora placeholders dinâmicos %I)
  const alterMatches = [
    ...cleanSql.matchAll(
      /alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?public\.([a-zA-Z0-9_]+)\b/gi,
    ),
  ];
  for (const m of alterMatches) {
    const tbl = m[1].toLowerCase();
    if (!knownTables.has(tbl)) {
      issues.push({
        file,
        type: "TABELA_AUSENTE_EM_ALTER",
        target: `public.${tbl}`,
        detail: `ALTER TABLE executado antes de CREATE TABLE public.${tbl}`,
      });
    }
  }

  // 4. FOREIGN KEY REFERENCES
  const refMatches = [...cleanSql.matchAll(/references\s+public\.([a-zA-Z0-9_]+)\s*\(/gi)];
  for (const m of refMatches) {
    const tbl = m[1].toLowerCase();
    if (!knownTables.has(tbl)) {
      issues.push({
        file,
        type: "FK_PARA_TABELA_FUTURA",
        target: `public.${tbl}`,
        detail: `Foreign key aponta para public.${tbl} antes de sua criação`,
      });
    }
  }

  // 5. CREATE POLICY (ignora placeholders dinâmicos %I)
  const policyMatches = [
    ...cleanSql.matchAll(/create\s+policy\s+["'][^"']+["']\s+on\s+public\.([a-zA-Z0-9_]+)\b/gi),
  ];
  for (const m of policyMatches) {
    const tbl = m[1].toLowerCase();
    if (!knownTables.has(tbl)) {
      issues.push({
        file,
        type: "POLICY_EM_TABELA_AUSENTE",
        target: `public.${tbl}`,
        detail: `CREATE POLICY aplicado antes de CREATE TABLE public.${tbl}`,
      });
    }
  }

  // 6. CREATE TRIGGER -> tabela e EXECUTE FUNCTION
  const triggerBlocks = [
    ...cleanSql.matchAll(
      /create\s+(?:constraint\s+)?trigger\s+["']?([a-zA-Z0-9_]+)["']?[\s\S]*?\bon\s+public\.([a-zA-Z0-9_]+)\b[\s\S]*?execute\s+(?:function|procedure)\s+public\.([a-zA-Z0-9_]+)\s*\(/gi,
    ),
  ];
  for (const m of triggerBlocks) {
    const trgName = m[1];
    const tbl = m[2].toLowerCase();
    const fn = m[3].toLowerCase();
    if (!knownTables.has(tbl)) {
      issues.push({
        file,
        type: "TRIGGER_EM_TABELA_AUSENTE",
        target: `${trgName} -> public.${tbl}`,
        detail: `Trigger '${trgName}' criado antes de public.${tbl}`,
      });
    }
    if (!knownFunctions.has(fn)) {
      issues.push({
        file,
        type: "TRIGGER_CHAMA_FUNCAO_AUSENTE",
        target: `${trgName} -> public.${fn}()`,
        detail: `Trigger '${trgName}' depende de public.${fn}() antes de sua definição`,
      });
    }
  }

  // 7. GRANT EXECUTE ON FUNCTION public.fn(...) antes da definição
  const grantMatches = [
    ...cleanSql.matchAll(/grant\s+execute\s+on\s+function\s+public\.([a-zA-Z0-9_]+)\s*\(/gi),
  ];
  for (const m of grantMatches) {
    const fn = m[1].toLowerCase();
    if (!knownFunctions.has(fn)) {
      issues.push({
        file,
        type: "GRANT_EM_FUNCAO_AUSENTE",
        target: `public.${fn}()`,
        detail: `GRANT EXECUTE aplicado em public.${fn}() antes de CREATE FUNCTION`,
      });
    }
  }

  summaryRows.push({
    file,
    tablesCreated: createdTables.length,
    functionsCreated: createdFuncs.length,
    triggersCreated: triggerBlocks.length,
    policiesCreated: policyMatches.length,
    issuesCount: issues.length - fileIssuesBefore,
  });
}

let md = `# Auditoria Real de Ordem & Dependências das Migrações — Etapa 36.5\n\n`;
md += `- **Total de migrations analisadas:** ${files.length}\n`;
md += `- **Total de dependências reais quebradas:** ${issues.length}\n\n`;
md += `| Ordem | Arquivo | Tabelas | Funções | Triggers | Policies | Alertas Reais |\n`;
md += `| :---: | :--- | :---: | :---: | :---: | :---: | :---: |\n`;

summaryRows.forEach((r, i) => {
  md += `| ${i + 1} | \`${r.file}\` | ${r.tablesCreated} | ${r.functionsCreated} | ${r.triggersCreated} | ${r.policiesCreated} | ${r.issuesCount === 0 ? "✅ 0" : `❌ ${r.issuesCount}`} |\n`;
});

md += `\n## Detalhamento de Dependências Reais Fora de Ordem\n\n`;
if (issues.length === 0) {
  md += `_Nenhuma dependência quebrada! Toda a sequência de migrations pode ser executada do zero._\n`;
} else {
  for (const iss of issues) {
    md += `- **[${iss.type}]** em \`${iss.file}\` → \`${iss.target}\`: ${iss.detail}\n`;
  }
}

fs.writeFileSync(REPORT_PATH, md, "utf-8");
console.log(`✅ Análise real da Etapa 36.5 concluída! Alertas reais: ${issues.length}`);
for (const iss of issues) {
  console.log(`  ❌ [${iss.file}] ${iss.type}: ${iss.detail}`);
}
