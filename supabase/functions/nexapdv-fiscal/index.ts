import { createClient } from "npm:@supabase/supabase-js@2";
import {
  buildCorsHeaders,
  checkRateLimit,
  getClientIp,
  isFiniteNumber,
  isNexaSuperadminActor,
  isValidUuid,
  logSecurityEvent,
  readBoundedText,
  registerFailedAttempt,
  sanitizeString,
} from "../_shared/security.ts";

const MAX_FISCAL_BODY_BYTES = 524_288; // 512 KB
const MAX_FISCAL_ITEMS = 250;
const ALLOWED_METHODS = "POST, OPTIONS";
const ALLOWED_HEADERS = "authorization, x-client-info, apikey, content-type, x-idempotency-key";

// 38.19 — Registro de adaptadores reais de provedor fiscal.
// VAZIO de propósito: nenhum provedor foi contratado/homologado ainda.
// Sem adaptador registrado aqui E fiscal_providers.adapter_registered
// no banco, toda ação fiscal é bloqueada explicitamente — sem chamar
// endpoint genérico inventado, sem reservar numeração, sem fabricar
// documento/chave/protocolo/XML. Ao contratar um provedor (escolha do
// Miguel), implementar o adaptador real neste registro, marcar
// adapter_registered via migration e homologar antes de habilitar.
const FISCAL_ADAPTER_REGISTRY: Readonly<Record<string, { displayName: string }>> = {};

Deno.serve(async (req) => {
  const { headers: corsHeaders, originAllowed } = buildCorsHeaders(
    req,
    ALLOWED_METHODS,
    ALLOWED_HEADERS,
  );

  const json = (data: unknown, status = 200, extraHeaders: Record<string, string> = {}) =>
    new Response(JSON.stringify(data), {
      status,
      headers: { ...corsHeaders, ...extraHeaders, "Content-Type": "application/json" },
    });

  if (req.method === "OPTIONS") {
    if (!originAllowed) {
      return new Response(null, { status: 403, headers: corsHeaders });
    }
    return new Response("ok", { headers: corsHeaders });
  }

  if (!originAllowed) {
    return json({ error: "Origem não autorizada para operações fiscais." }, 403);
  }

  if (req.method !== "POST") {
    return json({ error: "Método HTTP não permitido." }, 405);
  }

  const clientIp = getClientIp(req);
  const ipRate = checkRateLimit(`fiscal:ip:${clientIp}`, 60);
  if (!ipRate.allowed) {
    logSecurityEvent("nexapdv-fiscal", "ip_rate_limited", { ip: clientIp });
    return json({ error: "Muitas requisições fiscais. Aguarde antes de tentar novamente." }, 429, {
      "Retry-After": String(ipRate.retryAfterSec),
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return json({ error: "Serviço fiscal indisponível no momento." }, 503);
  }

  const authFailBucket = `fiscal:auth:fail:${clientIp}`;
  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ") || authHeader.length < 32) {
    const lock = registerFailedAttempt(authFailBucket);
    return json(
      { error: "Autenticação JWT obrigatória para operações fiscais." },
      lock.locked ? 429 : 401,
      lock.locked ? { "Retry-After": String(lock.retryAfterSec) } : {},
    );
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) {
    const lock = registerFailedAttempt(authFailBucket);
    logSecurityEvent("nexapdv-fiscal", "invalid_jwt", { ip: clientIp });
    return json(
      { error: "Sessão inválida ou expirada." },
      lock.locked ? 429 : 401,
      lock.locked ? { "Retry-After": String(lock.retryAfterSec) } : {},
    );
  }
  const actorUserId = userData.user.id;

  const userRate = checkRateLimit(`fiscal:user:${actorUserId}`, 30);
  if (!userRate.allowed) {
    logSecurityEvent("nexapdv-fiscal", "user_rate_limited", { userId: actorUserId });
    return json({ error: "Limite de operações fiscais por minuto excedido." }, 429, {
      "Retry-After": String(userRate.retryAfterSec),
    });
  }

  const bounded = await readBoundedText(req, MAX_FISCAL_BODY_BYTES);
  if (!bounded.ok) {
    return json({ error: bounded.error }, bounded.status);
  }

  let body: Record<string, unknown>;
  try {
    body = bounded.text ? (JSON.parse(bounded.text) as Record<string, unknown>) : {};
  } catch {
    return json({ error: "JSON inválido no corpo da requisição." }, 400);
  }

  const action = sanitizeString(body.action, 24);
  const companyId = sanitizeString(body.company_id, 64);

  if (!["issue", "query", "cancel"].includes(action)) {
    return json({ error: "Ação fiscal inválida (use issue, query ou cancel)." }, 400);
  }
  if (!isValidUuid(companyId)) {
    return json({ error: "company_id inválido ou ausente." }, 400);
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: membership } = await supabase
    .from("user_profiles")
    .select("id, company_id, role, role_id, status, is_superadmin")
    .eq("company_id", companyId)
    .eq("id", actorUserId)
    .maybeSingle();

  if (!membership || membership.status !== "ativo" || membership.company_id !== companyId) {
    logSecurityEvent("nexapdv-fiscal", "unauthorized_company_access", {
      userId: actorUserId,
      companyId,
    });
    return json(
      { error: "Acesso negado: usuário não vinculado ou inativo neste estabelecimento." },
      403,
    );
  }

  // Superadmin Nexa legítimo (ator JWT confirmado no banco) acessa/testa
  // o fiscal sem restrição de licença/plano/feature. Isso NÃO emite
  // documento real: sem adaptador/provedor/certificado homologados, o
  // bloqueio explícito de adaptador abaixo continua valendo para todos.
  const isSuperadminActor = await isNexaSuperadminActor(
    supabase,
    actorUserId,
    membership.is_superadmin,
  );

  const { data: licState } = await supabase.rpc("get_company_license_state", {
    _company_id: companyId,
  });
  // Permite 'query' (consulta/exportação de XMLs já emitidos) mesmo se vencida; bloqueia 'issue' e 'cancel'
  if (action !== "query" && !isSuperadminActor) {
    if (!licState?.can_write_operations) {
      logSecurityEvent("nexapdv-fiscal", "license_blocked_fiscal", {
        userId: actorUserId,
        companyId,
        status: licState?.effective_status,
      });
      return json(
        {
          error:
            "Licença vencida ou suspensa: emissão/cancelamento fiscal bloqueado. Consultas e exportação de XMLs continuam disponíveis.",
        },
        403,
      );
    }
    // Auditoria v1.20.0 4.1: fiscal não homologado negado para todos os
    // canais pela política única (company_feature_enabled), mesmo se o
    // plano um dia declarar fiscal_included. Consulta/exportação segue.
    const { data: fiscalEnabled, error: fiscalFeatureError } = await supabase.rpc(
      "company_feature_enabled",
      { p_company_id: companyId, p_feature: "nexa_fiscal" },
    );
    if (fiscalFeatureError || fiscalEnabled !== true) {
      logSecurityEvent("nexapdv-fiscal", "feature_fiscal_denied", {
        userId: actorUserId,
        companyId,
      });
      return json(
        {
          error:
            "Módulo fiscal ainda não homologado e desabilitado para todos os canais. Emissão/cancelamento bloqueados.",
        },
        403,
      );
    }
    if (!licState?.fiscal_included) {
      logSecurityEvent("nexapdv-fiscal", "plan_missing_fiscal", {
        userId: actorUserId,
        companyId,
        plan: licState?.plan_code,
      });
      return json(
        {
          error: `O módulo Fiscal não está incluído no plano contratado (${licState?.plan_name || "atual"}).`,
        },
        403,
      );
    }
  }

  let rolePerms = { can_sell: false, can_configure_company: false };
  if (membership.role_id) {
    const { data: customRole } = await supabase
      .from("company_roles")
      .select("can_sell, can_configure_company")
      .eq("id", membership.role_id)
      .eq("company_id", companyId)
      .maybeSingle();
    if (customRole) {
      rolePerms = {
        can_sell: Boolean(customRole.can_sell),
        can_configure_company: Boolean(customRole.can_configure_company),
      };
    }
  }

  const isAdminRole =
    isSuperadminActor ||
    ["owner", "proprietario", "admin", "gerente", "manager"].includes(
      String(membership.role || ""),
    );

  const canIssueOrQuery = isAdminRole || rolePerms.can_sell || rolePerms.can_configure_company;
  const canCancel = isAdminRole || rolePerms.can_configure_company;

  if ((action === "issue" || action === "query") && !canIssueOrQuery) {
    return json({ error: "Acesso negado: permissão de venda/configuração fiscal exigida." }, 403);
  }
  if (action === "cancel" && !canCancel) {
    return json({ error: "Acesso negado: permissão can_configure_company exigida." }, 403);
  }

  // Validação mínima da ação antes do bloqueio (erros de entrada são 400,
  // bloqueio de homologação é 503 explícito).
  if (action === "issue") {
    const docModel =
      body.doc_model === "55" ? "55" : body.doc_model === "65" || !body.doc_model ? "65" : "";
    if (!docModel) {
      return json({ error: "doc_model inválido (use 65 para NFC-e ou 55 para NF-e)." }, 400);
    }
    const items = Array.isArray(body.items) ? body.items : [];
    const totalAmount = Number(body.total_amount ?? NaN);
    if (items.length === 0 || items.length > MAX_FISCAL_ITEMS) {
      return json({ error: `Informe entre 1 e ${MAX_FISCAL_ITEMS} itens.` }, 400);
    }
    if (!isFiniteNumber(totalAmount) || totalAmount <= 0 || totalAmount > 10_000_000) {
      return json({ error: "Valor total fiscal inválido." }, 400);
    }
    const saleId = sanitizeString(body.sale_id, 64);
    if (saleId && !isValidUuid(saleId)) {
      return json({ error: "sale_id deve ser um UUID válido." }, 400);
    }
  }
  if (action === "query" || action === "cancel") {
    const docId = sanitizeString(body.document_id, 64);
    if (!isValidUuid(docId)) {
      return json({ error: "document_id inválido." }, 400);
    }
    if (action === "cancel" && sanitizeString(body.reason, 255).length < 15) {
      return json(
        { error: "Justificativa de cancelamento deve ter no mínimo 15 caracteres (regra SEFAZ)." },
        400,
      );
    }
  }

  // Bloqueio explícito (38.19): sem adaptador real registrado no código
  // e no banco, nenhuma ação fiscal prossegue. Não reserva numeração
  // (prepare_fiscal_document_tx nem é chamado), não altera status de
  // documento e não fabrica retorno de provedor/SEFAZ.
  const { data: fiscalSettings } = await supabase
    .from("fiscal_settings")
    .select("active_provider_code, fiscal_enabled")
    .eq("company_id", companyId)
    .maybeSingle();
  const providerCode = String(fiscalSettings?.active_provider_code || "disabled");
  const { data: fiscalProvider } =
    providerCode !== "disabled"
      ? await supabase
          .from("fiscal_providers")
          .select("provider_code, adapter_registered, homologation_verified, emission_enabled")
          .eq("company_id", companyId)
          .eq("provider_code", providerCode)
          .maybeSingle()
      : { data: null };

  const adapterInCode = providerCode in FISCAL_ADAPTER_REGISTRY;
  if (!adapterInCode || !fiscalProvider?.adapter_registered) {
    logSecurityEvent("nexapdv-fiscal", "fiscal_adapter_not_registered", {
      userId: actorUserId,
      companyId,
      providerCode,
      action,
    });
    return json(
      {
        ok: false,
        error:
          providerCode === "disabled"
            ? "Emissão fiscal bloqueada: nenhum provedor fiscal selecionado. " +
              "Contrate um provedor, registre o adaptador e homologue antes de emitir."
            : `Emissão fiscal bloqueada: adaptador do provedor "${providerCode}" ` +
              "não registrado/validado. Homologação com provedor real pendente; " +
              "nenhum documento foi gerado.",
        code: "FISCAL_ADAPTER_NOT_REGISTERED",
      },
      503,
    );
  }

  // Inalcançável enquanto o registro estiver vazio. Quando um adaptador
  // real for implementado, o fluxo é: prepare_fiscal_document_tx
  // (service_role + p_actor_user_id validado no banco) -> adaptador ->
  // apply_fiscal_provider_result_tx (transição validada), conferindo o
  // erro de cada RPC. Até lá, não existe caminho de emissão.
  return json(
    {
      ok: false,
      error: "Emissão fiscal bloqueada: adaptador indisponível.",
      code: "FISCAL_ADAPTER_NOT_REGISTERED",
    },
    503,
  );
});
