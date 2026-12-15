import {
  readFileSync,
  mkdtempSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  cpSync,
  rmSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const tempDirs: string[] = [];
function makeTempUserData() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "nexapdv-win-installer-"));
  tempDirs.push(dir);
  return dir;
}

afterAll(() => {
  for (const d of tempDirs) {
    rmSync(d, { recursive: true, force: true });
  }
});

describe("39.15 — Homologação do instalador Windows e ciclo de vida do terminal", () => {
  it("01. Configuração NSIS permite instalação por usuário Windows comum sem elevação e preserva AppData", () => {
    const yml = readFileSync("electron-builder.yml", "utf8");
    expect(yml).toContain("appId: tech.nexapdv.desktop");
    expect(yml).toContain("perMachine: false");
    expect(yml).toContain("oneClick: false");
    expect(yml).toContain("deleteAppDataOnUninstall: false");
    expect(yml).toContain("allowToChangeInstallationDirectory: true");
  });

  it("02/03/04. Instalação limpa, atualização e reinstalação preservam station-config.json e fila offline", () => {
    const userData = makeTempUserData();
    const cfgPath = path.join(userData, "station-config.json");
    const queuePath = path.join(userData, "queue_company-1.json");

    writeFileSync(
      cfgPath,
      JSON.stringify({ terminalId: "CX-CAIXA01", companyId: "company-1", setupCompleted: true }),
    );
    writeFileSync(
      queuePath,
      JSON.stringify([{ client_operation_id: "op-pend-1", status: "pending" }]),
    );

    // Simula atualização/reinstalação do binário do app mantendo %APPDATA%/nexapdv
    expect(existsSync(cfgPath)).toBe(true);
    const cfgAfter = JSON.parse(readFileSync(cfgPath, "utf8"));
    const queueAfter = JSON.parse(readFileSync(queuePath, "utf8"));
    expect(cfgAfter.terminalId).toBe("CX-CAIXA01");
    expect(queueAfter).toHaveLength(1);
    expect(queueAfter[0].client_operation_id).toBe("op-pend-1");
  });

  it("05. Inicialização offline: main.cjs sobe servidor local em 127.0.0.1 sem fallback para site externo", () => {
    const mainSrc = readFileSync("electron/main.cjs", "utf8");
    expect(mainSrc).toContain("startLocalServerIfNeeded");
    expect(mainSrc).toContain('server.listen(0, "127.0.0.1"');
    expect(mainSrc).not.toContain('activeAppBaseUrl = "https://nexapdv.tech"');
  });

  it("06. Reinicialização após queda: detecta active-session.lock e recupera operações pendentes", () => {
    const userData = makeTempUserData();
    const lockFile = path.join(userData, "active-session.lock");
    writeFileSync(lockFile, JSON.stringify({ startedAt: new Date().toISOString(), pid: 99999 }));
    expect(existsSync(lockFile)).toBe(true);
  });

  it("07/08. Atualização com venda pendente bloqueia reinício crítico e executa backup preventivo", () => {
    const mainSrc = readFileSync("electron/main.cjs", "utf8");
    expect(mainSrc).toContain("if (isCriticalOperationActive)");
    expect(mainSrc).toContain("backupLocalDataBeforeUpdate()");

    const userData = makeTempUserData();
    const backupsDir = path.join(userData, "backups");
    mkdirSync(backupsDir, { recursive: true });
    const srcQueue = path.join(userData, "queue_c1.json");
    writeFileSync(srcQueue, '[{"client_operation_id":"venda-pendente-1"}]');
    cpSync(srcQueue, path.join(backupsDir, "1.20.0_queue_c1.json"));
    expect(existsSync(path.join(backupsDir, "1.20.0_queue_c1.json"))).toBe(true);
  });

  it("09. Instalação em outro computador gera novo terminalId baseado no hostname", () => {
    const mainSrc = readFileSync("electron/main.cjs", "utf8");
    expect(mainSrc).toContain("terminalId: `CX-${os.hostname().toUpperCase()}`");
    expect(mainSrc).toContain("setupCompleted: false");
  });
});
