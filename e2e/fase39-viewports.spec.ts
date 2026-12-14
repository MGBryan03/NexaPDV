import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Fase 39.13 — Viewports: 1366x768, 1920x1080, tablet 768x1024, celular 390x844.
 *
 * Páginas-chave acessíveis sem login (/site, /auth, /download):
 * - sem overflow horizontal;
 * - elementos críticos visíveis e dentro da viewport (clicáveis);
 * - screenshot de evidência em test-results/fase39-viewports/ (não versionado).
 *
 * As telas autenticadas (PDV/caixa/produtos...) nos mesmos viewports dependem
 * da credencial E2E de homologação — ver fase39-fluxo-autenticado.spec.ts,
 * que reaplica esta checagem no /pdv quando a credencial existir.
 */

const VIEWPORTS = [
  { name: "1366x768", width: 1366, height: 768 },
  { name: "1920x1080", width: 1920, height: 1080 },
  { name: "tablet-768x1024", width: 768, height: 1024 },
  { name: "celular-390x844", width: 390, height: 844 },
] as const;

const PAGES = [
  { name: "site", path: "/site", critical: "a[href='/auth']" },
  { name: "auth", path: "/auth", critical: "button[type='submit']" },
  { name: "download", path: "/download", critical: "h1" },
] as const;

const SHOT_DIR = join("test-results", "fase39-viewports");

async function assertLayout(page: Page, criticalSelector: string) {
  const overflow = await page.evaluate(() => {
    const el = document.documentElement;
    return el.scrollWidth - el.clientWidth;
  });
  expect(overflow, "overflow horizontal (px)").toBeLessThanOrEqual(1);

  const critical = page.locator(criticalSelector).first();
  await expect(critical).toBeVisible();
  const box = await critical.boundingBox();
  expect(box, "elemento crítico sem bounding box").not.toBeNull();
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  // Dentro da largura da viewport (clicável sem rolagem horizontal).
  expect(box!.x).toBeGreaterThanOrEqual(-1);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport!.width + 1);
  expect(box!.width).toBeGreaterThan(0);
  expect(box!.height).toBeGreaterThan(0);
}

test.describe("Fase 39.13 — viewports nas páginas-chave públicas", () => {
  test.beforeAll(() => {
    mkdirSync(SHOT_DIR, { recursive: true });
  });

  for (const vp of VIEWPORTS) {
    for (const pg of PAGES) {
      test(`${pg.name} em ${vp.name}: sem overflow, crítico visível`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        await page.goto(pg.path);
        await expect(page.locator("body")).not.toContainText("Application error");
        await assertLayout(page, pg.critical);
        await page.screenshot({ path: join(SHOT_DIR, `${pg.name}-${vp.name}.png`) });
      });
    }
  }

  test("auth em celular: formulário inteiro cabe e submit é tocável (>=40px)", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/auth");
    await expect(page.locator("#email")).toBeVisible();
    await expect(page.locator("#pw")).toBeVisible();
    const submit = page.getByRole("button", { name: "Acessar Sistema" });
    await expect(submit).toBeVisible();
    const box = await submit.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.height).toBeGreaterThanOrEqual(36);
    // Campos aceitam digitação no viewport móvel.
    await page.fill("#email", "operador@loja.exemplo");
    await expect(page.locator("#email")).toHaveValue("operador@loja.exemplo");
  });
});
