import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

console.log("=== Pre-Voo de Publicacao Hostinger v1.20.0 (Etapa 40.18) ===");

const branch = execSync("git rev-parse --abbrev-ref HEAD", { encoding: "utf8" }).trim();
const commit = execSync("git rev-parse --short HEAD", { encoding: "utf8" }).trim();
const dirty = execSync("git status --porcelain", { encoding: "utf8" }).trim();

console.log(`Branch atual: ${branch} | Commit: ${commit}`);

const requiredDocs = [
  "docs/HOMOLOGACAO_FASE39.md",
  "docs/RUNBOOK_RECUPERACAO_V1_20.md",
  "docs/POP_IMPLANTACAO_CLIENTES.md",
  "docs/POLITICA_SUPORTE_SLA.md",
  "docs/PILOTO_HOMOLOGACAO_V1_20.md",
  "docs/CRITERIOS_INTERRUPCAO_PILOTO.md",
  "docs/ROTEIRO_PUBLICACAO_HOSTINGER_V1_20.md",
  "THIRD_PARTY_NOTICES.md",
  "LICENSE",
];

const missing = requiredDocs.filter((f) => !fs.existsSync(path.resolve(f)));
if (missing.length > 0) {
  console.error("ERRO: Documentos obrigatorios ausentes:", missing);
  process.exit(1);
}
console.log(`OK: Todos os ${requiredDocs.length} artefatos de governanca presentes.`);

const migrationsDir = path.resolve("supabase/migrations");
const migrations = fs
  .readdirSync(migrationsDir)
  .filter((f) => f.endsWith(".sql"))
  .sort();
console.log(`OK: ${migrations.length} migrations SQL ordenadas em supabase/migrations.`);

if (dirty) {
  console.warn("AVISO: Existem arquivos nao commitados no working tree.");
} else {
  console.log("OK: Working tree limpo.");
}
