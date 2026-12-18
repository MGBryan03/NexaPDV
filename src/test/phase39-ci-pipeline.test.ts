import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Estrutura vigente desde a ativação do workflow revisado (pré-piloto
// 4.4, commit e81b6dd): quality gate com jobs quality/database/e2e +
// aprovação manual via environment, e homologação Windows em workflow
// desktop separado. O formato antigo (14 etapas numeradas num arquivo
// só) foi substituído por essa revisão.
describe("39.18 — Pipeline de CI vigente (quality gate + desktop Windows)", () => {
  const yml = readFileSync(".github/workflows/ci-quality-gate.yml", "utf8");
  // Rev11 5.1: o job billing-database entra no ativo quando Miguel
  // copiar docs/ci (integração sem permissão workflows). Pré-cópia o
  // ativo é o de 3 jobs/rótulo antigo; pós-cópia exige-se a estrutura
  // nova completa. Divergência fora desses dois estados reprova, e o
  // release:check continua bloqueando a publicação pré-cópia.
  const billingAtivo = /^\s*billing-database:/m.test(yml);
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
      billingAtivo
        ? "Concorrência em PostgreSQL real (Fase 39)"
        : "Concorrência em PostgreSQL real (70 cenários)",
      "Gate — nenhum Playwright obrigatório ignorado",
    ]) {
      expect(yml, `Etapa ausente: ${stage}`).toContain(stage);
    }
    expect(yml).not.toContain("continue-on-error: true");
  });

  it("aprovação comercial manual depende dos jobs e do environment", () => {
    expect(yml).toContain(
      billingAtivo
        ? "needs: [quality, database, billing-database, e2e]"
        : "needs: [quality, database, e2e]",
    );
    expect(yml).toContain("name: commercial-approval");
    // Rev12 5.1: os 232 checks são do script de cobrança, não do de
    // concorrência da Fase 39 — rótulo no passo certo pós-cópia.
    if (billingAtivo) {
      expect(yml).toContain("Cobrança Rev8/Rev9 em PostgreSQL real (232 checks)");
      expect(yml).not.toContain("(230 checks)");
    }
  });

  it("homologação Windows roda no workflow desktop separado", () => {
    expect(desktop).toContain("runs-on: windows-latest");
    expect(desktop).toContain("npm run desktop:dist");
    expect(desktop).not.toContain("continue-on-error: true");
  });
});
