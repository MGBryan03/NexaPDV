import { test, expect, type Page } from "@playwright/test";

const EMAIL = process.env.E2E_USER_EMAIL || "";
const PASSWORD = process.env.E2E_USER_PASSWORD || "";
const SKIP_REASON =
  "Credencial E2E de homologação ausente: defina E2E_USER_EMAIL e E2E_USER_PASSWORD para rodar o fluxo autenticado (39.7).";

const MODULE_ROUTES = [
  "/dashboard",
  "/operacao",
  "/pdv",
  "/caixa",
  "/produtos",
  "/vendas",
  "/compras",
  "/clientes",
  "/financeiro",
  "/relatorios",
  "/pedidos-online",
  "/usuarios",
  "/integracoes",
  "/fiscal",
  "/minha-assinatura",
  "/suporte",
] as const;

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
    await page.fill("#email", EMAIL);
    await page.fill("#pw", PASSWORD);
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

test.describe("Fase 39.7 — fluxo autenticado completo (efeitos comerciais reais)", () => {
  test.beforeEach(() => {
    test.skip(!EMAIL || !PASSWORD, SKIP_REASON);
  });

  test("login válido entra e navega por todos os módulos sem erro de render", async ({ page }) => {
    test.setTimeout(240_000);
    await login(page);
    for (const route of MODULE_ROUTES) {
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await expect(page, `módulo ${route} não deveria voltar ao login`).not.toHaveURL(/\/auth$/);
      await expect(page.locator("body")).not.toContainText("Application error");
      await expect(page.locator("body")).not.toContainText("Esta página não carregou");
    }
  });

  test("abrir caixa → cadastrar produto (estoque 10) → vender 2 un no PDV → estoque resultante = 8", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const stamp = Date.now();
    const sku = `E2E-${stamp}`;
    const productName = `Produto Homologacao ${stamp}`;

    await login(page);

    // 1) Abrir caixa se ainda não houver sessão aberta. Esperar a
    // tela resolver (hidratação + queries): isVisible com timeout
    // curto retornava false com a tela ainda carregando e o teste
    // seguia com caixa fechado até travar no PDV.
    await page.goto("/caixa");
    const openButton = page.getByRole("button", { name: /Abrir Caixa no Terminal/i });
    const cashOpen = page.getByText("CAIXA ABERTO");
    await expect(openButton.or(cashOpen).first()).toBeVisible({ timeout: 30_000 });
    if (await openButton.isVisible().catch(() => false)) {
      await openButton.click();
      await expect(cashOpen).toBeVisible({ timeout: 30_000 });
    }

    // 2) Cadastrar produto real com estoque inicial = 10 e preço = 12,50
    await page.goto("/produtos");
    // O botão só monta depois que permissões/plano resolvem
    // (canManageProducts) e o FeatureGate libera; esperar a tela
    // pronta com asserção explícita em vez de clicar no escuro.
    await expect(page.getByRole("heading", { name: /Produtos & Estoque/i })).toBeVisible({
      timeout: 30_000,
    });
    const newProductButton = page.getByRole("button", { name: /Novo Produto/i }).first();
    await expect(newProductButton).toBeVisible({ timeout: 30_000 });
    await newProductButton.click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();

    const formInputs = dialog.locator("form input:not([type='checkbox']):not([type='hidden'])");
    await formInputs.nth(0).fill(productName);
    await dialog.getByPlaceholder("Ex: BEB-001").fill(sku);

    const decimalInputs = dialog.locator("form input[inputmode='decimal']");
    const decCount = await decimalInputs.count();
    // Quando canViewCosts é true: [0]=custo, [1]=preço, [2]=estoque inicial
    // Quando false: [0]=preço, [1]=estoque inicial
    if (decCount >= 5) {
      await decimalInputs.nth(0).fill("6,00");
      await decimalInputs.nth(1).fill("12,50");
      await decimalInputs.nth(2).fill("10");
    } else {
      await decimalInputs.nth(0).fill("12,50");
      await decimalInputs.nth(1).fill("10");
    }

    await dialog.locator("form button[type='submit']").click();
    await expect(dialog).toBeHidden({ timeout: 15_000 });

    // Confirmar produto listado com estoque inicial 10
    const searchProd = page.getByPlaceholder(/Buscar por nome, SKU/i);
    await searchProd.fill(sku);
    const productRow = page
      .locator("tr, [data-testid='product-card']")
      .filter({ hasText: sku })
      .first();
    await expect(productRow).toBeVisible({ timeout: 15_000 });
    await expect(productRow).toContainText("10");

    // 3) Realizar venda de 2 unidades no PDV e confirmar operação
    await page.goto("/pdv", { waitUntil: "domcontentloaded" });
    const pdvSearch = page.getByPlaceholder(/Código de barras, SKU ou nome/i);
    await expect(pdvSearch).toBeVisible({ timeout: 30_000 });
    await pdvSearch.fill(sku);
    const catalogItem = page
      .locator("button, [role='button']")
      .filter({ hasText: productName })
      .first();
    await expect(catalogItem).toBeVisible({ timeout: 15_000 });
    await catalogItem.click();
    await catalogItem.click();

    // Total esperado: 2 x R$ 12,50 = R$ 25,00
    await expect(page.locator("body")).toContainText("25,00");

    await page
      .getByRole("button", { name: /Finalizar/i })
      .first()
      .click();
    const confirmSaleBtn = page.getByRole("button", { name: /Confirmar Venda/i });
    await expect(confirmSaleBtn).toBeVisible({ timeout: 10_000 });
    await expect(confirmSaleBtn).toBeEnabled({ timeout: 15_000 });
    await confirmSaleBtn.click();
    await expect(confirmSaleBtn).toBeHidden({ timeout: 20_000 });
    // Venda online confirmada no servidor (não fila offline): sem
    // isto o modal fechar não prova baixa de estoque.
    await expect(page.locator("body")).toContainText(/Venda #\d+ confirmada/, {
      timeout: 15_000,
    });

    // 4) Consultar estoque resultante em /produtos (10 - 2 = 8) e venda em /vendas
    await page.goto("/produtos");
    await page.getByPlaceholder(/Buscar por nome, SKU/i).fill(sku);
    const updatedRow = page
      .locator("tr, [data-testid='product-card']")
      .filter({ hasText: sku })
      .first();
    await expect(updatedRow).toBeVisible({ timeout: 15_000 });
    await expect(updatedRow).toContainText("8");

    await page.goto("/vendas");
    await expect(page.locator("body")).toContainText("25,00", { timeout: 15_000 });
  });

  test("39.13 autenticado: /pdv sem overflow horizontal nos 4 viewports", async ({ page }) => {
    test.setTimeout(240_000);
    await login(page);
    for (const vp of [
      { width: 1366, height: 768 },
      { width: 1920, height: 1080 },
      { width: 768, height: 1024 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto("/pdv", { waitUntil: "domcontentloaded" });
      const overflow = await page.evaluate(() => {
        const el = document.documentElement;
        return el.scrollWidth - el.clientWidth;
      });
      expect(overflow, `/pdv overflow em ${vp.width}x${vp.height}`).toBeLessThanOrEqual(1);
    }
  });
});
