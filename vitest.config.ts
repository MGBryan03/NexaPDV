import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    // CI 15/12: suíte completa flaky no runner (falhou runs #104 e
    // seguintes, passou #105 e local 391/391). Vários arquivos sobem
    // PGlite com todas as migrations em paralelo; com o timeout
    // padrão de 5s e workers ilimitados, testes de integração
    // estouram por contenção de CPU, não por asserção. Timeout maior
    // + teto de workers estabiliza sem afrouxar nenhuma verificação.
    testTimeout: 30_000,
    hookTimeout: 60_000,
    maxWorkers: 2,
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
