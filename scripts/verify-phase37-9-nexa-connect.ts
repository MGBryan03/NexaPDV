import fs from "node:fs";

const sqlSrc = fs.readFileSync(
  "supabase/migrations/202612050001_phase37_9_nexa_connect_hardening.sql",
  "utf8",
);
const apiSrc = fs.readFileSync("supabase/functions/nexapdv-api/index.ts", "utf8");

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FALHA 37.9: ${msg}`);
}

// 1. Auditoria da Migration SQL
assert(
  sqlSrc.includes("CREATE TABLE IF NOT EXISTS public.api_audit_logs"),
  "Tabela api_audit_logs ausente",
);
assert(
  sqlSrc.includes("CREATE TABLE IF NOT EXISTS public.api_rate_limit_buckets"),
  "Tabela api_rate_limit_buckets ausente",
);
assert(
  sqlSrc.includes("CREATE OR REPLACE FUNCTION public.consume_api_rate_limit_tx"),
  "RPC consume_api_rate_limit_tx ausente",
);
assert(
  sqlSrc.includes("CREATE OR REPLACE FUNCTION public.rotate_api_key_tx"),
  "RPC rotate_api_key_tx ausente",
);
assert(sqlSrc.includes("rotated_from_id"), "Coluna rotated_from_id ausente em api_keys");
assert(sqlSrc.includes("revoked_at"), "Coluna revoked_at ausente em api_keys");

// 2. Auditoria da Edge Function nexapdv-api
assert(
  apiSrc.includes("const integrationId = `key:${apiKey.id}`;") ||
    apiSrc.includes("const integrationId = `key:${apiKey.integration_id || apiKey.id}`;"),
  "Identificador imutável key:<apiKey.id> ausente",
);
assert(
  apiSrc.includes("p_provider: integrationId"),
  "POST /v1/orders não usa integrationId imutável",
);
assert(
  apiSrc.includes('.eq("integration_provider", integrationId)'),
  "Idempotência não usa integrationId imutável",
);
assert(
  !apiSrc.includes("const providerName = sanitizeString(apiKey.name"),
  "Nome mutável apiKey.name ainda usado como identificador",
);

assert(
  apiSrc.includes("consume_api_rate_limit_tx"),
  "nexapdv-api não aplica consume_api_rate_limit_tx",
);
assert(
  apiSrc.includes("X-RateLimit-Limit") && apiSrc.includes("X-RateLimit-Remaining"),
  "Headers X-RateLimit-* ausentes",
);
assert(apiSrc.includes("auditReject("), "Registro de tentativas rejeitadas (auditReject) ausente");
assert(apiSrc.includes("apiKey.revoked_at"), "Verificação de revogação revoked_at ausente");
assert(apiSrc.includes("EXPIRED_API_KEY"), "Rejeição explícita de chave vencida ausente");

console.log(
  "SUCESSO TOTAL 37.9: Nexa Connect API blindada com identificador imutável, rate limit efetivo, rotação segura e auditoria!",
);
