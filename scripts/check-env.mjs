#!/usr/bin/env node
/** Auditoria v1.20.0 §4.7 — fail-fast de ambiente no build/publicação. */
const appEnv = (process.env.VITE_APP_ENV || "").toLowerCase();
if (appEnv === "production" || appEnv === "prod" || appEnv === "staging" || appEnv === "homolog") {
  const url = (process.env.VITE_SUPABASE_URL || "").trim();
  const key = (process.env.VITE_SUPABASE_ANON_KEY || "").trim();
  const problems = [];
  let parsed = null;
  try {
    parsed = new URL(url);
  } catch {
    problems.push("VITE_SUPABASE_URL ausente ou inválida");
  }
  if (parsed && parsed.protocol !== "https:") problems.push("VITE_SUPABASE_URL deve ser https");
  if (parsed && (parsed.hostname === "supabase.co" || parsed.hostname.includes("SEU_PROJETO")))
    problems.push("VITE_SUPABASE_URL ainda é placeholder");
  if (!key || key === "placeholder-anon-key" || key.includes("SUA_CHAVE"))
    problems.push("VITE_SUPABASE_ANON_KEY ausente ou placeholder");
  if (problems.length) {
    console.error(`[env] Build bloqueado para ${appEnv}: ${problems.join("; ")} (auditoria §4.7).`);
    process.exit(1);
  }
}
console.log(`[env] ok (${appEnv || "development"})`);
