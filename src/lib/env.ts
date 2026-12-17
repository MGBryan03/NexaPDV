import { APP_VERSION } from "./app-version";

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
 * Auditoria v1.20.0 §4.7 + correções residuais pré-piloto §4.5 (U3) —
 * fail-fast de ambiente rigoroso, espelhado em scripts/check-env.mjs:
 * - identidade do projeto: URL precisa ser <ref>.supabase.co; produção
 *   só aceita o projeto autorizado abaixo; staging exige
 *   VITE_SUPABASE_PROJECT_REF explícito igual ao ref da URL (e diferente
 *   do de produção);
 * - categoria da chave pública: JWT com role "anon" (e ref do JWT igual
 *   ao da URL) ou chave publishable (sb_publishable_...); service_role,
 *   sb_secret_... e chave inválida/fictícia são rejeitados — inclusive
 *   em desenvolvimento, segredo nunca vai para variável de frontend;
 * - qualquer variável VITE_* com SERVICE_ROLE/SECRET ou valor
 *   sb_secret_... bloqueia;
 * - staging/produção sem configuração essencial derruba a inicialização
 *   (e o build que prerenderiza). Desenvolvimento mantém conveniência
 *   explícita e rotulada apenas quando nada é informado.
 */
// Auditoria Revisão 2 §5.1 (15/12/2026): o projeto oficial (Bar do
// Naldo/Hostinger) é o de PRODUÇÃO; o egfn é DESENVOLVIMENTO e nunca
// pode ser rotulado production nem staging. Staging exige um terceiro
// projeto isolado, declarado explicitamente.
export const AUTHORIZED_PRODUCTION_SUPABASE_REF = "ynmigmkgvcdlzwhcoejn";
export const DEVELOPMENT_SUPABASE_REF = "egfnckltqroptiefzacz";

/**
 * Faixa "AMBIENTE DE DESENVOLVIMENTO/HOMOLOGAÇÃO" (correção
 * 16/12/2026) — fail-safe para produção: a faixa só aparece com
 * sinal POSITIVO e inequívoco de ambiente não-produtivo:
 * - development explícito (VITE_APP_ENV=development) E URL do projeto
 *   de desenvolvimento conhecido (egfn), sem ref declarado divergente;
 * - staging explícito E projeto declarado igual ao da URL, diferente
 *   do oficial e do de desenvolvimento.
 * Ausência, valor desconhecido, production ou qualquer divergência =
 * SEM faixa. Antes a condição era `!isProduction` com default
 * development quando VITE_APP_ENV faltava — uma VPS sem a variável
 * exibiria a faixa de desenvolvimento em produção (nexapdv.tech).
 * O MODE do Vite não conta como sinal: build de produção sem
 * VITE_APP_ENV nunca ganha faixa de dev.
 */
export function shouldShowEnvironmentBanner(input: {
  appEnvRaw?: string | null;
  supabaseUrl?: string | null;
  supabaseProjectRef?: string | null;
}): boolean {
  const raw = String(input.appEnvRaw || "")
    .trim()
    .toLowerCase();
  const declaredRef = String(input.supabaseProjectRef || "")
    .trim()
    .toLowerCase();
  const urlMatch = String(input.supabaseUrl || "")
    .trim()
    .match(/^https:\/\/([a-z0-9]{20})\.supabase\.co(?:[/:?#]|$)/i);
  const urlRef = urlMatch ? urlMatch[1].toLowerCase() : "";

  if (raw === "development") {
    return (
      urlRef === DEVELOPMENT_SUPABASE_REF &&
      (!declaredRef || declaredRef === DEVELOPMENT_SUPABASE_REF)
    );
  }
  if (raw === "staging" || raw === "homolog" || raw === "homologation") {
    return (
      Boolean(urlRef) &&
      declaredRef === urlRef &&
      urlRef !== AUTHORIZED_PRODUCTION_SUPABASE_REF &&
      urlRef !== DEVELOPMENT_SUPABASE_REF
    );
  }
  return false;
}

const showEnvironmentBanner = shouldShowEnvironmentBanner({
  appEnvRaw: import.meta.env.VITE_APP_ENV,
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL,
  supabaseProjectRef: import.meta.env.VITE_SUPABASE_PROJECT_REF,
});

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    return JSON.parse(atob(padded)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function validateEnvConfig(input: {
  appEnv: AppEnvironment;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  supabaseProjectRef?: string;
  frontendEnv?: Record<string, string | undefined>;
}): { supabaseUrl: string; supabaseAnonKey: string } {
  const url = (input.supabaseUrl || "").trim();
  const key = (input.supabaseAnonKey || "").trim();
  const declaredRef = (input.supabaseProjectRef || "").trim().toLowerCase();
  const problems: string[] = [];

  // Segredo em variável exposta ao frontend: nunca, em nenhum ambiente.
  for (const [name, value] of Object.entries(input.frontendEnv ?? {})) {
    if (!name.startsWith("VITE_") || !value) continue;
    if (/SERVICE_ROLE|SECRET/i.test(name) || value.trim().startsWith("sb_secret_")) {
      problems.push(`${name} expõe credencial administrativa/segredo ao frontend`);
    }
  }
  if (key.startsWith("sb_secret_")) {
    problems.push("VITE_SUPABASE_ANON_KEY é uma chave secreta (sb_secret_), não pública");
  }
  const jwt = key ? decodeJwtPayload(key) : null;
  if (jwt && jwt.role === "service_role") {
    problems.push("VITE_SUPABASE_ANON_KEY é service_role; use a chave pública (anon/publishable)");
  }

  if (input.appEnv === "development") {
    // §5.1: desenvolvimento aceita o projeto egfn (ou local/outro de
    // dev), mas NUNCA o oficial de produção.
    const devMatch = url.match(/^https:\/\/([a-z0-9]{20})\.supabase\.co/);
    const devRef = devMatch ? devMatch[1] : "";
    if (
      devRef === AUTHORIZED_PRODUCTION_SUPABASE_REF ||
      declaredRef === AUTHORIZED_PRODUCTION_SUPABASE_REF
    ) {
      problems.push(
        "development não pode apontar para o projeto Supabase oficial de produção " +
          `(${AUTHORIZED_PRODUCTION_SUPABASE_REF}); use o projeto de desenvolvimento (${DEVELOPMENT_SUPABASE_REF})`,
      );
    }
    if (devRef && declaredRef && declaredRef !== devRef) {
      problems.push("VITE_SUPABASE_PROJECT_REF não confere com o projeto da VITE_SUPABASE_URL");
    }
    if (problems.length > 0) {
      throw new Error(
        `[env] Configuração insegura: ${problems.join("; ")}. Publicação bloqueada (pré-piloto §4.5).`,
      );
    }
    return {
      supabaseUrl: url || "https://supabase.co",
      supabaseAnonKey: key || "placeholder-anon-key",
    };
  }

  let parsed: URL | null = null;
  try {
    parsed = new URL(url);
  } catch {
    problems.push("VITE_SUPABASE_URL ausente ou inválida");
  }
  let urlRef = "";
  if (parsed) {
    if (parsed.protocol !== "https:") problems.push("VITE_SUPABASE_URL deve ser https");
    const match = parsed.hostname.match(/^([a-z0-9]{20})\.supabase\.co$/);
    if (!match) {
      problems.push(
        "VITE_SUPABASE_URL não identifica um projeto Supabase autorizado (<ref>.supabase.co)",
      );
    } else {
      urlRef = match[1];
    }
  }
  if (urlRef) {
    if (declaredRef && declaredRef !== urlRef) {
      problems.push("VITE_SUPABASE_PROJECT_REF não confere com o projeto da VITE_SUPABASE_URL");
    }
    if (input.appEnv === "production" && urlRef !== AUTHORIZED_PRODUCTION_SUPABASE_REF) {
      problems.push(
        `projeto Supabase ${urlRef} não é o projeto de produção autorizado (${AUTHORIZED_PRODUCTION_SUPABASE_REF})`,
      );
    }
    if (input.appEnv === "staging") {
      if (!declaredRef) {
        problems.push(
          "staging exige VITE_SUPABASE_PROJECT_REF explícito do projeto de homologação autorizado",
        );
      }
      if (urlRef === AUTHORIZED_PRODUCTION_SUPABASE_REF) {
        problems.push("staging não pode apontar para o projeto Supabase oficial de produção");
      }
      if (urlRef === DEVELOPMENT_SUPABASE_REF) {
        problems.push(
          "staging não pode apontar para o projeto Supabase de desenvolvimento " +
            `(${DEVELOPMENT_SUPABASE_REF}); homologação exige projeto isolado próprio`,
        );
      }
    }
  }

  if (!key || key === "placeholder-anon-key" || key.includes("SUA_CHAVE")) {
    problems.push("VITE_SUPABASE_ANON_KEY ausente ou placeholder");
  } else if (key.startsWith("sb_publishable_")) {
    if (!/^sb_publishable_[A-Za-z0-9_-]{10,}$/.test(key)) {
      problems.push("chave publishable inválida");
    }
  } else if (jwt) {
    if (jwt.role !== "anon") {
      problems.push(
        `chave pública com role inválida (${String(jwt.role ?? "ausente")}); esperado anon`,
      );
    }
    if (typeof jwt.ref === "string" && urlRef && jwt.ref !== urlRef) {
      problems.push("ref da chave não confere com o projeto da URL (chave de outro projeto)");
    }
    if (typeof jwt.exp === "number" && jwt.exp * 1000 <= Date.now()) {
      problems.push("chave pública expirada");
    }
  } else {
    problems.push("VITE_SUPABASE_ANON_KEY inválida (não é JWT anon nem chave publishable)");
  }

  if (problems.length > 0) {
    throw new Error(
      `[env] Configuração essencial inválida para ${input.appEnv}: ${problems.join("; ")}. ` +
        "Publicação bloqueada (auditoria v1.20.0 §4.7 / pré-piloto §4.5).",
    );
  }
  return { supabaseUrl: url, supabaseAnonKey: key };
}

const { supabaseUrl, supabaseAnonKey } = validateEnvConfig({
  appEnv: normalizedEnv,
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL,
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY,
  supabaseProjectRef: import.meta.env.VITE_SUPABASE_PROJECT_REF,
  frontendEnv: import.meta.env as Record<string, string | undefined>,
});

export const env = {
  appEnv: normalizedEnv,
  label: labels[normalizedEnv],
  version: import.meta.env.VITE_APP_VERSION || APP_VERSION,
  isDevelopment: normalizedEnv === "development",
  isStaging: normalizedEnv === "staging",
  isProduction: normalizedEnv === "production",
  showEnvironmentBanner,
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
  showEnvironmentBanner: env.showEnvironmentBanner,
  supabaseUrl,
  supabaseAnonKey,
} as const;
