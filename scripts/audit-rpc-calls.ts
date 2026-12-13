import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const INVENTORY_PATH = path.join(ROOT, "docs/inventory/supabase-dev-inventory.json");
const REPORT_PATH = path.join(ROOT, "docs/PHASE36-4-RPC-AUDIT.md");

interface RemoteFunction {
  name?: string;
  arguments?: string;
  return_type?: string;
  security_definer?: boolean;
}

interface RpcInventory {
  functions_and_rpcs?: RemoteFunction[];
}

const inventory: RpcInventory = fs.existsSync(INVENTORY_PATH)
  ? JSON.parse(fs.readFileSync(INVENTORY_PATH, "utf-8"))
  : { functions_and_rpcs: [] };

const remoteFuncsMap = new Map<string, RemoteFunction[]>();
for (const fn of inventory.functions_and_rpcs || []) {
  const name = String(fn.name).toLowerCase();
  if (!remoteFuncsMap.has(name)) remoteFuncsMap.set(name, []);
  remoteFuncsMap.get(name)!.push(fn);
}

function walkFiles(dir: string, exts: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".git", "dist", "inventory"].includes(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkFiles(fullPath, exts));
    else if (exts.some((ext) => entry.name.endsWith(ext))) results.push(fullPath);
  }
  return results;
}

const migrationFiles = walkFiles(path.join(ROOT, "supabase/migrations"), [".sql"]).sort();
const allMigrationsSql = migrationFiles.map((f) => fs.readFileSync(f, "utf-8")).join("\n");

const tsFiles = [
  ...walkFiles(path.join(ROOT, "src"), [".ts", ".tsx"]),
  ...walkFiles(path.join(ROOT, "supabase/functions"), [".ts"]),
];

type RpcCallSite = { file: string; line: number; snippet: string };
const rpcCalls = new Map<string, RpcCallSite[]>();

for (const file of tsFiles) {
  const rel = path.relative(ROOT, file).replace(/\\/g, "/");
  const content = fs.readFileSync(file, "utf-8");
  const lines = content.split(/\r?\n/);

  lines.forEach((line, idx) => {
    const match = line.match(/\.rpc\(\s*["'`]([a-zA-Z0-9_]+)["'`]/);
    if (match) {
      const fnName = match[1];
      if (!rpcCalls.has(fnName)) rpcCalls.set(fnName, []);
      const snippet = lines
        .slice(idx, Math.min(lines.length, idx + 8))
        .join(" ")
        .replace(/\s+/g, " ")
        .slice(0, 180);
      rpcCalls.get(fnName)!.push({ file: rel, line: idx + 1, snippet });
    }
  });
}

const sortedRpcNames = [...rpcCalls.keys()].sort();
const missingInMigrations: string[] = [];
const missingInRemote: string[] = [];

let md = `# Auditoria Completa de Funções RPC — Etapa 36.4\n\n`;
md += `- **Total de RPCs distintas chamadas no código:** ${sortedRpcNames.length}\n`;
md += `- **Total de funções no Supabase Dev:** ${(inventory.functions_and_rpcs || []).length}\n\n`;
md += `| Função RPC | No Remoto? | Nas Migrations? | Assinatura Remota | Chamadas no Código |\n`;
md += `| :--- | :---: | :---: | :--- | :---: |\n`;

for (const fnName of sortedRpcNames) {
  const lower = fnName.toLowerCase();
  const remoteDefs = remoteFuncsMap.get(lower) || [];
  const inRemote = remoteDefs.length > 0;
  const inMigrations = new RegExp(
    `create\\s+(?:or\\s+replace\\s+)?function\\s+(?:public\\.)?${lower}\\s*\\(`,
    "i",
  ).test(allMigrationsSql);

  if (!inMigrations) missingInMigrations.push(fnName);
  if (!inRemote) missingInRemote.push(fnName);

  const sig = inRemote
    ? remoteDefs.map((d) => `(${d.arguments || ""}) -> ${d.return_type}`).join(" / ")
    : "_Ausente_";

  md += `| \`${fnName}\` | ${inRemote ? "✅" : "❌"} | ${inMigrations ? "✅" : "❌"} | \`${sig}\` | ${rpcCalls.get(fnName)!.length} |\n`;
}

md += `\n## Detalhamento por Função RPC\n\n`;
for (const fnName of sortedRpcNames) {
  const sites = rpcCalls.get(fnName)!;
  md += `### \`${fnName}\`\n`;
  for (const s of sites) {
    md += `- \`${s.file}:${s.line}\` → \`${s.snippet}\`\n`;
  }
  md += `\n`;
}

// Funções no remoto que NÃO são chamadas diretamente via .rpc() (podem ser triggers, helpers ou funções antigas substituídas)
const unusedRemoteFuncs = [...remoteFuncsMap.keys()].filter((fn) => !rpcCalls.has(fn)).sort();

md += `## Funções no Remoto não chamadas via \`.rpc()\` (Triggers, Helpers ou Legadas Substituídas)\n\n`;
for (const fn of unusedRemoteFuncs) {
  const defs = remoteFuncsMap.get(fn)!;
  md += `- \`${fn}(${defs[0].arguments || ""})\` → \`${defs[0].return_type}\` (SEC_DEF=${defs[0].security_definer})\n`;
}

fs.writeFileSync(REPORT_PATH, md, "utf-8");

console.log("✅ Auditoria de RPCs da Etapa 36.4 concluída!");
console.log(`📄 Relatório gerado em: ${path.relative(ROOT, REPORT_PATH)}`);
console.log(`Total de RPCs chamadas no código: ${sortedRpcNames.length}`);
console.log(
  `Ausentes nas migrations (${missingInMigrations.length}): ${missingInMigrations.join(", ") || "Nenhuma"}`,
);
console.log(
  `Ausentes no remoto (${missingInRemote.length}): ${missingInRemote.join(", ") || "Nenhuma"}`,
);
