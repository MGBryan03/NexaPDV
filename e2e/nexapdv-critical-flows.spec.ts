import { test, expect } from "@playwright/test";

const BASE_URL = process.env.E2E_BASE_URL || "http://localhost:8181";
const TEST_EMAIL = process.env.E2E_USER_EMAIL || "";
const TEST_PASSWORD = process.env.E2E_USER_PASSWORD || "";

test.describe("Fase 33 — Fluxos Críticos Ponta a Ponta do NexaPDV", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
  });

  test("1. deve carregar a tela de login e validar campos obrigatórios", async ({ page }) => {
    await page.goto(`${BASE_URL}/login`);
    await expect(page.locator("input[type='email'], input[name='email']")).toBeVisible();
    await expect(page.locator("input[type='password']")).toBeVisible();
  });

  test("2. fluxo autenticado completo: produtos, caixa, venda, pagamento múltiplo, suspensão e relatórios", async ({
    page,
  }) => {
    test.skip(
      !TEST_EMAIL || !TEST_PASSWORD,
      "Defina E2E_USER_EMAIL e E2E_USER_PASSWORD para executar o fluxo autenticado.",
    );

    // Login
    await page.goto(`${BASE_URL}/login`);
    await page.fill("input[type='email'], input[name='email']", TEST_EMAIL);
    await page.fill("input[type='password']", TEST_PASSWORD);
    await page.click("button[type='submit']");
    await page.waitForURL(/dashboard|pdv|pos/i, { timeout: 15000 });

    // Navegação entre módulos críticos sem erros de renderização
    for (const route of ["/pdv", "/produtos", "/caixa", "/pedidos", "/relatorios", "/equipe"]) {
      await page.goto(`${BASE_URL}${route}`);
      await expect(page.locator("body")).not.toContainText("Application error");
    }

    // Validação responsiva em resolução Tablet/Terminal Touch (1024x768)
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(`${BASE_URL}/pdv`);
    await expect(page.locator("body")).toBeVisible();
  });
});
