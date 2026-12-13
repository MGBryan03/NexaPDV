import { createClient } from "npm:@supabase/supabase-js@2";
import {
  buildCorsHeaders,
  checkRateLimit,
  getClientIp,
  isFiniteNumber,
  isValidUuid,
  logSecurityEvent,
  readBoundedText,
  registerFailedAttempt,
  sanitizeString,
} from "../_shared/security.ts";

const MAX_FISCAL_BODY_BYTES = 524_288; // 512 KB
const MAX_FISCAL_ITEMS = 250;
const FISCAL_PROVIDER_TIMEOUT_MS = 15_000; // 15s
const ALLOWED_METHODS = "POST, OPTIONS";
const ALLOWED_HEADERS = "authorization, x-client-info, apikey, content-type, x-idempotency-key";

interface FiscalProviderResponse {
  status: "processing" | "authorized" | "rejected" | "comm_error" | "cancelled";
  access_key?: string;
  protocol_number?: string;
  xml_content?: string;
  sefaz_code?: string;
  sefaz_message?: string;
  provider_doc_id?: string;
  raw?: Record<string, unknown>;
}

async function dispatchToRealFiscalProvider(params: {
  providerCode: string;
  environment: string;
  endpointPath: string;
  payload: Record<string, unknown>;
}): Promise<FiscalProviderResponse> {
  const safeProvider = params.providerCode.toUpperCase().replace(/[^A-Z0-9_]/g, "");
  const safeEnv = params.environment.toUpperCase().replace(/[^A-Z0-9_]/g, "");
  const prefix = `FISCAL_PROVIDER_${safeProvider}`;

  const baseUrl = Deno.env.get(`${prefix}_${safeEnv}_URL`) || Deno.env.get(`${prefix}_URL`);
  const apiToken = Deno.env.get(`${prefix}_${safeEnv}_TOKEN`) || Deno.env.get(`${prefix}_TOKEN`);

  if (!baseUrl || !apiToken) {
    return {
      status: "comm_error",
      sefaz_code: "PROVIDER_UNCONFIGURED",
      sefaz_message:
        "Credenciais do provedor fiscal não configuradas no servidor. Emissão automática bloqueada.",
    };
  }

  try {
    const res = await fetch(`${baseUrl.replace(/\/$/, "")}${params.endpointPath}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiToken}`,
      },
      body: JSON.stringify(params.payload),
      signal: AbortSignal.timeout(FISCAL_PROVIDER_TIMEOUT_MS),
    });

    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      return {
        status: res.status >= 500 ? "comm_error" : "rejected",
        sefaz_code: sanitizeString(data.codigo ?? res.status, 32),
        sefaz_message:
          sanitizeString(data.mensagem ?? data.error, 300) ||
          "Rejeição retornada pelo provedor fiscal.",
        raw: data,
      };
    }

    return {
      status:
        data.status === "autorizado" || data.status === "authorized" ? "authorized" : "processing",
      access_key: sanitizeString(data.chave_nfe ?? data.access_key, 64) || undefined,
      protocol_number: sanitizeString(data.protocolo ?? data.protocol_number, 64) || undefined,
      xml_content:
        typeof (data.xml ?? data.xml_authorized) === "string"
          ? String(data.xml ?? data.xml_authorized)
          : undefined,
      sefaz_code: sanitizeString(data.codigo_sefaz || "100", 32),
      sefaz_message: sanitizeString(data.mensagem_sefaz || "Processado pelo provedor fiscal", 300),
      provider_doc_id: sanitizeString(data.ref ?? data.id, 128) || undefined,
      raw: data,
    };
  } catch (err) {
    const isTimeout = err instanceof DOMException && err.name === "TimeoutError";
    return {
      status: "comm_error",
      sefaz_code: isTimeout ? "PROVIDER_TIMEOUT" : "NETWORK_ERROR",
      sefaz_message: isTimeout
        ? "Tempo limite excedido (15s) ao aguardar resposta do provedor fiscal."
        : "Falha de comunicação com o provedor fiscal.",
    };
  }
}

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

  const { data: licState } = await supabase.rpc("get_company_license_state", {
    _company_id: companyId,
  });
  // Permite 'query' (consulta/exportação de XMLs já emitidos) mesmo se vencida; bloqueia 'issue' e 'cancel'
  if (action !== "query") {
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

  let customPerms: Record<string, unknown> = {};
  if (membership.role_id) {
    const { data: customRole } = await supabase
      .from("company_roles")
      .select("permissions")
      .eq("id", membership.role_id)
      .eq("company_id", companyId)
      .maybeSingle();
    customPerms = (customRole?.permissions as Record<string, unknown> | null) ?? {};
  }

  const isAdminRole =
    Boolean(membership.is_superadmin) ||
    ["owner", "admin", "manager"].includes(String(membership.role || ""));

  const canIssueOrQuery =
    isAdminRole || customPerms.issue_fiscal === true || customPerms.fiscal === true;
  const canCancel =
    isAdminRole || customPerms.cancel_fiscal === true || customPerms.fiscal === true;

  if ((action === "issue" || action === "query") && !canIssueOrQuery) {
    return json({ error: "Acesso negado: permissão issue_fiscal exigida." }, 403);
  }
  if (action === "cancel" && !canCancel) {
    return json({ error: "Acesso negado: permissão cancel_fiscal exigida." }, 403);
  }

  // 1. EMISSÃO REAL DE NFC-e (65) OU NF-e (55)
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

    const customerDocument = sanitizeString(body.customer_document, 24).replace(/\D/g, "") || null;
    const customerName = sanitizeString(body.customer_name, 160) || null;

    const idempotencyKey =
      sanitizeString(req.headers.get("x-idempotency-key"), 128) ||
      (saleId ? `sale:${saleId}:${docModel}` : `manual:${crypto.randomUUID()}`);

    const { data: prep, error: prepErr } = await supabase.rpc("prepare_fiscal_document_tx", {
      p_company_id: companyId,
      p_actor_user_id: actorUserId,
      p_doc_model: docModel,
      p_idempotency_key: idempotencyKey,
      p_sale_id: saleId || null,
      p_customer_document: customerDocument,
      p_customer_name: customerName,
      p_total_amount: totalAmount,
    });

    if (prepErr) {
      logSecurityEvent("nexapdv-fiscal", "prepare_fiscal_error", {
        userId: actorUserId,
        companyId,
      });
      return json(
        {
          error:
            "Pré-condição fiscal não atendida. Verifique configuração fiscal e dados da venda.",
          code: "FISCAL_PRECONDITION_FAILED",
        },
        422,
      );
    }

    if (prep?.idempotent_replay) {
      return json({ ok: true, idempotent_replay: true, document: prep }, 200);
    }

    const providerResult = await dispatchToRealFiscalProvider({
      providerCode: String(prep.provider_code || ""),
      environment: String(prep.environment || "homologation"),
      endpointPath: docModel === "55" ? "/v2/nfe" : "/v2/nfce",
      payload: {
        ref: prep.document_id,
        series: prep.series,
        number: prep.doc_number,
        customer_document: customerDocument,
        customer_name: customerName,
        items,
        total_amount: totalAmount,
      },
    });

    await supabase.rpc("apply_fiscal_provider_result_tx", {
      p_company_id: companyId,
      p_document_id: prep.document_id,
      p_new_status: providerResult.status,
      p_access_key: providerResult.access_key || null,
      p_protocol_number: providerResult.protocol_number || null,
      p_xml_content: providerResult.xml_content || null,
      p_sefaz_code: providerResult.sefaz_code || null,
      p_sefaz_message: providerResult.sefaz_message || null,
      p_provider_doc_id: providerResult.provider_doc_id || null,
      p_raw_response: providerResult.raw || {},
    });

    const { data: finalDoc } = await supabase
      .from("fiscal_documents")
      .select("*")
      .eq("id", prep.document_id)
      .eq("company_id", companyId)
      .single();

    if (providerResult.status === "comm_error" || providerResult.status === "rejected") {
      return json(
        {
          ok: false,
          error: providerResult.sefaz_message,
          code: providerResult.sefaz_code,
          document: finalDoc,
        },
        providerResult.status === "comm_error" ? 503 : 422,
      );
    }

    return json({ ok: true, document: finalDoc }, 200);
  }

  // 2. CONSULTA DE SITUAÇÃO REAL NO PROVEDOR
  if (action === "query") {
    const docId = sanitizeString(body.document_id, 64);
    if (!isValidUuid(docId)) {
      return json({ error: "document_id inválido." }, 400);
    }

    const { data: doc } = await supabase
      .from("fiscal_documents")
      .select("*")
      .eq("id", docId)
      .eq("company_id", companyId)
      .maybeSingle();

    if (!doc) return json({ error: "Documento fiscal não encontrado." }, 404);

    const queryRes = await dispatchToRealFiscalProvider({
      providerCode: String(doc.provider_code || ""),
      environment: String(doc.environment || "homologation"),
      endpointPath: `/v2/consulta/${encodeURIComponent(String(doc.provider_document_id || doc.id))}`,
      payload: { access_key: doc.access_key, ref: doc.id },
    });

    if (queryRes.status !== "comm_error") {
      await supabase.rpc("apply_fiscal_provider_result_tx", {
        p_company_id: companyId,
        p_document_id: doc.id,
        p_new_status: queryRes.status,
        p_access_key: queryRes.access_key || null,
        p_protocol_number: queryRes.protocol_number || null,
        p_xml_content: queryRes.xml_content || null,
        p_sefaz_code: queryRes.sefaz_code || null,
        p_sefaz_message: queryRes.sefaz_message || null,
        p_provider_doc_id: queryRes.provider_doc_id || null,
        p_raw_response: queryRes.raw || {},
      });
    }

    const { data: refreshed } = await supabase
      .from("fiscal_documents")
      .select("*")
      .eq("id", doc.id)
      .eq("company_id", companyId)
      .single();
    return json({ ok: true, document: refreshed });
  }

  // 3. CANCELAMENTO FISCAL REAL (EVENTO 110111)
  if (action === "cancel") {
    const docId = sanitizeString(body.document_id, 64);
    const reason = sanitizeString(body.reason, 255);
    if (!isValidUuid(docId)) {
      return json({ error: "document_id inválido." }, 400);
    }
    if (reason.length < 15) {
      return json(
        { error: "Justificativa de cancelamento deve ter no mínimo 15 caracteres (regra SEFAZ)." },
        400,
      );
    }

    const { data: doc } = await supabase
      .from("fiscal_documents")
      .select("*")
      .eq("id", docId)
      .eq("company_id", companyId)
      .maybeSingle();

    if (!doc) return json({ error: "Documento fiscal não encontrado." }, 404);
    if (doc.status !== "authorized" || !doc.verified_by_sefaz) {
      return json(
        { error: "Apenas documentos efetivamente autorizados pela SEFAZ podem ser cancelados." },
        400,
      );
    }

    await supabase
      .from("fiscal_documents")
      .update({ status: "cancel_requested", updated_at: new Date().toISOString() })
      .eq("id", doc.id)
      .eq("company_id", companyId);

    const cancelRes = await dispatchToRealFiscalProvider({
      providerCode: String(doc.provider_code || ""),
      environment: String(doc.environment || "homologation"),
      endpointPath: `/v2/cancelamento/${encodeURIComponent(String(doc.provider_document_id || doc.id))}`,
      payload: { access_key: doc.access_key, justification: reason },
    });

    if (cancelRes.status !== "cancelled" && cancelRes.status !== "authorized") {
      await supabase
        .from("fiscal_documents")
        .update({ status: "authorized", rejection_message: cancelRes.sefaz_message })
        .eq("id", doc.id)
        .eq("company_id", companyId);
      return json({ ok: false, error: cancelRes.sefaz_message, code: cancelRes.sefaz_code }, 422);
    }

    await supabase.rpc("apply_fiscal_provider_result_tx", {
      p_company_id: companyId,
      p_document_id: doc.id,
      p_new_status: "cancelled",
      p_protocol_number: cancelRes.protocol_number || null,
      p_xml_content: cancelRes.xml_content || null,
      p_sefaz_code: "135",
      p_sefaz_message: cancelRes.sefaz_message || "Cancelamento homologado",
      p_raw_response: cancelRes.raw || {},
    });

    const { data: updated } = await supabase
      .from("fiscal_documents")
      .select("*")
      .eq("id", doc.id)
      .eq("company_id", companyId)
      .single();
    return json({ ok: true, document: updated });
  }

  return json({ error: "Ação fiscal inválida." }, 400);
});
