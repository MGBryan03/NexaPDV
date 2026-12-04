import { serve } from "https://deno.land";
import { createClient } from "https://esm.sh";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-idempotency-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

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

/**
 * Adaptador real de provedor fiscal.
 * Requer URL e Token homologados nos Secrets do Supabase (ex.: FISCAL_PROVIDER_FOCUS_NFE_URL / TOKEN).
 * Nunca fabrica protocolos locais nem XMLs simulados.
 */
async function dispatchToRealFiscalProvider(params: {
  providerCode: string;
  environment: string;
  endpointPath: string;
  payload: Record<string, unknown>;
}): Promise<FiscalProviderResponse> {
  const prefix = `FISCAL_PROVIDER_${params.providerCode.toUpperCase()}`;
  const baseUrl =
    Deno.env.get(`${prefix}_${params.environment.toUpperCase()}_URL`) ||
    Deno.env.get(`${prefix}_URL`);
  const apiToken =
    Deno.env.get(`${prefix}_${params.environment.toUpperCase()}_TOKEN`) ||
    Deno.env.get(`${prefix}_TOKEN`);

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
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        status: res.status >= 500 ? "comm_error" : "rejected",
        sefaz_code: String(data.codigo || res.status),
        sefaz_message: String(data.mensagem || data.error || "Rejeição retornada pelo provedor fiscal"),
        raw: data,
      };
    }

    return {
      status:
        data.status === "autorizado" || data.status === "authorized" ? "authorized" : "processing",
      access_key: data.chave_nfe || data.access_key,
      protocol_number: data.protocolo || data.protocol_number,
      xml_content: data.xml || data.xml_authorized,
      sefaz_code: String(data.codigo_sefaz || "100"),
      sefaz_message: String(data.mensagem_sefaz || "Processado pelo provedor fiscal"),
      provider_doc_id: String(data.ref || data.id || ""),
      raw: data,
    };
  } catch (err) {
    return {
      status: "comm_error",
      sefaz_code: "NETWORK_TIMEOUT",
      sefaz_message: err instanceof Error ? err.message : "Falha de comunicação com o provedor fiscal",
    };
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const authHeader = req.headers.get("Authorization") || "";

  if (!authHeader.startsWith("Bearer ")) {
    return json({ error: "Autenticação JWT obrigatória para operações fiscais." }, 401);
  }

  const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY") ?? "", {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user) {
    return json({ error: "Sessão inválida ou expirada." }, 401);
  }
  const actorUserId = userData.user.id;

  const supabase = createClient(supabaseUrl, serviceKey);
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");
  const companyId = String(body.company_id || "");

  if (!companyId) return json({ error: "company_id obrigatório" }, 400);

  const { data: membership } = await supabase
    .from("user_profiles")
    .select("id, role, role_id, status, is_superadmin")
    .eq("company_id", companyId)
    .eq("id", actorUserId)
    .maybeSingle();

  let hasRoleFiscalPerm = false;
  if (membership?.role_id) {
    const { data: customRole } = await supabase
      .from("company_roles")
      .select("permissions")
      .eq("id", membership.role_id)
      .maybeSingle();
    hasRoleFiscalPerm = Boolean((customRole?.permissions as Record<string, unknown> | null)?.fiscal);
  }

  const hasFiscalPerm =
    membership?.status === "ativo" &&
    (Boolean(membership?.is_superadmin) ||
      ["owner", "admin", "manager"].includes(membership.role) ||
      hasRoleFiscalPerm);

  if (!hasFiscalPerm) {
    return json({ error: "Acesso negado: operador sem permissão fiscal neste estabelecimento." }, 403);
  }
  // 1. EMISSÃO REAL DE NFC-e (65) OU NF-e (55) — Sem geração local/simulada
  if (action === "issue") {
    const docModel = body.doc_model === "55" ? "55" : "65";
    const items = Array.isArray(body.items) ? body.items : [];
    const totalAmount = Number(body.total_amount || 0);

    if (items.length === 0 || totalAmount <= 0) {
      return json({ error: "Informe ao menos 1 item com valor maior que zero." }, 400);
    }

    const idempotencyKey =
      (req.headers.get("x-idempotency-key") || "").trim() ||
      (body.sale_id ? `sale:${body.sale_id}:${docModel}` : `manual:${crypto.randomUUID()}`);

    const { data: prep, error: prepErr } = await supabase.rpc("prepare_fiscal_document_tx", {
      p_company_id: companyId,
      p_actor_user_id: actorUserId,
      p_doc_model: docModel,
      p_idempotency_key: idempotencyKey,
      p_sale_id: body.sale_id || null,
      p_customer_document: body.customer_document || null,
      p_customer_name: body.customer_name || null,
      p_total_amount: totalAmount,
    });

    if (prepErr) {
      return json({ error: prepErr.message, code: "FISCAL_PRECONDITION_FAILED" }, 422);
    }

    if (prep?.idempotent_replay) {
      return json({ ok: true, idempotent_replay: true, document: prep }, 200);
    }

    const providerResult = await dispatchToRealFiscalProvider({
      providerCode: prep.provider_code,
      environment: prep.environment,
      endpointPath: docModel === "55" ? "/v2/nfe" : "/v2/nfce",
      payload: {
        ref: prep.document_id,
        series: prep.series,
        number: prep.doc_number,
        customer_document: body.customer_document,
        customer_name: body.customer_name,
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

  // 2. CONSULTA DE SITUAÇÃO REAL NO PROVEDOR (após timeout ou processamento assíncrono)
  if (action === "query") {
    const docId = String(body.document_id || "");
    const { data: doc } = await supabase
      .from("fiscal_documents")
      .select("*")
      .eq("id", docId)
      .eq("company_id", companyId)
      .maybeSingle();

    if (!doc) return json({ error: "Documento fiscal não encontrado." }, 404);

    const queryRes = await dispatchToRealFiscalProvider({
      providerCode: doc.provider_code,
      environment: doc.environment,
      endpointPath: `/v2/consulta/${doc.provider_document_id || doc.id}`,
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
      .single();
    return json({ ok: true, document: refreshed });
  }

  // 3. CANCELAMENTO FISCAL REAL (EVENTO 110111 — Sem protocolo local fictício)
  if (action === "cancel") {
    const docId = String(body.document_id || "");
    const reason = String(body.reason || "").trim();
    if (reason.length < 15) {
      return json({ error: "Justificativa de cancelamento deve ter no mínimo 15 caracteres (regra SEFAZ)." }, 400);
    }

    const { data: doc } = await supabase
      .from("fiscal_documents")
      .select("*")
      .eq("id", docId)
      .eq("company_id", companyId)
      .maybeSingle();

    if (!doc) return json({ error: "Documento fiscal não encontrado." }, 404);
    if (doc.status !== "authorized" || !doc.verified_by_sefaz) {
      return json({ error: "Apenas documentos efetivamente autorizados pela SEFAZ podem ser cancelados." }, 400);
    }

    await supabase
      .from("fiscal_documents")
      .update({ status: "cancel_requested", updated_at: new Date().toISOString() })
      .eq("id", doc.id);

    const cancelRes = await dispatchToRealFiscalProvider({
      providerCode: doc.provider_code,
      environment: doc.environment,
      endpointPath: `/v2/cancelamento/${doc.provider_document_id || doc.id}`,
      payload: { access_key: doc.access_key, justification: reason },
    });

    if (cancelRes.status !== "cancelled" && cancelRes.status !== "authorized") {
      await supabase
        .from("fiscal_documents")
        .update({ status: "authorized", rejection_message: cancelRes.sefaz_message })
        .eq("id", doc.id);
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
      .single();
    return json({ ok: true, document: updated });
  }

  return json({ error: "Ação fiscal inválida (use issue, query ou cancel)." }, 400);
});