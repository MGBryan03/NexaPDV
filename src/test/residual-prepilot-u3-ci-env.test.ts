import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { AUTHORIZED_PRODUCTION_SUPABASE_REF, validateEnvConfig } from "@/lib/env";

function jwt(payload: Record<string, unknown>): string {
  const enc = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString("base64url");
  return `${enc({ alg: "HS256", typ: "JWT" })}.${enc(payload)}.assinatura`;
}
const future = Math.floor(Date.now() / 1000) + 3600;
const prodUrl = `https://${AUTHORIZED_PRODUCTION_SUPABASE_REF}.supabase.co`;
const anonProd = jwt({ role: "anon", ref: AUTHORIZED_PRODUCTION_SUPABASE_REF, exp: future });
const serviceProd = jwt({
  role: "service_role",
  ref: AUTHORIZED_PRODUCTION_SUPABASE_REF,
  exp: future,
});

function runCheckEnv(env: Record<string, string>, args: string[] = []) {
  const clean = { ...process.env };
  for (const k of Object.keys(clean)) if (k.startsWith("VITE_")) delete clean[k];
  return spawnSync("node", ["scripts/check-env.mjs", ...args], {
    env: { ...clean, ...env },
    encoding: "utf8",
  });
}

describe("Pré-piloto §4.5 (U3) — env rigoroso", () => {
  it("produção: só projeto autorizado + chave pública anon/publishable", () => {
    expect(
      validateEnvConfig({ appEnv: "production", supabaseUrl: prodUrl, supabaseAnonKey: anonProd })
        .supabaseUrl,
    ).toBe(prodUrl);
    expect(
      validateEnvConfig({
        appEnv: "production",
        supabaseUrl: prodUrl,
        supabaseAnonKey: "sb_publishable_abc123def456",
      }).supabaseAnonKey,
    ).toContain("sb_publishable_");
    // URL fictícia + chave inválida: rejeitada (caso da auditoria).
    expect(() =>
      validateEnvConfig({
        appEnv: "production",
        supabaseUrl: "https://projeto-ficticio.supabase.co",
        supabaseAnonKey: "chave-invalida",
      }),
    ).toThrow(/não é o projeto de produção autorizado|inválida/);
    // Outro projeto real, mas não o autorizado.
    expect(() =>
      validateEnvConfig({
        appEnv: "production",
        supabaseUrl: "https://aaaaaaaaaaaaaaaaaaaa.supabase.co",
        supabaseAnonKey: jwt({ role: "anon", ref: "aaaaaaaaaaaaaaaaaaaa", exp: future }),
      }),
    ).toThrow(/não é o projeto de produção autorizado/);
  });

  it("service_role/secret em variável frontend é rejeitado em qualquer ambiente", () => {
    expect(() =>
      validateEnvConfig({
        appEnv: "production",
        supabaseUrl: prodUrl,
        supabaseAnonKey: serviceProd,
      }),
    ).toThrow(/service_role/);
    expect(() =>
      validateEnvConfig({
        appEnv: "development",
        supabaseUrl: prodUrl,
        supabaseAnonKey: "sb_secret_abc123",
      }),
    ).toThrow(/secreta/);
    expect(() =>
      validateEnvConfig({
        appEnv: "production",
        supabaseUrl: prodUrl,
        supabaseAnonKey: anonProd,
        frontendEnv: { VITE_SUPABASE_SERVICE_ROLE_KEY: "x" },
      }),
    ).toThrow(/credencial administrativa/);
    // Chave de outro projeto (ref divergente).
    expect(() =>
      validateEnvConfig({
        appEnv: "production",
        supabaseUrl: prodUrl,
        supabaseAnonKey: jwt({ role: "anon", ref: "aaaaaaaaaaaaaaaaaaaa", exp: future }),
      }),
    ).toThrow(/outro projeto/);
  });

  it("staging exige ref explícito de homologação e nunca o de produção", () => {
    const stagingRef = "bbbbbbbbbbbbbbbbbbbb";
    const stagingUrl = `https://${stagingRef}.supabase.co`;
    const anonStaging = jwt({ role: "anon", ref: stagingRef, exp: future });
    expect(() =>
      validateEnvConfig({
        appEnv: "staging",
        supabaseUrl: stagingUrl,
        supabaseAnonKey: anonStaging,
      }),
    ).toThrow(/VITE_SUPABASE_PROJECT_REF/);
    expect(
      validateEnvConfig({
        appEnv: "staging",
        supabaseUrl: stagingUrl,
        supabaseAnonKey: anonStaging,
        supabaseProjectRef: stagingRef,
      }).supabaseUrl,
    ).toBe(stagingUrl);
    expect(() =>
      validateEnvConfig({
        appEnv: "staging",
        supabaseUrl: prodUrl,
        supabaseAnonKey: anonProd,
        supabaseProjectRef: AUTHORIZED_PRODUCTION_SUPABASE_REF,
      }),
    ).toThrow(/staging não pode apontar/);
  });

  it("check-env: publicação sem ambiente não assume development", () => {
    expect(runCheckEnv({}, ["--publication"]).status).toBe(1);
    expect(runCheckEnv({ VITE_APP_ENV: "development" }, ["--publication"]).status).toBe(1);
    expect(runCheckEnv({}).status).toBe(0); // dev local rotulado
    const ficticia = runCheckEnv(
      {
        VITE_APP_ENV: "production",
        VITE_SUPABASE_URL: "https://exemplo.supabase.co",
        VITE_SUPABASE_ANON_KEY: "invalida",
      },
      ["--publication"],
    );
    expect(ficticia.status).toBe(1);
    const valida = runCheckEnv(
      {
        VITE_APP_ENV: "production",
        VITE_SUPABASE_URL: prodUrl,
        VITE_SUPABASE_ANON_KEY: anonProd,
      },
      ["--publication"],
    );
    expect(valida.status, valida.stderr).toBe(0);
    const segredo = runCheckEnv(
      {
        VITE_APP_ENV: "production",
        VITE_SUPABASE_URL: prodUrl,
        VITE_SUPABASE_ANON_KEY: serviceProd,
      },
      ["--publication"],
    );
    expect(segredo.status).toBe(1);
  });
});

describe("Pré-piloto §4.4 (U3) — CI, Playwright e aprovação humana", () => {
  it("gate Playwright falha com ignorado, sem relatório ou sem execução", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "nexa-pw-"));
    const write = (name: string, data: unknown) => {
      const file = path.join(dir, name);
      writeFileSync(file, JSON.stringify(data));
      return spawnSync("node", ["scripts/check-playwright-report.mjs", file], {
        encoding: "utf8",
      });
    };
    const suite = (status: string) => ({
      stats: { skipped: status === "skipped" ? 1 : 0 },
      suites: [
        {
          specs: [
            {
              title: "fluxo autenticado",
              tests: [{ status, results: [{ status }] }],
            },
            {
              title: "rota pública",
              tests: [{ status: "expected", results: [{ status: "passed" }] }],
            },
          ],
        },
      ],
    });
    expect(write("skipped.json", suite("skipped")).status).toBe(1);
    expect(write("ok.json", suite("expected")).status).toBe(0);
    expect(
      spawnSync("node", ["scripts/check-playwright-report.mjs", path.join(dir, "nada.json")], {
        encoding: "utf8",
      }).status,
    ).toBe(1);
  });

  it("workflow docs/ci final: gate Playwright, environment e corpo igual ao ativo", () => {
    const wf = readFileSync("docs/ci/ci-quality-gate.yml", "utf8");
    // O workflow já está ativo (16/12/2026): o passo de cópia inicial
    // saiu do cabeçalho. O que continua obrigatório é o corpo YAML de
    // docs/ci ser idêntico ao da cópia ativa em .github/workflows
    // (só comentários de cabeçalho podem diferir).
    expect(wf).toContain("JÁ ESTÁ ATIVO");
    const body = (text: string) =>
      text.split("\n").filter((line) => line.trim() !== "" && !line.trim().startsWith("#"));
    // Rev9 §5.1 + Rev10 §5.1: divergência ÚNICA e documentada até Miguel
    // copiar o corpo de docs/ci para .github/workflows na sexta
    // (integração sem permissão workflows): job billing-database +
    // needs/echo dele. Qualquer outra divergência reprova; após a
    // cópia, igualdade total obrigatória. A tolerância tem PRAZO: expira
    // no fim da sexta 18/12/2026 (freeze; 19/12 00:00 America/Sao_Paulo
    // = 03:00Z). Divergência persistindo além do prazo REPROVA a suíte —
    // CI verde de hoje, sem o job financeiro ativo, não autoriza
    // publicar (o release:check também bloqueia, Rev10 §5.1).
    const activeBody = body(readFileSync(".github/workflows/ci-quality-gate.yml", "utf8"));
    const docsBody = body(wf);
    if (activeBody.some((line) => line.includes("billing-database:"))) {
      expect(docsBody).toEqual(activeBody);
    } else {
      expect(
        Date.now(),
        "tolerância Rev10 §5.1 expirada: copiar docs/ci para .github/workflows",
      ).toBeLessThan(Date.parse("2026-12-19T03:00:00Z"));
      const start = docsBody.findIndex((line) => line.trim() === "billing-database:");
      const end = docsBody.findIndex((line) => line.trim() === "e2e:");
      expect(start).toBeGreaterThan(-1);
      expect(end).toBeGreaterThan(start);
      const stripped = docsBody
        .filter((_, i) => i < start || i >= end)
        .map((line) =>
          line
            .replace(
              "needs: [quality, database, billing-database, e2e]",
              "needs: [quality, database, e2e]",
            )
            .replace(
              "quality + database + billing-database + e2e verdes",
              "quality + database + e2e verdes",
            )
            // Rev11 5.1: rótulo do passo de concorrência também só
            // muda na cópia (Fase 39 x 70 cenários; Rev12 5.1).
            .replace(
              "Concorrência em PostgreSQL real (Fase 39)",
              "Concorrência em PostgreSQL real (70 cenários)",
            ),
        );
      expect(stripped).toEqual(activeBody);
    }
    expect(body(readFileSync("docs/ci/desktop-windows.yml", "utf8"))).toEqual(
      body(readFileSync(".github/workflows/desktop-windows.yml", "utf8")),
    );
    expect(wf).toContain("check-playwright-report.mjs");
    expect(wf).toContain("PLAYWRIGHT_JSON_OUTPUT_NAME");
    expect(wf).toContain("environment:");
    expect(wf).toContain("name: commercial-approval");
    expect(wf).toContain("Required reviewers");
    expect(wf).toContain("VITE_SUPABASE_PROJECT_REF");
    const desktop = readFileSync("docs/ci/desktop-windows.yml", "utf8");
    expect(desktop).not.toContain("latest.yml");
    expect(desktop).toContain("PROD_VITE_SUPABASE_URL");
  });

  it("check-env obrigatório em todos os comandos de distribuição", () => {
    const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
      scripts: Record<string, string>;
    };
    for (const name of ["build", "build:staging", "desktop:dist", "desktop:publish"]) {
      expect(pkg.scripts[name], name).toContain("check-env.mjs --publication");
    }
    expect(pkg.scripts["desktop:publish"]).toContain("block-auto-publish");
    expect(pkg.scripts["desktop:dist"]).not.toContain("--publish");
  });
});
