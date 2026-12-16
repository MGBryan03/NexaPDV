import { createClient } from "npm:@supabase/supabase-js@2";
import {
  buildCorsHeaders,
  checkRateLimit,
  getClientIp,
  isNexaSuperadminActor,
  logSecurityEvent,
  readBoundedText,
  registerFailedAttempt,
  sanitizeString,
} from "../_shared/security.ts";

const HARD_MAX_OFFLINE_RISK_HOURS = 24;
const DEFAULT_KEY_ID = "nexa-offline-p256-v1";
const ALLOWED_METHODS = "POST, OPTIONS";
const ALLOWED_HEADERS = "authorization, x-client-info, apikey, content-type";

function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function canonicalPayloadString(payload: Record<string, unknown>): string {
  const sortValue = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sortValue);
    if (v && typeof v === "object") {
      const sorted: Record<string, unknown> = {};
      for (const k of Object.keys(v as Record<string, unknown>).sort()) {
        sorted[k] = sortValue((v as Record<string, unknown>)[k]);
      }
      return sorted;
    }
    return v;
  };
  return JSON.stringify(sortValue(payload));
}

async function getOrCreateSigningKey(supabase: ReturnType<typeof createClient>) {
  const { data: existing } = await supabase
    .schema("private_security")
    .from("offline_signing_keys")
    .select("kid, private_jwk, public_jwk")
    .eq("active", true)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing?.private_jwk && existing?.public_jwk) {
    return {
      kid: String(existing.kid),
      privateJwk: existing.private_jwk as JsonWebKey,
      publicJwk: existing.public_jwk as JsonWebKey,
    };
  }

  const keyPair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const privateJwk = await crypto.subtle.exportKey("jwk", keyPair.privateKey);
  const publicJwk = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
  const kid = `${DEFAULT_KEY_ID}-${Date.now()}`;

  const { error: keyInsertError } = await supabase
    .schema("private_security")
    .from("offline_signing_keys")
    .insert({
      kid,
      private_jwk: privateJwk,
      public_jwk: publicJwk,
      active: true,
    });
  if (keyInsertError) {
    throw new Error("Falha ao persistir chave de assinatura offline; autorização não emitida.");
  }

  const { error: verifyKeyError } = await supabase.from("offline_verification_keys").upsert({
    kid,
    public_jwk: publicJwk,
    active: true,
  });
  if (verifyKeyError) {
    throw new Error("Falha ao persistir chave de verificação offline; autorização não emitida.");
  }

  return { kid, privateJwk, publicJwk };
}

Deno.serve(async (req: Request) => {
  const corsHeaders = buildCorsHeaders(req, ALLOWED_METHODS, ALLOWED_HEADERS);
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, ...extra, "Content-Type": "application/json" },
    });

  if (req.method !== "POST") {
    return json({ error: "Método não permitido." }, 405);
  }

  const clientIp = getClientIp(req);
  const ipRate = checkRateLimit(`offline-auth:ip:${clientIp}`, 30);
  if (!ipRate.allowed) {
    return json({ error: "Muitas solicitações. Aguarde." }, 429, {
      "Retry-After": String(ipRate.retryAfterSec),
    });
  }

  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) {
    return json({ error: "Token de sessão ausente." }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) {
    const lock = registerFailedAttempt(`offline-auth:fail:${clientIp}`);
    return json(
      { error: "Sessão inválida ou expirada." },
      lock.locked ? 429 : 401,
      lock.locked ? { "Retry-After": String(lock.retryAfterSec) } : {},
    );
  }
  const actorUserId = userData.user.id;

  const bounded = await readBoundedText(req, 8192);
  if (!bounded.ok) return json({ error: bounded.error }, bounded.status);

  let body: Record<string, unknown> = {};
  try {
    body = bounded.text ? (JSON.parse(bounded.text) as Record<string, unknown>) : {};
  } catch {
    return json({ error: "JSON inválido." }, 400);
  }

  const terminalId = sanitizeString(body.terminal_id, 64);
  if (!terminalId || terminalId.length < 4) {
    return json({ error: "terminal_id obrigatório para emissão da autorização offline." }, 400);
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: profile } = await supabase
    .from("user_profiles")
    .select("id, company_id, role, role_id, status")
    .eq("id", actorUserId)
    .maybeSingle();

  if (!profile || profile.status !== "ativo" || !profile.company_id) {
    logSecurityEvent("nexapdv-offline-auth", "inactive_or_unlinked_user", { userId: actorUserId });
    return json({ error: "Usuário sem vínculo ativo com estabelecimento." }, 403);
  }
  const companyId = String(profile.company_id);

  // Superadmin Nexa legítimo (ator JWT confirmado no banco): offline sem
  // restrição de licença, canal pilot ou flag do módulo. Os tetos de
  // risco (horas/vendas/valores) continuam valendo para todos.
  const isSuperadminActor = await isNexaSuperadminActor(supabase, actorUserId);

  const { data: licenseState, error: licenseError } = await supabase.rpc(
    "get_company_license_state",
    { _company_id: companyId },
  );
  // Auditoria v1.20.0 4.2 fail-closed: configuração indisponível bloqueia
  // nova autorização (autorização existente válida e venda pendente são
  // preservadas no terminal para reconciliação).
  if (!isSuperadminActor && (licenseError || !licenseState?.can_write_operations)) {
    return json(
      { error: "Licença da empresa vencida ou suspensa. Autorização offline não concedida." },
      403,
    );
  }

  const { data: comp, error: compError } = await supabase
    .from("companies")
    .select(
      "offline_enabled, offline_max_hours, offline_max_sales, release_channel, offline_authorized, enabled_modules",
    )
    .eq("id", companyId)
    .maybeSingle();

  // 4.2: offline só para piloto autorizado — canal pilot + módulo offline
  // habilitado + autorização explícita. offline_enabled (default true)
  // sozinho não autoriza; erro/ausência de configuração bloqueia.
  const enabledModules: string[] = Array.isArray(comp?.enabled_modules)
    ? comp.enabled_modules.map((m: unknown) => String(m).toLowerCase())
    : [];
  if (
    compError ||
    !comp ||
    (!isSuperadminActor &&
      (comp.offline_enabled === false ||
        comp.release_channel !== "pilot" ||
        comp.offline_authorized !== true ||
        !enabledModules.includes("offline")))
  ) {
    logSecurityEvent("nexapdv-offline-auth", "offline_not_authorized", {
      companyId,
      channel: comp?.release_channel ?? null,
    });
    return json(
      {
        error:
          "Modo offline restrito a empresas piloto autorizadas. Autorização não concedida para este estabelecimento.",
      },
      403,
    );
  }
  // Política única também no banco (company_feature_enabled). A chamada
  // é service_role (sem ator), então o superadmin é reconhecido pelo
  // ator JWT acima, não por esta RPC.
  if (!isSuperadminActor) {
    const { data: featureEnabled, error: featureError } = await supabase.rpc(
      "company_feature_enabled",
      { p_company_id: companyId, p_feature: "offline" },
    );
    if (featureError || featureEnabled !== true) {
      return json({ error: "Modo offline não habilitado para este estabelecimento." }, 403);
    }
  }

  let roleSlug = sanitizeString(profile.role || "operador", 48);
  let canSell = Boolean(
    isSuperadminActor || ["proprietario", "gerente", "caixa", "vendedor"].includes(roleSlug),
  );
  let canApplyDiscount = Boolean(
    isSuperadminActor || ["proprietario", "gerente"].includes(roleSlug),
  );
  let maxDiscountPercent =
    isSuperadminActor || roleSlug === "proprietario" ? 100 : roleSlug === "gerente" ? 20 : 5;
  let canViewCosts = Boolean(isSuperadminActor || ["proprietario", "gerente"].includes(roleSlug));

  if (profile.role_id) {
    const { data: roleRow } = await supabase
      .from("company_roles")
      .select("slug, can_sell, can_apply_discount, max_discount_percent, can_view_costs")
      .eq("id", profile.role_id)
      .eq("company_id", companyId)
      .maybeSingle();
    if (roleRow) {
      roleSlug = sanitizeString(roleRow.slug || roleSlug, 48);
      if (!isSuperadminActor) {
        canSell = Boolean(roleRow.can_sell);
        canApplyDiscount = Boolean(roleRow.can_apply_discount);
        maxDiscountPercent = Math.min(100, Math.max(0, Number(roleRow.max_discount_percent ?? 0)));
        canViewCosts = Boolean(roleRow.can_view_costs);
      }
    }
  }

  if (!canSell) {
    return json({ error: "Seu cargo não possui permissão de venda para operar PDV offline." }, 403);
  }

  const configuredHours = Math.max(
    1,
    Number(comp?.offline_max_hours ?? HARD_MAX_OFFLINE_RISK_HOURS),
  );
  const effectiveHours = Math.min(configuredHours, HARD_MAX_OFFLINE_RISK_HOURS);

  const nowMs = Date.now();
  let expiresAtMs = nowMs + effectiveHours * 3600 * 1000;
  if (!isSuperadminActor && licenseState?.grace_until) {
    const licLimitMs = Date.parse(String(licenseState.grace_until));
    if (Number.isFinite(licLimitMs) && licLimitMs < expiresAtMs) {
      expiresAtMs = licLimitMs;
    }
  }
  if (expiresAtMs <= nowMs + 60_000) {
    return json(
      { error: "Janela restante da licença insuficiente para emitir token offline." },
      403,
    );
  }

  const maxOfflineSales = Math.min(500, Math.max(1, Number(comp?.offline_max_sales ?? 200)));
  const topTier = isSuperadminActor || roleSlug === "proprietario" || roleSlug === "gerente";
  const maxSingleSaleAmount = topTier ? 50_000 : 5_000;
  const maxCumulativeOfflineAmount = topTier ? 250_000 : 25_000;

  const jti = crypto.randomUUID();
  const issuedAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(expiresAtMs).toISOString();
  const { kid, privateJwk, publicJwk } = await getOrCreateSigningKey(supabase);

  const payload = {
    v: 2,
    kid,
    jti,
    company_id: companyId,
    user_id: actorUserId,
    role_slug: roleSlug,
    terminal_id: terminalId,
    offline_enabled: true,
    permissions: {
      can_sell: canSell,
      can_apply_discount: canApplyDiscount,
      max_discount_percent: maxDiscountPercent,
      can_view_costs: canViewCosts,
      fiscal_contingency_allowed: Boolean(licenseState?.fiscal_included),
    },
    limits: {
      max_offline_hours: Number(((expiresAtMs - nowMs) / 3600_000).toFixed(2)),
      hard_risk_cap_hours: HARD_MAX_OFFLINE_RISK_HOURS,
      max_offline_sales: maxOfflineSales,
      max_single_sale_amount: maxSingleSaleAmount,
      max_cumulative_offline_amount: maxCumulativeOfflineAmount,
      reserved_stock_buffer: 2,
    },
    issued_at: issuedAt,
    expires_at: expiresAt,
  };

  const signingKey = await crypto.subtle.importKey(
    "jwk",
    privateJwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const encodedPayload = new TextEncoder().encode(canonicalPayloadString(payload));
  const rawSig = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    signingKey,
    encodedPayload,
  );
  const signature = toBase64Url(new Uint8Array(rawSig));

  // Revisão 3 §6.3: emissão transacional no banco — registrar a nova
  // autorização, superseder as anteriores do terminal (venda pendente
  // legítima anterior reconcilia; venda nova com a antiga bloqueia) e
  // provisionar o terminal na MESMA transação. Erro ao persistir =
  // autorização NÃO emitida como válida (nada é retornado ao cliente).
  const { error: issueError } = await supabase.rpc("issue_offline_authorization", {
    p_jti: jti,
    p_company_id: companyId,
    p_user_id: actorUserId,
    p_terminal_id: terminalId,
    p_key_id: kid,
    p_permissions: payload.permissions,
    p_limits: payload.limits,
    p_issued_at: issuedAt,
    p_expires_at: expiresAt,
    p_signature: signature,
  });
  if (issueError) {
    logSecurityEvent("nexapdv-offline-auth", "issue_persist_failed", { companyId });
    return json(
      { error: "Falha ao registrar a autorização offline no servidor; autorização não emitida." },
      500,
    );
  }

  return json({
    ok: true,
    token: { payload, signature },
    public_key: { kid, jwk: publicJwk },
  });
});
