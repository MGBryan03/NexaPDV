// @vitest-environment node
/**
 * Regressões 15/12/2026 (downgrade sem efeito + E2E 28/30):
 * - onboarding/segmento não sobrescreve enabled_modules do plano;
 * - sessão aberta recebe troca de plano via realtime + invalidação;
 * - helper de login E2E usa as variáveis que existem e os seletores
 *   reais de /auth (#email/#pw, sem placeholder).
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("downgrade: front não apaga módulos do plano nem fica com cache velho", () => {
  it("onboarding e serviço de segmento só mexem em segment_ops", () => {
    for (const rel of [
      "src/routes/_authenticated/onboarding.tsx",
      "src/services/segment-orders.service.ts",
      "src/routes/_authenticated/superadmin.tsx",
    ]) {
      const src = read(rel);
      expect(src, rel).not.toContain("enabled_modules: segDef.defaultModules");
      expect(src, rel).not.toMatch(
        /\.update\(\{[^}]*enabled_modules: (enabledModules|segDef\.defaultModules)/,
      );
      expect(src, rel).toContain("segment_ops");
    }
  });

  it("layout assina companies/saas_subscriptions e invalida contexto de plano", () => {
    const src = read("src/routes/_authenticated/route.tsx");
    expect(src).toContain('table: "companies"');
    expect(src).toContain('table: "saas_subscriptions"');
    expect(src).toContain('queryKey: ["my-company-plan-context"]');
    expect(src).toContain('queryKey: ["current-company"]');
  });

  it("superadmin e minha-assinatura invalidam o contexto após troca", () => {
    for (const rel of [
      "src/routes/_authenticated/superadmin.tsx",
      "src/routes/_authenticated/minha-assinatura.tsx",
    ]) {
      expect(read(rel), rel).toContain('queryKey: ["my-company-plan-context"]');
    }
  });
});

describe("E2E: login e Novo Produto pelos seletores reais", () => {
  it("critical-flows usa TEST_EMAIL/TEST_PASSWORD definidos e #email/#pw", () => {
    const src = read("e2e/nexapdv-critical-flows.spec.ts");
    expect(src).toContain("const TEST_EMAIL = process.env.E2E_USER_EMAIL");
    expect(src).toContain('page.fill("#email", TEST_EMAIL)');
    expect(src).toContain('page.fill("#pw", TEST_PASSWORD)');
    expect(src).not.toMatch(/page\.fill\("#email", EMAIL\)/);
    expect(src).not.toContain("voce@empresa.com.br");
  });

  it("/auth realmente tem #email/#pw e botão Acessar Sistema, sem placeholder de e-mail", () => {
    const src = read("src/routes/auth.tsx");
    expect(src).toContain('id="email"');
    expect(src).toContain('id="pw"');
    expect(src).toContain('"Acessar Sistema"');
    expect(src).not.toContain("voce@empresa.com.br");
  });

  it("fase39 espera a tela de produtos pronta antes de Novo Produto, sem afrouxar estoque 10→8", () => {
    const src = read("e2e/fase39-fluxo-autenticado.spec.ts");
    expect(src).toContain("Produtos & Estoque");
    expect(src).toContain("newProductButton");
    expect(src).toContain('toContainText("10")');
    expect(src).toContain('toContainText("8")');
  });
});

describe("checkout: feature-guard não quebra o supabase.rpc", () => {
  it("rpc chamado com binding do client (this.rest)", () => {
    const src = read("src/lib/feature-guard.ts");
    expect(src).toContain("rpc.call(supabase");
    expect(src).not.toMatch(/await rpc\("company_feature_enabled"/);
  });
});
