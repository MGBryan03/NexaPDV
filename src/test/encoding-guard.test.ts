import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guarda contra mojibake (UTF-8 duplo).
 *
 * Em 14–15/12/2026, uma ferramenta no ambiente de desenvolvimento
 * re-codificou arquivos já em UTF-8, quebrando os acentos da interface
 * (ex.: a tela do caixa). Este teste falha se o padrão voltar,
 * para o problema ser pego no Quality Gate e não pelo usuário.
 *
 * Os padrões são escritos com escapes Unicode de propósito: este
 * arquivo não pode conter o próprio mojibake que procura.
 * "Ã" legítimo (ex.: "PRODUÇÃO", "DINÂMICA") não dispara o padrão.
 */
const MOJIBAKE =
  /\u00c3[\u0080-\u00bf\u00a3\u00a9\u00aa\u00ba\u00a7\u00a8]|\u00e2\u20ac|\u00c2[\u00a9\u00b7\u00b0]|\u00c3\u0192|\u00c3\u00a2/;

const ROOTS = ["src", "docs", "e2e", "electron", "scripts", ".github"];
const ROOT_FILES = [
  "electron-builder.yml",
  "package.json",
  "README.md",
  "AGENTS.md",
  ".editorconfig",
  ".gitattributes",
];
const TEXT_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|json|md|yml|yaml|sql|css|html|toml|txt)$/;
const SKIP_DIRS = new Set(["node_modules", "dist", "dist-app", ".output", ".git"]);

function collect(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) collect(full, out);
    else if (TEXT_EXT.test(entry)) out.push(full);
  }
  return out;
}

describe("guarda de codificação — sem mojibake (UTF-8 duplo)", () => {
  it("nenhum arquivo de texto contém sequências de UTF-8 duplo", () => {
    const files = [...ROOTS.flatMap((root) => collect(root)), ...ROOT_FILES];
    const offenders: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, "utf8");
      const match = content.match(MOJIBAKE);
      if (match) {
        const line = content.slice(0, match.index).split("\n").length;
        offenders.push(`${file}:${line} (${JSON.stringify(match[0])})`);
      }
    }
    // QA 17/12: acento perdido virou "?" literal no site comercial
    // (ex.: palavra com "??" no meio), que o padrão de mojibake não
    // pegava. "?" entre letras só é legítimo em import "?url" e em
    // query string de URL — fora isso, é encoding quebrado.
    const QUESTION_MARK = /[A-Za-z\u00c0-\u00ff]\?{1,2}[A-Za-z\u00c0-\u00ff]/;
    for (const file of files) {
      if (file.endsWith("encoding-guard.test.ts")) continue;
      const lines = readFileSync(file, "utf8").split("\n");
      lines.forEach((line, index) => {
        if (/\?(url|mode=|tab=|since=|p=)/.test(line)) return;
        if (QUESTION_MARK.test(line)) {
          offenders.push(`${file}:${index + 1} (? literal em palavra)`);
        }
      });
    }
    expect(
      offenders,
      `Mojibake encontrado — salve os arquivos em UTF-8 (ver .editorconfig):\n${offenders.join("\n")}`,
    ).toEqual([]);
  });
});
