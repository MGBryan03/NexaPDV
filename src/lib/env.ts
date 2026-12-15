export type AppEnvironment = "development" | "staging" | "production";

const rawEnv = (
  import.meta.env.VITE_APP_ENV ||
  import.meta.env.MODE ||
  "development"
).toLowerCase();

const normalizedEnv: AppEnvironment =
  rawEnv === "production" || rawEnv === "prod"
    ? "production"
    : rawEnv === "staging" || rawEnv === "homolog" || rawEnv === "homologation"
      ? "staging"
      : "development";

const labels: Record<AppEnvironment, string> = {
  development: "Desenvolvimento",
  staging: "Homologação",
  production: "Produção",
};

/**
 * Auditoria v1.20.0 §4.7 — fail-fast de ambiente.
 * Em staging/produção NÃO há fallback silencioso: URL/chave do Supabase
 * ausentes, placeholder ou inválidas derrubam a inicialização (e o build
 * que prerenderiza), em vez de publicar uma versão quebrada para o cliente.
 * Em desenvolvimento a conveniência continua explícita e rotulada.
 */
export function validateEnvConfig(input: {
  appEnv: AppEnvironment;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}): { supabaseUrl: string; supabaseAnonKey: string } {
  const url = (input.supabaseUrl || "").trim();
  const key = (input.supabaseAnonKey || "").trim();

  if (input.appEnv === "development") {
    return {
      supabaseUrl: url || "https://supabase.co",
      supabaseAnonKey: key || "placeholder-anon-key",
    };
  }

  const problems: string[] = [];
  let parsed: URL | null = null;
  try {
    parsed = new URL(url);
  } catch {
    problems.push("VITE_SUPABASE_URL ausente ou inválida");
  }
  if (parsed && parsed.protocol !== "https:") {
    problems.push("VITE_SUPABASE_URL deve ser https");
  }
  if (parsed && (parsed.hostname === "supabase.co" || parsed.hostname.includes("SEU_PROJETO"))) {
    problems.push("VITE_SUPABASE_URL ainda é placeholder");
  }
  if (!key || key === "placeholder-anon-key" || key.includes("SUA_CHAVE")) {
    problems.push("VITE_SUPABASE_ANON_KEY ausente ou placeholder");
  }
  if (problems.length > 0) {
    throw new Error(
      `[env] Configuração essencial inválida para ${input.appEnv}: ${problems.join("; ")}. ` +
        "Publicação bloqueada (auditoria v1.20.0 §4.7).",
    );
  }
  return { supabaseUrl: url, supabaseAnonKey: key };
}

const { supabaseUrl, supabaseAnonKey } = validateEnvConfig({
  appEnv: normalizedEnv,
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL,
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY,
});

export const env = {
  appEnv: normalizedEnv,
  label: labels[normalizedEnv],
  version: import.meta.env.VITE_APP_VERSION || "1.20.0",
  isDevelopment: normalizedEnv === "development",
  isStaging: normalizedEnv === "staging",
  isProduction: normalizedEnv === "production",
  supabaseUrl,
  supabaseAnonKey,
} as const;

export const appEnv = {
  name: normalizedEnv,
  label: labels[normalizedEnv],
  version: env.version,
  isDevelopment: env.isDevelopment,
  isStaging: env.isStaging,
  isProduction: env.isProduction,
  supabaseUrl,
  supabaseAnonKey,
} as const;
