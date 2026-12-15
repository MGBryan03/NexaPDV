#!/usr/bin/env node
/**
 * Gate de aprovação comercial — Playwright (pré-piloto §4.4, U3).
 *
 * Teste autenticado obrigatório ignorado (test.skip por falta de
 * credencial E2E) NÃO aprova release: este script conta os skipped do
 * relatório JSON do Playwright e falha se houver qualquer um, se o
 * relatório não existir ou se nenhum teste tiver executado.
 *
 * Uso: node scripts/check-playwright-report.mjs [playwright-report.json]
 * No CI: PLAYWRIGHT_JSON_OUTPUT_NAME=playwright-report.json
 *        npx playwright test --reporter=list,json
 */
import { readFileSync } from "node:fs";

const reportPath = process.argv[2] || "playwright-report.json";

let report;
try {
  report = JSON.parse(readFileSync(reportPath, "utf8"));
} catch (err) {
  console.error(
    `[playwright-gate] Relatório ${reportPath} ausente/ilegível (${err.message}). ` +
      "Aprovação comercial bloqueada: sem evidência de execução do E2E.",
  );
  process.exit(1);
}

const skippedTitles = [];
let executed = 0;
function walkSuites(suites) {
  for (const suite of suites ?? []) {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        const results = test.results ?? [];
        const statuses = results.map((r) => r.status);
        if (test.status === "skipped" || statuses.includes("skipped")) {
          skippedTitles.push(spec.title || test.title || "(sem título)");
        } else if (results.length > 0) {
          executed += 1;
        }
      }
    }
    walkSuites(suite.suites);
  }
}
walkSuites(report.suites);

const statsSkipped = Number(report.stats?.skipped ?? 0);
const skipped = Math.max(statsSkipped, skippedTitles.length);
console.log(
  `[playwright-gate] executados=${executed} ignorados=${skipped}` +
    (skippedTitles.length ? ` (${skippedTitles.join(" | ")})` : ""),
);

if (executed === 0) {
  console.error(
    "[playwright-gate] Nenhum teste Playwright executou. Aprovação comercial bloqueada.",
  );
  process.exit(1);
}
if (skipped > 0) {
  console.error(
    "[playwright-gate] Teste(s) Playwright ignorado(s) — em geral o fluxo autenticado " +
      "obrigatório sem credencial E2E de homologação. Aprovação comercial bloqueada " +
      "(pré-piloto §4.4): configure E2E_USER_EMAIL/E2E_USER_PASSWORD e reexecute.",
  );
  process.exit(1);
}
console.log("[playwright-gate] ok — nenhum teste obrigatório ignorado.");
