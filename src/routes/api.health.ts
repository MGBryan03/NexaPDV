import { createFileRoute } from "@tanstack/react-router";
import { env } from "@/lib/env";
import { buildHealthPayload } from "@/lib/health";

// Fase 39.19 — GET /api/health para monitoramento externo (uptime).
// Resposta mínima, sem dados sensíveis (ver src/lib/health.ts).
// 200 quando configurado; 503 quando degradado, para o monitor alertar.
export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        const payload = buildHealthPayload({
          version: env.version,
          environment: env.appEnv,
          supabaseUrl: env.supabaseUrl,
          supabaseAnonKey: env.supabaseAnonKey,
        });
        return Response.json(payload, {
          status: payload.status === "ok" ? 200 : 503,
          headers: { "cache-control": "no-store" },
        });
      },
    },
  },
});
