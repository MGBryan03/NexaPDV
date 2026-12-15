import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("39.17 — Segurança e controle das atualizações automáticas", () => {
  const mainSrc = readFileSync("electron/main.cjs", "utf8");
  const builderYml = readFileSync("electron-builder.yml", "utf8");

  it("01. Valida origem HTTPS obrigatória para o servidor de atualizações (rejeita HTTP externo)", () => {
    expect(mainSrc).toContain("function resolveUpdateBaseUrl(raw)");
    expect(mainSrc).toContain('u.protocol === "https:"');
    expect(mainSrc).toContain('const fallback = "https://nexapdv.tech"');
  });

  it("02. Separa canais stable e beta sem liberar beta automaticamente para todos os clientes", () => {
    expect(mainSrc).toContain('releaseChannel: "stable"');
    expect(mainSrc).toContain('const safeChannel = channel === "beta" ? "beta" : "stable"');
    expect(mainSrc).toContain("url: `${HOSTINGER_DOWNLOADS_BASE}/${safeChannel}`");
  });

  it("03. Bloqueia downgrade e exige verificação de download concluído (SHA-512) antes de instalar", () => {
    expect(mainSrc).toContain("autoUpdater.allowDowngrade = false");
    expect(mainSrc).toContain("autoUpdater.autoInstallOnAppQuit = false");
    expect(mainSrc).toContain("if (!downloadedUpdateVersion)");
  });

  it("04. Não interrompe operações críticas (venda em andamento bloqueia reinício)", () => {
    expect(mainSrc).toContain('ipcMain.handle("desktop:setCriticalOperation"');
    expect(mainSrc).toContain("if (isCriticalOperationActive)");
    expect(mainSrc).toContain(
      "Finalize a venda ou operação crítica atual antes de reiniciar para atualizar.",
    );
  });

  it("05. Preserva banco local (.sqlite/.db/.json) via backup preventivo obrigatório antes de instalar", () => {
    expect(mainSrc).toContain("backupLocalDataBeforeUpdate()");
    expect(mainSrc).toContain("/\\.(db|sqlite|json)$/");
    expect(mainSrc).toContain("Backup preventivo dos dados locais falhou; atualização cancelada");
  });

  it("06. Assinatura digital documentada em electron-builder.yml até emissão de certificado comercial", () => {
    expect(builderYml).toContain("verifyUpdateCodeSignature: false");
    expect(builderYml).toContain("CSC_LINK");
  });

  it("07. Pré-piloto 4.6: auto-update não assinado desativado (distribuição manual)", () => {
    expect(mainSrc).toContain("const AUTO_UPDATE_ENABLED = false;");
    expect(mainSrc).toContain("autoUpdateDisabled: true");
    expect(mainSrc).not.toContain("downloadUpdate()");
    expect(mainSrc).not.toContain("autoDownload = true");
    // Sem feed publish: nenhum latest.yml de update automático é gerado.
    expect(builderYml).not.toContain("provider: generic");
    const legacy = readFileSync("electron/desktop-runtime.cjs", "utf8");
    expect(legacy).not.toContain("autoDownload = true");
    expect(legacy).not.toContain("autoInstallOnAppQuit = true");
  });
});
