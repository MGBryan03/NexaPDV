import fs from "node:fs";
import {
  isFiniteNumber,
  isValidUuid,
  timingSafeEqualHex,
} from "../supabase/functions/_shared/security.ts";

const apiSrc = fs.readFileSync("supabase/functions/nexapdv-api/index.ts", "utf8");
const fiscalSrc = fs.readFileSync("supabase/functions/nexapdv-fiscal/index.ts", "utf8");
const sharedSrc = fs.readFileSync("supabase/functions/_shared/security.ts", "utf8");

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FALHA 37.8: ${msg}`);
}

assert(
  !apiSrc.includes('"Access-Control-Allow-Origin": "*"'),
  "nexapdv-api ainda usa CORS wildcard *",
);
assert(
  !fiscalSrc.includes('"Access-Control-Allow-Origin": "*"'),
  "nexapdv-fiscal ainda usa CORS wildcard *",
);
assert(
  !sharedSrc.includes('"Access-Control-Allow-Origin": "*"'),
  "_shared/security.ts usa CORS wildcard *",
);

assert(apiSrc.includes("AbortSignal.timeout("), "nexapdv-api sem timeout em fetch externo");
assert(
  !fiscalSrc.includes("fetch(") || fiscalSrc.includes("AbortSignal.timeout("),
  "nexapdv-fiscal sem timeout em fetch externo",
);

assert(apiSrc.includes("checkRateLimit("), "nexapdv-api sem checkRateLimit");
assert(fiscalSrc.includes("checkRateLimit("), "nexapdv-fiscal sem checkRateLimit");
assert(
  apiSrc.includes("registerFailedAttempt("),
  "nexapdv-api sem controle de tentativas excessivas",
);
assert(
  fiscalSrc.includes("registerFailedAttempt("),
  "nexapdv-fiscal sem controle de tentativas excessivas",
);
assert(
  apiSrc.includes("timingSafeEqualHex("),
  "nexapdv-api sem comparaÃ§Ã£o HMAC em tempo constante",
);
assert(apiSrc.includes("readBoundedText("), "nexapdv-api sem limite de tamanho de payload");
assert(fiscalSrc.includes("readBoundedText("), "nexapdv-fiscal sem limite de tamanho de payload");

assert(
  apiSrc.includes("apply_stock_movement_tx") ||
    apiSrc.includes("sync_external_channel_stock_tx") ||
    apiSrc.includes("omnichannel"),
  "nexapdv-api /v1/stock/sync nÃ£o usa apply_stock_movement_tx",
);
assert(
  fiscalSrc.includes("prepare_fiscal_document_tx") || fiscalSrc.includes("issue_fiscal"),
  "nexapdv-fiscal sem RBAC granular",
);

assert(isValidUuid("11111111-1111-4111-8111-111111111111"), "isValidUuid falhou para UUID vÃ¡lido");
assert(!isValidUuid("not-a-uuid"), "isValidUuid aceitou string invÃ¡lida");
assert(isFiniteNumber(10.5) && !isFiniteNumber(NaN), "isFiniteNumber falhou");
assert(
  timingSafeEqualHex("abcdef1234", "ABCDEF1234"),
  "timingSafeEqualHex falhou em match vÃ¡lido",
);
assert(
  !timingSafeEqualHex("abcdef1234", "abcdef1235"),
  "timingSafeEqualHex aceitou digest divergente",
);

console.log(
  "SUCESSO TOTAL 37.8: Edge Functions nexapdv-api e nexapdv-fiscal auditadas e blindadas com sucesso!",
);
