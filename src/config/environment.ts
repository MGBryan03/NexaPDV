export type AppEnvironment = "development" | "staging" | "production";

export interface EnvironmentConfig {
  env: AppEnvironment;
  label: string;
  description: string;
  isProduction: boolean;
  isStaging: boolean;
  isDevelopment: boolean;
  allowLivePayments: boolean;
  allowLiveFiscal: boolean;
  allowExternalNotifications: boolean;
  notificationSink: string | null;
  supabaseUrl: string;
}

function normalizeEnv(raw?: string): AppEnvironment {
  const val = String(raw || import.meta.env.MODE || "development")
    .trim()
    .toLowerCase();
  if (val === "production" || val === "prod") return "production";
  if (val === "staging" || val === "homolog" || val === "homologacao") return "staging";
  return "development";
}

export function getAppEnvironment(): EnvironmentConfig {
  const env = normalizeEnv(import.meta.env.VITE_APP_ENV);
  const supabaseUrl = String(import.meta.env.VITE_SUPABASE_URL || "");
  const isProduction = env === "production";
  const isStaging = env === "staging";
  const isDevelopment = env === "development";

  // Trava de segurança: nunca permite endpoints/chaves live fora de production
  const requestedLivePay =
    String(import.meta.env.VITE_PAYMENT_GATEWAY_MODE || "sandbox") === "live";
  const requestedLiveFiscal =
    String(import.meta.env.VITE_FISCAL_DEFAULT_ENV || "homologacao") === "producao";
  const requestedLiveNotify =
    String(import.meta.env.VITE_NOTIFICATIONS_MODE || "disabled") === "live";

  if (!isProduction && (requestedLivePay || requestedLiveFiscal || requestedLiveNotify)) {
    console.warn(
      `[NexaPDV Environment Guard] Ambiente "${env}" bloqueou configurações de produção (live). Forçando modo seguro.`,
    );
  }

  const labels: Record<AppEnvironment, { label: string; description: string }> = {
    development: {
      label: "Desenvolvimento",
      description: "Novas alterações e correções",
    },
    staging: {
      label: "Homologação",
      description: "Testes e validações reais",
    },
    production: {
      label: "Produção",
      description: "Operações dos clientes",
    },
  };

  return {
    env,
    label: labels[env].label,
    description: labels[env].description,
    isProduction,
    isStaging,
    isDevelopment,
    allowLivePayments: isProduction && requestedLivePay,
    allowLiveFiscal: isProduction && requestedLiveFiscal,
    allowExternalNotifications: isProduction && requestedLiveNotify,
    notificationSink: isProduction
      ? null
      : String(import.meta.env.VITE_NOTIFICATIONS_TEST_SINK || "qa-sink@nexapdv.local"),
    supabaseUrl,
  };
}

/**
 * Garante que pagamentos, emissão fiscal e envio de mensagens em Dev/Homologação
 * nunca alcancem clientes reais ou ambientes produtivos externos.
 */
export function assertSafeOutboundAction(channel: "payment" | "fiscal" | "notification"): {
  allowedLive: boolean;
  targetEnvironment: "production" | "homologacao";
  redirectRecipient: string | null;
} {
  const cfg = getAppEnvironment();
  if (cfg.isProduction) {
    return { allowedLive: true, targetEnvironment: "production", redirectRecipient: null };
  }

  return {
    allowedLive: false,
    targetEnvironment: "homologacao",
    redirectRecipient: channel === "notification" ? cfg.notificationSink : null,
  };
}
