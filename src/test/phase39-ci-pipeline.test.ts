import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("39.18 — Validação da pipeline de CI com todas as 14 etapas e gate Windows", () => {
  const yml = readFileSync(".github/workflows/ci-quality-gate.yml", "utf8");

  it("contém todas as 14 etapas numeradas em ordem", () => {
    const expectedStages = [
      "01. Instalação das dependências",
      "02. Verificação TypeScript",
      "03. Análise estática e lint",
      "04. Testes unitários",
      "05. Inicialização do banco isolado",
      "06. Execução real das migrações",
      "07. Testes de RLS e permissões",
      "08. Testes de integração comercial",
      "09. Testes de concorrência",
      "10. Build da aplicação",
      "11. Testes Playwright",
      "12. Auditoria de dependências",
      "13. Geração de relatório",
      "14. Aprovação da publicação",
    ];
    let lastIndex = -1;
    for (const stage of expectedStages) {
      const idx = yml.indexOf(stage);
      expect(idx, `Etapa ausente: ${stage}`).toBeGreaterThan(lastIndex);
      lastIndex = idx;
    }
  });

  it("exige homologação Windows e bloqueia aprovação final em caso de falha", () => {
    expect(yml).toContain("runs-on: windows-latest");
    expect(yml).toContain("npm run desktop:dist");
    expect(yml).toContain("needs: [quality-and-database-gate, windows-installer-homologation]");
    expect(yml).not.toContain("continue-on-error: true");
  });
});
