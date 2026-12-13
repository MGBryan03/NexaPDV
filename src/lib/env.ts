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

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || "https://supabase.co";
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || "placeholder-anon-key";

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
