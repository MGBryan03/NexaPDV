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

// CI sem variables de homologação (run #105): o job exporta
// VITE_APP_ENV=staging com VITE_SUPABASE_* vazias (ou apontando para
// dev/produção, que staging rejeita — Revisão 2 §5.1) e o app morre
// no fail-fast de env, derrubando até as rotas públicas. Sem
// homologação configurada, o servidor local do E2E sobe em
// development (rotas públicas/viewports rodam de verdade); o fluxo
// autenticado continua ignorado sem credencial e o gate de
// aprovação comercial segue reprovando — nada é mascarado.
const stagingRefsBloqueados = new Set([
  "ynmigmkgvcdlzwhcoejn", // oficial de produção
  "egfnckltqroptiefzacz", // desenvolvimento
]);
const stagingConfigurado =
  Boolean(process.env.VITE_SUPABASE_URL?.trim()) &&
  Boolean(process.env.VITE_SUPABASE_ANON_KEY?.trim()) &&
  Boolean(process.env.VITE_SUPABASE_PROJECT_REF?.trim()) &&
  !stagingRefsBloqueados.has((process.env.VITE_SUPABASE_PROJECT_REF ?? "").trim().toLowerCase());
if (process.env.VITE_APP_ENV === "staging" && !stagingConfigurado) {
  console.warn(
    "[e2e] Variables de homologação ausentes/inválidas: servidor local em development. " +
      "Configure VITE_SUPABASE_URL/ANON_KEY/PROJECT_REF (terceiro projeto isolado) " +
      "e os secrets E2E_USER_EMAIL/E2E_USER_PASSWORD para o fluxo autenticado.",
  );
  process.env.VITE_APP_ENV = "development";
}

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
    // Ambientes atrás de proxy (CI/VM): Chromium não lê HTTPS_PROXY
    // sozinho; sem isto o login falha com ERR_TUNNEL_CONNECTION_FAILED
    // e a sessão nunca sai de /auth.
    ...(() => {
      const raw = process.env.HTTPS_PROXY || process.env.https_proxy;
      if (!raw) return {};
      try {
        const u = new URL(raw);
        return {
          proxy: {
            server: `${u.protocol}//${u.host}`,
            bypass: "localhost,127.0.0.1",
            ...(u.username
              ? {
                  username: decodeURIComponent(u.username),
                  password: decodeURIComponent(u.password),
                }
              : {}),
          },
        };
      } catch {
        return { proxy: { server: raw, bypass: "localhost,127.0.0.1" } };
      }
    })(),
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
