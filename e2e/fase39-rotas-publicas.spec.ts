import { test, expect, type Page } from "@playwright/test";

/**
 * Fase 39.7 — Playwright: rotas reais sem login.
 *
 * Cobre o que é provável sem credencial de homologação:
 * - páginas públicas reais (/, /site, /auth, /download) carregam;
 * - validação nativa do formulário de login/cadastro/recuperação;
 * - alternância de modos do /auth (in/up/forgot) e query ?mode=up;
 * - proteção de rota: TODAS as rotas de _authenticated redirecionam
 *   para /auth sem sessão (guard em src/routes/_authenticated/route.tsx);
 * - rota inexistente mostra o 404 do __root.
 *
 * O fluxo autenticado (login → caixa → produto → venda → estoque) vive em
 * fase39-fluxo-autenticado.spec.ts e só roda com E2E_USER_EMAIL/PASSWORD.
 */

const PROTECTED_ROUTES = [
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
  "/onboarding",
  "/suporte",
  "/superadmin",
] as const;

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const el = document.documentElement;
    return el.scrollWidth - el.clientWidth;
  });
  expect(overflow, "overflow horizontal (px)").toBeLessThanOrEqual(1);
}

test.describe("Fase 39.7 — rotas públicas reais", () => {
  test("/ redireciona para /site e a landing carrega com CTA de login", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/site$/);
    await expect(page.locator("h1").first()).toBeVisible();
    await expect(page.locator("a[href='/auth']").first()).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Application error");
    await expectNoHorizontalOverflow(page);
  });

  test("/site navega para /auth pelo CTA 'Entrar no Sistema'", async ({ page }) => {
    await page.goto("/site");
    await page
      .getByRole("link", { name: /Entrar no Sistema/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/auth$/);
    await expect(page.locator("#email")).toBeVisible();
  });

  // Rev13 §4.2: desktop em homologacao, instalador indisponivel por
  // decisao comercial — o teste prova o comportamento aprovado, nao
  // o botao antigo. Nao reintroduzir download indevido p/ passar.
  test("/download informa homologacao e oferece a versao web, sem instalador", async ({ page }) => {
    await page.goto("/download");
    await expect(page.locator("h1").first()).toBeVisible();
    await expect(page.getByText(/em homologação/i).first()).toBeVisible();
    await expect(page.getByText(/Sem instalador público/i)).toBeVisible();
    await expect(page.getByRole("link", { name: /Acessar a versão web/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /Baixar Instalador Windows/i })).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
  });

  test("rota inexistente mostra 404 com volta ao início", async ({ page }) => {
    await page.goto("/rota-que-nao-existe-fase39");
    await expect(page.getByText("Página não encontrada")).toBeVisible();
    await page.getByRole("link", { name: /Voltar ao início/i }).click();
    await expect(page).toHaveURL(/\/(site)?$/);
  });
});

test.describe("Fase 39.7 — /auth: formulário e validação", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/auth");
    await expect(page.locator("#email")).toBeVisible();
  });

  test("título, campos obrigatórios e botão de acesso visíveis", async ({ page }) => {
    await expect(page).toHaveTitle(/Entrar — NexaPDV/);
    await expect(page.getByText("Entre para abrir o ponto de venda")).toBeVisible();
    await expect(page.locator("#email")).toHaveAttribute("required", "");
    await expect(page.locator("#pw")).toHaveAttribute("required", "");
    await expect(page.locator("#pw")).toHaveAttribute("minlength", "6");
    await expect(page.getByRole("button", { name: "Acessar Sistema" })).toBeVisible();
  });

  test("submit vazio é bloqueado pela validação nativa (sem sair de /auth)", async ({ page }) => {
    await page.getByRole("button", { name: "Acessar Sistema" }).click();
    await expect(page).toHaveURL(/\/auth$/);
    const emailValid = await page
      .locator("#email")
      .evaluate((el) => (el as HTMLInputElement).checkValidity());
    expect(emailValid).toBe(false);
  });

  test("e-mail inválido é rejeitado; senha curta (<6) também", async ({ page }) => {
    await page.fill("#email", "nao-e-email");
    await page.fill("#pw", "123");
    await page.getByRole("button", { name: "Acessar Sistema" }).click();
    await expect(page).toHaveURL(/\/auth$/);
    const validity = await page.evaluate(() => ({
      email: (document.querySelector("#email") as HTMLInputElement).checkValidity(),
      pw: (document.querySelector("#pw") as HTMLInputElement).checkValidity(),
    }));
    expect(validity).toEqual({ email: false, pw: false });
  });

  test("modo cadastro: campos de estabelecimento/segmento e volta ao login", async ({ page }) => {
    // Clique pode preceder a hidratação (SSR): repete até o modo trocar.
    await expect(async () => {
      await page.getByRole("button", { name: /Cadastre-se/i }).click();
      await expect(page.getByText("Cadastrar novo estabelecimento ou aceitar convite")).toBeVisible(
        { timeout: 2_000 },
      );
    }).toPass({ timeout: 20_000 });
    await expect(page.locator("#companyName")).toBeVisible();
    await expect(page.locator("#businessSegment")).toBeVisible();
    await expect(page.getByRole("button", { name: /Registrar \/ Aceitar Convite/i })).toBeVisible();
    await page.getByRole("button", { name: /Já possuo uma conta ativa/i }).click();
    await expect(page.getByRole("button", { name: "Acessar Sistema" })).toBeVisible();
  });

  test("?mode=up abre direto no cadastro (link da landing)", async ({ page }) => {
    await page.goto("/auth?mode=up");
    await expect(page.locator("#companyName")).toBeVisible();
  });

  test("modo recuperação: pede só e-mail e volta ao login", async ({ page }) => {
    await expect(async () => {
      await page.getByRole("button", { name: "Esqueci minha senha" }).click();
      await expect(page.getByText("Recuperar senha de acesso")).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 20_000 });
    await expect(page.locator("#email")).toBeVisible();
    await expect(page.locator("#pw")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Enviar Link de Recuperação/i })).toBeVisible();
    await page.getByRole("button", { name: /Voltar para o login/i }).click();
    await expect(page.locator("#pw")).toBeVisible();
  });

  test("'Voltar para o site' retorna à landing", async ({ page }) => {
    await page.getByRole("link", { name: /Voltar para o site/i }).click();
    await expect(page).toHaveURL(/\/site$/);
  });
});

test.describe("Fase 39.7 — proteção de rota sem sessão", () => {
  test("todas as rotas autenticadas redirecionam para /auth", async ({ page }) => {
    test.setTimeout(240_000);
    for (const route of PROTECTED_ROUTES) {
      await page.goto(route);
      await expect(page, `rota ${route} deveria redirecionar para /auth`).toHaveURL(/\/auth$/, {
        timeout: 20_000,
      });
      await expect(page.locator("#email")).toBeVisible();
    }
  });
});
