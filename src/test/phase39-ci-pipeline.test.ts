import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Estrutura vigente desde a ativação do workflow revisado (pré-piloto
// 4.4, commit e81b6dd): quality gate com jobs quality/database/e2e +
// aprovação manual via environment, e homologação Windows em workflow
// desktop separado. O formato antigo (14 etapas numeradas num arquivo
// só) foi substituído por essa revisão.
describe("39.18 — Pipeline de CI vigente (quality gate + desktop Windows)", () => {
  const yml = readFileSync(".github/workflows/ci-quality-gate.yml", "utf8");
  const desktop = readFileSync(".github/workflows/desktop-windows.yml", "utf8");

  it("quality gate roda typecheck, lint, suíte, banco, Playwright e auditoria", () => {
    for (const stage of [
      "Instalação reproduzível",
      "Typecheck",
      "Lint (0 erros)",
      "Suíte completa + cobertura",
      "Gate — nenhum teste crítico ignorado",
      "Build (staging, env fail-fast)",
      "Ordenação das migrations",
      "Auditoria de dependências (high/critical bloqueia)",
      "Integração + RLS + desempenho (PGlite, migrations reais)",
      "Concorrência em PostgreSQL real (70 cenários)",
      "Gate — nenhum Playwright obrigatório ignorado",
    ]) {
      expect(yml, `Etapa ausente: ${stage}`).toContain(stage);
    }
    expect(yml).not.toContain("continue-on-error: true");
  });

  it("aprovação comercial manual depende dos três jobs e do environment", () => {
    expect(yml).toContain("needs: [quality, database, e2e]");
    expect(yml).toContain("name: commercial-approval");
  });

  it("homologação Windows roda no workflow desktop separado", () => {
    expect(desktop).toContain("runs-on: windows-latest");
    expect(desktop).toContain("npm run desktop:dist");
    expect(desktop).not.toContain("continue-on-error: true");
  });
});
