#!/usr/bin/env node
/**
 * Fail-fast de ambiente no build/publicação.
 * Auditoria v1.20.0 §4.7 + correções residuais pré-piloto §4.5 (U3).
 * Espelho de src/lib/env.ts (validateEnvConfig) — manter os dois iguais.
 *
 * Uso:
 *   node scripts/check-env.mjs                      # dev local (rotulado)
 *   node scripts/check-env.mjs --publication        # exige VITE_APP_ENV
 *                                                   # staging|production
 *   node scripts/check-env.mjs --publication --env staging
 *   node scripts/check-env.mjs --probe   # + conectividade somente leitura
 *
 * Revisão 3 §4.1: o procedimento FINAL de release (npm run
 * release:check e desktop:dist) roda --publication --probe
 * obrigatoriamente; build local (build:dev) não exige rede.
 *
 * Sem --probe NENHUMA rede é acessada (build offline não quebra). Com
 * --probe, faz um GET somente leitura em <url>/rest/v1/ com a chave
 * pública (apikey) e exige HTTP 200: comprova que a credencial pertence
 * ao projeto declarado, sem gravar dado nenhum.
 *
 * Publicação NUNCA assume development: ambiente ausente ou development
 * em comando de distribuição bloqueia. Identidade do projeto Supabase,
 * categoria da chave pública (anon/publishable) e ausência de segredo
 * em variável VITE_* são validados; URL fictícia + chave inválida falha.
 */
// Auditoria Revisão 2 §5.1: oficial (Bar do Naldo) = produção;
// egfn = desenvolvimento, nunca production/staging; staging = terceiro
// projeto isolado declarado explicitamente.
import { readFileSync } from "node:fs";

const AUTHORIZED_PRODUCTION_SUPABASE_REF = "ynmigmkgvcdlzwhcoejn";
const DEVELOPMENT_SUPABASE_REF = "egfnckltqroptiefzacz";

const args = process.argv.slice(2);
const publication = args.includes("--publication");
const probe = args.includes("--probe");
const envArgIndex = args.indexOf("--env");
const envArg = envArgIndex >= 0 ? String(args[envArgIndex + 1] || "") : "";
const rawEnv = (envArg || process.env.VITE_APP_ENV || "").trim().toLowerCase();

function normalizeEnv(raw) {
  if (raw === "production" || raw === "prod") return "production";
  if (raw === "staging" || raw === "homolog" || raw === "homologation") return "staging";
  if (raw === "development" || raw === "dev") return "development";
  return "";
}

const appEnv = normalizeEnv(rawEnv);
const problems = [];

if (rawEnv && !appEnv) problems.push(`VITE_APP_ENV desconhecido: "${rawEnv}"`);
if (publication && appEnv !== "staging" && appEnv !== "production") {
  problems.push(
    "publicação exige VITE_APP_ENV explícito (staging ou production); " +
      "ambiente ausente não assume development",
  );
}

const url = (process.env.VITE_SUPABASE_URL || "").trim();
const key = (process.env.VITE_SUPABASE_ANON_KEY || "").trim();
const declaredRef = (process.env.VITE_SUPABASE_PROJECT_REF || "").trim().toLowerCase();

// Segredo em variável exposta ao frontend: nunca, em nenhum ambiente.
for (const [name, value] of Object.entries(process.env)) {
  if (!name.startsWith("VITE_") || !value) continue;
  if (/SERVICE_ROLE|SECRET/i.test(name) || value.trim().startsWith("sb_secret_")) {
    problems.push(`${name} expõe credencial administrativa/segredo ao frontend`);
  }
}
if (key.startsWith("sb_secret_")) {
  problems.push("VITE_SUPABASE_ANON_KEY é uma chave secreta (sb_secret_), não pública");
}

function decodeJwtPayload(token) {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return null;
  }
}
const jwt = key ? decodeJwtPayload(key) : null;
if (jwt && jwt.role === "service_role") {
  problems.push("VITE_SUPABASE_ANON_KEY é service_role; use a chave pública (anon/publishable)");
}

// Revisão 3 §4.1: ambiente OMITIDO não é passe livre para o oficial.
// Sem VITE_APP_ENV/--env, vale a regra de development: apontar para o
// projeto oficial de produção fora de publicação explícita bloqueia.
if (appEnv === "development" || appEnv === "") {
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
}

if (appEnv === "staging" || appEnv === "production") {
  let parsed = null;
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
    if (appEnv === "production" && urlRef !== AUTHORIZED_PRODUCTION_SUPABASE_REF) {
      problems.push(
        `projeto Supabase ${urlRef} não é o projeto de produção autorizado (${AUTHORIZED_PRODUCTION_SUPABASE_REF})`,
      );
    }
    if (appEnv === "staging") {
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
}

// Revisão 10 §5.1: o procedimento final de release (release:check =
// --publication --probe) BLOQUEIA enquanto o workflow ATIVO não tiver
// o job billing-database com commercial-approval dependendo dele.
// A cópia docs/ci -> .github/workflows é manual (sexta 18/12, Miguel;
// a integração do agente não tem permissão `workflows`). CI verde
// anterior à cópia NÃO autoriza publicar. Build comum (--publication
// sem --probe) não é afetado: o gate é do procedimento de release.
if (publication && probe) {
  let activeWorkflow = "";
  try {
    activeWorkflow = readFileSync(".github/workflows/ci-quality-gate.yml", "utf8");
  } catch {
    activeWorkflow = "";
  }
  const hasBillingJob = /^\s*billing-database:/m.test(activeWorkflow);
  const approvalDependsOnBilling = /needs:\s*\[[^\]]*billing-database[^\]]*\]/.test(activeWorkflow);
  if (!hasBillingJob || !approvalDependsOnBilling) {
    problems.push(
      "workflow ativo sem job billing-database (ou commercial-approval " +
        "sem depender dele): copiar docs/ci/ci-quality-gate.yml para " +
        ".github/workflows/ci-quality-gate.yml, commitar e aprovar a CI " +
        "desse commit antes de publicar (Rev10 §5.1; aprovação anterior " +
        "à cópia não autoriza a publicação)",
    );
  }
}

if (problems.length > 0) {
  console.error(
    `[env] Build/publicação bloqueado (${appEnv || "ambiente não informado"}): ` +
      `${problems.join("; ")} (pré-piloto §4.5).`,
  );
  process.exit(1);
}
if (probe) {
  if (!url || !key) {
    console.error("[env] --probe exige VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY.");
    process.exit(1);
  }
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/`, {
      method: "GET",
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status !== 200) {
      console.error(
        `[env] --probe falhou: GET /rest/v1/ respondeu HTTP ${res.status}; ` +
          "a chave pública não foi aceita pelo projeto declarado.",
      );
      process.exit(1);
    }
    console.log("[env] --probe ok: projeto respondeu e aceitou a chave pública (somente leitura).");
  } catch (err) {
    console.error(
      `[env] --probe falhou: sem resposta do projeto (${err?.name || "erro de rede"}).`,
    );
    process.exit(1);
  }
}
console.log(
  `[env] ok (${appEnv || "development — apenas local, não publicável"}${publication ? ", publicação" : ""})`,
);
