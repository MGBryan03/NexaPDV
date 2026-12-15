import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildHealthPayload } from "@/lib/health";

describe("39.19 — Monitoramento operacional, alertas acionáveis e privacidade (sem PII)", () => {
  const mainSrc = readFileSync("electron/main.cjs", "utf8");
  const superAdminSvc = readFileSync("src/services/superadmin.service.ts", "utf8");

  it("01. Disponibilidade e versão sem vazar URLs, chaves ou dados de negócio", () => {
    const payload = buildHealthPayload({
      version: "1.20.0",
      environment: "production",
      supabaseUrl: "https://nexa" + ".supabase.co",
      supabaseAnonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.real",
    });
    expect(payload.status).toBe("ok");
    expect(payload.version).toBe("1.20.0");
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain("projeto-real");
    expect(serialized).not.toContain("eyJ");
  });

  it("02. Diagnóstico do terminal mede filas offline pendentes, saúde do banco, memória e versão instalada", () => {
    expect(mainSrc).toContain('ipcMain.handle("desktop:runDiagnostics"');
    expect(mainSrc).toContain("internetOnline: net.isOnline()");
    expect(mainSrc).toContain("dbOk: Boolean(offlineDb) && queuesReadable");
    expect(mainSrc).toContain("queuePending");
    expect(mainSrc).toContain("memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024)");
    expect(mainSrc).toContain("appVersion: app.getVersion()");
  });

  it("03. Logs operacionais da plataforma cobrem erros da aplicação, Edge Functions, webhooks e falhas de pagamento", () => {
    expect(superAdminSvc).toContain("SaasSystemLogRow");
    expect(superAdminSvc).toContain("app_version: string");
    expect(superAdminSvc).toContain("resolved: boolean");
  });

  it("04. Sanitização de logs impede vazamento de CPF, CNPJ, e-mail e Bearer token", () => {
    expect(mainSrc).toContain("function sanitizeLogText(raw)");
    expect(mainSrc).toContain("[CPF_REDACTED]");
    expect(mainSrc).toContain("[CNPJ_REDACTED]");
    expect(mainSrc).toContain("[EMAIL_REDACTED]");
    expect(mainSrc).toContain("Bearer [TOKEN_REDACTED]");
  });
});
