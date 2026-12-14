import { defineConfig, devices } from "@playwright/test";

/**
 * Playwright — Fase 39 (setup).
 *
 * Pré-requisito (uma vez por máquina): `npm run test:e2e:install`
 * baixa o Chromium do Playwright. Sem esse download, `npm run test:e2e`
 * falha ao lançar o browser — a config e os specs já ficam prontos.
 *
 * Por padrão sobe o dev server local (Vite, porta 8181) e roda contra ele.
 * Para apontar para outro ambiente: E2E_BASE_URL=https://... npm run test:e2e
 * (nesse caso nenhum servidor local é iniciado).
 * Fluxo autenticado: defina E2E_USER_EMAIL e E2E_USER_PASSWORD.
 */
const baseURL = process.env.E2E_BASE_URL || "http://localhost:8181";
const isCI = Boolean(process.env.CI);

export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  workers: 1,
  reporter: isCI ? [["list"], ["html", { open: "never" }]] : "list",
  outputDir: "test-results",
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "npm run dev",
        url: "http://localhost:8181",
        reuseExistingServer: !isCI,
        timeout: 120_000,
      },
});
