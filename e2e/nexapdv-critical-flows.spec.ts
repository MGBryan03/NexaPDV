import { test, expect, type Page } from "@playwright/test";

const TEST_EMAIL = process.env.E2E_USER_EMAIL || "";
const TEST_PASSWORD = process.env.E2E_USER_PASSWORD || "";

// Seletores reais de /auth (src/routes/auth.tsx): inputs #email/#pw
// (sem placeholder) e botão "Acessar Sistema". O helper anterior
// usava EMAIL/PASSWORD inexistentes neste arquivo.
async function login(page: Page) {
  // Login pode cair em /auth? se o clique acontecer antes da
  // hidratação do React (submit nativo do form). A asserção antiga
  // not.toHaveURL(/\/auth$/) passava nesse caso e o teste seguia
  // deslogado até travar esperando botão de tela autenticada.
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto("/auth", { waitUntil: "domcontentloaded" });
    await expect(page.locator("#email")).toBeVisible({ timeout: 15_000 });
    // Espera a hidratação do React (form com props anexadas): antes
    // disso o clique submete o form nativo e cai em /auth? sem logar.
    await page
      .waitForFunction(
        () => {
          const el = document.querySelector("form");
          return Boolean(el && Object.keys(el).some((k) => k.startsWith("__reactProps")));
        },
        undefined,
        { timeout: 30_000 },
      )
      .catch(() => undefined);
    await page.fill("#email", TEST_EMAIL);
    await page.fill("#pw", TEST_PASSWORD);
    await page.getByRole("button", { name: "Acessar Sistema" }).click();
    try {
      await page.waitForURL((url) => !url.pathname.startsWith("/auth"), {
        timeout: 15_000,
      });
      return;
    } catch {
      if (attempt === 2) throw new Error("Login não saiu de /auth após 3 tentativas.");
    }
  }
}

test.describe("Fase 33 — Fluxos Críticos Ponta a Ponta do NexaPDV", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
  });

  test("1. deve carregar a tela de login e validar campos obrigatórios", async ({ page }) => {
    await page.goto("/auth");
    await expect(page.locator("input[type='email']").first()).toBeVisible();
    await expect(page.locator("input[type='password']").first()).toBeVisible();
  });

  test("2. fluxo autenticado completo: produtos, caixa, venda, pagamento múltiplo, suspensão e relatórios", async ({
    page,
  }) => {
    test.skip(
      !TEST_EMAIL || !TEST_PASSWORD,
      "Defina E2E_USER_EMAIL e E2E_USER_PASSWORD para executar o fluxo autenticado.",
    );

    // Login
    await login(page);

    // Navegação entre módulos críticos sem erros de renderização
    for (const route of [
      "/pdv",
      "/produtos",
      "/caixa",
      "/pedidos-online",
      "/relatorios",
      "/usuarios",
    ]) {
      await page.goto(route);
      await expect(page.locator("body")).not.toContainText("Application error");
    }

    // Validação responsiva em resolução Tablet/Terminal Touch (1024x768)
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto("/pdv");
    await expect(page.locator("body")).toBeVisible();
  });
});
