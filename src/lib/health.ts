// Fase 39.19 — payload de saúde sem dados sensíveis.
// Só estado do processo e configuração presente/ausente (booleanos):
// nunca URL, chave, empresa, usuário ou contagem de dados de negócio.
export interface HealthPayload {
  status: "ok" | "degraded";
  version: string;
  environment: string;
  timestamp: string;
  checks: {
    app: "ok";
    supabaseConfigured: boolean;
  };
}

export function buildHealthPayload(input: {
  version: string;
  environment: string;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  now?: Date;
}): HealthPayload {
  const supabaseConfigured = Boolean(
    input.supabaseUrl &&
    input.supabaseUrl !== "https://supabase.co" &&
    input.supabaseAnonKey &&
    input.supabaseAnonKey !== "placeholder-anon-key",
  );
  return {
    status: supabaseConfigured ? "ok" : "degraded",
    version: input.version,
    environment: input.environment,
    timestamp: (input.now ?? new Date()).toISOString(),
    checks: { app: "ok", supabaseConfigured },
  };
}
