import { serve } from "https://deno.land";
import { createClient } from "https://esm.sh";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-api-key, x-idempotency-key",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function hmacSha256Hex(secret: string, payload: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function isSafeWebhookUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "0.0.0.0" ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host === "[::1]"
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
  );

  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/nexapdv-api/, "");

  // 1A. Webhook Autenticado de Confirmação PIX (Provedor de Pagamento Homologado)
  if (req.method === "POST" && path === "/v1/webhooks/pix-confirm") {
    const providerCode = (req.headers.get("x-payment-provider") || "").trim().toLowerCase();
    const signatureHeader = (req.headers.get("x-webhook-signature") || "").trim();
    const rawBody = await req.text();

    if (!providerCode || !signatureHeader) {
      return json({ error: "Autenticação do provedor ausente (x-payment-provider / x-webhook-signature)" }, 401);
    }

    const envSecret = Deno.env.get(`PIX_WEBHOOK_SECRET_${providerCode.toUpperCase()}`);
    if (!envSecret) {
      return json(
        {
          error: "Provedor Pix sem credenciais homologadas no servidor. Confirmação automática desabilitada.",
          code: "PROVIDER_NOT_CONFIGURED",
        },
        503,
      );
    }

    const expectedSig = await hmacSha256Hex(envSecret, rawBody);
    const receivedSig = signatureHeader.replace(/^sha256=/i, "");
    if (receivedSig !== expectedSig) {
      await supabase.from("payment_webhook_events").insert({
        scope: "tenant_payment",
        provider_code: providerCode,
        provider_event_id: `invalid_${crypto.randomUUID()}`,
        event_type: "pix.invalid_signature",
        signature_valid: false,
        processing_status: "rejected",
        rejection_reason: "Assinatura HMAC inválida",
      });
      return json({ error: "Assinatura de webhook inválida" }, 401);
    }

    const body = rawBody ? JSON.parse(rawBody) : {};
    const txid = String(body.txid || body.data?.txid || "").trim();
    const eventId = String(body.event_id || req.headers.get("x-event-id") || "").trim();
    const paidAmount = Number(body.amount ?? body.data?.amount ?? 0);
    const currency = String(body.currency || "BRL");
    const newStatus = String(body.status || "paid");

    if (!txid || !eventId) {
      return json({ error: "txid e event_id são obrigatórios" }, 400);
    }

    const { data: result, error } = await supabase.rpc("process_verified_pix_webhook_tx", {
      p_provider_code: providerCode,
      p_provider_event_id: eventId,
      p_txid: txid,
      p_paid_amount: paidAmount,
      p_currency: currency,
      p_new_status: newStatus,
      p_payer_name: body.payer_name || body.pagador?.nome || null,
      p_payer_document: body.payer_document || body.pagador?.cpf || null,
      p_raw_payload: body,
    });

    if (error) return json({ error: error.message }, 422);
    if (result && result.ok === false) {
      const statusMap: Record<string, number> = {
        CHARGE_NOT_FOUND: 404,
        PROVIDER_DISABLED: 403,
        CURRENCY_MISMATCH: 422,
        AMOUNT_MISMATCH: 422,
      };
      return json(result, statusMap[result.code] || 422);
    }

    return json(result, 200);
  }

  // 1B. Webhook Autenticado de Assinaturas SaaS do Próprio NexaPDV (separado dos clientes)
  if (req.method === "POST" && path === "/v1/webhooks/saas-billing") {
    const signatureHeader = (req.headers.get("x-webhook-signature") || "").trim();
    const saasSecret = Deno.env.get("SAAS_BILLING_WEBHOOK_SECRET");
    const rawBody = await req.text();

    if (!saasSecret || !signatureHeader) {
      return json({ error: "Webhook de assinaturas SaaS não autenticado ou não homologado" }, 401);
    }

    const expectedSig = await hmacSha256Hex(saasSecret, rawBody);
    if (signatureHeader.replace(/^sha256=/i, "") !== expectedSig) {
      return json({ error: "Assinatura inválida no webhook de cobrança SaaS" }, 401);
    }

    const body = rawBody ? JSON.parse(rawBody) : {};
    const eventId = String(body.event_id || "").trim();
    const companyId = String(body.company_id || "").trim();
    const eventType = String(body.event_type || "").trim();

    if (!eventId || !companyId || !eventType) {
      return json({ error: "event_id, company_id e event_type são obrigatórios" }, 400);
    }

    const { error: dupErr } = await supabase.from("payment_webhook_events").insert({
      scope: "saas_billing",
      company_id: companyId,
      provider_code: String(body.provider || "saas_gateway"),
      provider_event_id: eventId,
      event_type: eventType,
      signature_valid: true,
      processing_status: "processed",
      raw_payload: body,
      processed_at: new Date().toISOString(),
    });

    if (dupErr) {
      return json({ ok: true, idempotent_replay: true }, 200);
    }

    if (eventType === "subscription.paid") {
      await supabase
        .from("saas_subscriptions")
        .update({
          status: "active",
          current_period_end: body.next_due_date || new Date(Date.now() + 30 * 86400_000).toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("company_id", companyId);
    } else if (eventType === "subscription.past_due") {
      await supabase
        .from("saas_subscriptions")
        .update({ status: "past_due", updated_at: new Date().toISOString() })
        .eq("company_id", companyId);
    } else if (eventType === "subscription.canceled") {
      await supabase
        .from("saas_subscriptions")
        .update({ status: "canceled", updated_at: new Date().toISOString() })
        .eq("company_id", companyId);
    }

    return json({ ok: true, scope: "saas_billing", event_type: eventType }, 200);
  }

  // 2. Autenticação via x-api-key (Nexa Connect API v1)
  const rawKey = req.headers.get("x-api-key") || "";
  if (!rawKey.startsWith("nxp_")) {
    return json({ error: "Cabeçalho x-api-key ausente ou inválido" }, 401);
  }

  const keyHash = await sha256Hex(rawKey);
  const { data: apiKey } = await supabase
    .from("api_keys")
    .select("id, company_id, name, scopes, active, expires_at, rate_limit_per_min")
    .eq("key_hash", keyHash)
    .maybeSingle();

  if (!apiKey || !apiKey.active) {
    return json({ error: "Chave de API inválida ou revogada" }, 401);
  }

  if (apiKey.expires_at && new Date(apiKey.expires_at) <= new Date()) {
    return json({ error: "Chave de API expirada. Realize a rotação da credencial." }, 401);
  }

  await supabase
    .from("api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", apiKey.id);

  const companyId: string = apiKey.company_id;
  const providerName: string = apiKey.name || "ecommerce_whitelabel";
  const scopes: string[] = apiKey.scopes || [];
  const hasScope = (required: string) => scopes.includes(required);

  // GET /v1/products — Catálogo paginado, incremental e com estoque disponível
  if (req.method === "GET" && path === "/v1/products") {
    if (!hasScope("products:read")) return json({ error: "Escopo products:read necessário" }, 403);

    const page = Math.max(1, Number(url.searchParams.get("page") || 1));
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") || 50)));
    const updatedSince = url.searchParams.get("updated_since");
    const offset = (page - 1) * limit;

    let query = supabase
      .from("products")
      .select(
        "id, name, sku, barcode, price, online_price, stock, reserved_stock, stock_revision, category, unit, active, sync_online, updated_at",
        { count: "exact" },
      )
      .eq("company_id", companyId)
      .order("updated_at", { ascending: true })
      .range(offset, offset + limit - 1);

    if (updatedSince) {
      query = query.gte("updated_at", updatedSince);
    }

    const { data, count, error } = await query;
    if (error) return json({ error: error.message }, 500);

    const products = (data ?? []).map((p) => ({
      ...p,
      pos_price: Number(p.price ?? 0),
      effective_online_price: Number(p.online_price ?? p.price ?? 0),
      physical_stock: Number(p.stock ?? 0),
      reserved_stock: Number(p.reserved_stock ?? 0),
      available_stock: Math.max(0, Number(p.stock ?? 0) - Number(p.reserved_stock ?? 0)),
    }));

    return json({
      company_id: companyId,
      page,
      limit,
      total: count ?? products.length,
      count: products.length,
      products,
    });
  }

  // POST /v1/stock/sync — Sincronização de estoque com controle de versão (stock_revision)
  if (req.method === "POST" && path === "/v1/stock/sync") {
    if (!hasScope("stock:write")) return json({ error: "Escopo stock:write necessário" }, 403);

    const body = await req.json().catch(() => ({}));
    const items: Array<{
      product_id?: string;
      sku?: string;
      stock: number;
      expected_revision?: number;
    }> = Array.isArray(body.items) ? body.items : [];

    const results = [];
    for (const item of items) {
      const nextStock = Number(item.stock);
      if (Number.isNaN(nextStock) || nextStock < 0) {
        results.push({ sku: item.sku, product_id: item.product_id, updated: false, conflict: "invalid_stock" });
        continue;
      }

      let lookup = supabase
        .from("products")
        .select("id, name, sku, stock, reserved_stock, stock_revision")
        .eq("company_id", companyId);

      if (item.product_id) lookup = lookup.eq("id", item.product_id);
      else if (item.sku) lookup = lookup.eq("sku", item.sku);
      else continue;

      const { data: current } = await lookup.maybeSingle();
      if (!current) {
        results.push({ sku: item.sku, product_id: item.product_id, updated: false, conflict: "not_found" });
        continue;
      }

      if (item.expected_revision && Number(item.expected_revision) < Number(current.stock_revision)) {
        results.push({
          sku: current.sku,
          product_id: current.id,
          updated: false,
          conflict: "stale_revision",
          current_revision: current.stock_revision,
        });
        continue;
      }

      if (nextStock < Number(current.reserved_stock || 0)) {
        results.push({
          sku: current.sku,
          product_id: current.id,
          updated: false,
          conflict: "below_reserved_stock",
          reserved_stock: current.reserved_stock,
        });
        continue;
      }

      const { data: updated, error } = await supabase
        .from("products")
        .update({
          stock: nextStock,
          stock_revision: Number(current.stock_revision) + 1,
          updated_at: new Date().toISOString(),
        })
        .eq("id", current.id)
        .eq("stock_revision", current.stock_revision)
        .select("id, name, sku, stock, reserved_stock, stock_revision")
        .maybeSingle();

      if (!error && updated) {
        await supabase.from("stock_movements").insert({
          product_id: current.id,
          type: "adjustment",
          quantity: nextStock - Number(current.stock),
          reason: `Sincronização API (${providerName})`,
        });
      }

      results.push({
        sku: current.sku,
        product_id: current.id,
        updated: Boolean(updated),
        conflict: updated ? null : "concurrent_modification",
        data: updated,
      });
    }

    return json({ ok: true, synced: results.filter((r) => r.updated).length, results });
  }
  // POST /v1/orders — Recebimento transacional de pedidos omnichannel com idempotência
  if (req.method === "POST" && path === "/v1/orders") {
    if (!hasScope("orders:write")) return json({ error: "Escopo orders:write necessário" }, 403);

    const rawBody = await req.text();
    const body = rawBody ? JSON.parse(rawBody) : {};
    const externalOrderId = String(body.external_order_id || "").trim();
    if (!externalOrderId) return json({ error: "external_order_id obrigatório" }, 400);

    const idempotencyKey =
      (req.headers.get("x-idempotency-key") || "").trim() || `order:${externalOrderId}`;
    const requestHash = await sha256Hex(rawBody || externalOrderId);

    const { data: existingIdem } = await supabase
      .from("api_idempotency_keys")
      .select("request_hash, response_status, response_body")
      .eq("company_id", companyId)
      .eq("integration_provider", providerName)
      .eq("idempotency_key", idempotencyKey)
      .maybeSingle();

    if (existingIdem) {
      if (existingIdem.request_hash !== requestHash) {
        return json(
          {
            error: "Conflito de idempotência: chave já utilizada com payload distinto.",
            idempotency_key: idempotencyKey,
          },
          409,
        );
      }
      return json({ ...existingIdem.response_body, idempotent_replay: true }, existingIdem.response_status);
    }

    const { data: txResult, error: txError } = await supabase.rpc("create_omnichannel_order_tx", {
      p_company_id: companyId,
      p_provider: providerName,
      p_channel: String(body.channel || body.source || "ecommerce"),
      p_external_order_id: externalOrderId,
      p_customer: body.customer || { name: body.customer_name || "Cliente Online" },
      p_items: body.items || [],
      p_discount: Number(body.discount || 0),
      p_shipping: Number(body.shipping || 0),
      p_payment_method: String(body.payment_method || "online"),
      p_payment_status: String(body.payment_status || "pending"),
      p_reserve_minutes: Number(body.reserve_minutes || 30),
      p_notes: body.notes || null,
      p_metadata: body.metadata || {},
    });

    if (txError) {
      return json({ error: txError.message }, 422);
    }

    await supabase.from("api_idempotency_keys").insert({
      company_id: companyId,
      integration_provider: providerName,
      idempotency_key: idempotencyKey,
      endpoint: "POST /v1/orders",
      request_hash: requestHash,
      response_status: 201,
      response_body: txResult,
    });

    return json(txResult, 201);
  }

  // GET /v1/orders — Listagem paginada de pedidos omnichannel
  if (req.method === "GET" && path === "/v1/orders") {
    if (!hasScope("orders:read")) return json({ error: "Escopo orders:read necessário" }, 403);

    const status = url.searchParams.get("status");
    let query = supabase
      .from("omnichannel_orders")
      .select("*, items:omnichannel_order_items(*)")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false })
      .limit(100);

    if (status) query = query.eq("order_status", status);
    const { data, error } = await query;
    if (error) return json({ error: error.message }, 500);
    return json({ company_id: companyId, count: data?.length ?? 0, orders: data ?? [] });
  }

  // POST /v1/orders/:id/status — Transição validada do ciclo de vida do pedido
  const statusMatch = path.match(/^\/v1\/orders\/([0-9a-f-]{36})\/status$/i);
  if (req.method === "POST" && statusMatch) {
    if (!hasScope("orders:write")) return json({ error: "Escopo orders:write necessário" }, 403);

    const orderId = statusMatch[1];
    const body = await req.json().catch(() => ({}));
    const newStatus = String(body.status || "").trim();
    const allowedStatuses = [
      "confirmed",
      "preparing",
      "ready",
      "out_for_delivery",
      "completed",
      "cancelled",
      "refunded",
    ];
    if (!allowedStatuses.includes(newStatus)) {
      return json({ error: "Status inválido", allowed: allowedStatuses }, 400);
    }

    const { data, error } = await supabase.rpc("transition_omnichannel_order_tx", {
      p_company_id: companyId,
      p_order_id: orderId,
      p_new_status: newStatus,
      p_reason: body.reason || null,
      p_cancel_items: body.cancel_items || null,
    });

    if (error) return json({ error: error.message }, 422);
    return json(data, 200);
  }

  // POST /v1/orders/:id/cancel — Cancelamento total ou parcial idempotente
  const cancelMatch = path.match(/^\/v1\/orders\/([0-9a-f-]{36})\/cancel$/i);
  if (req.method === "POST" && cancelMatch) {
    if (!hasScope("orders:cancel")) return json({ error: "Escopo orders:cancel necessário" }, 403);

    const orderId = cancelMatch[1];
    const body = await req.json().catch(() => ({}));
    const { data, error } = await supabase.rpc("transition_omnichannel_order_tx", {
      p_company_id: companyId,
      p_order_id: orderId,
      p_new_status: body.refund ? "refunded" : "cancelled",
      p_reason: body.reason || "Cancelado via API",
      p_cancel_items: body.items || null,
    });

    if (error) return json({ error: error.message }, 422);
    return json(data, 200);
  }
  // POST /v1/webhooks — Cadastro seguro de webhook com validação anti-SSRF
  if (req.method === "POST" && path === "/v1/webhooks") {
    if (!hasScope("webhooks:manage")) return json({ error: "Escopo webhooks:manage necessário" }, 403);

    const body = await req.json().catch(() => ({}));
    const targetUrl = String(body.url || "").trim();
    if (!isSafeWebhookUrl(targetUrl)) {
      return json({ error: "URL de webhook inválida ou bloqueada por política anti-SSRF." }, 400);
    }

    const secret = `whsec_${crypto.randomUUID().replace(/-/g, "")}`;
    const { data, error } = await supabase
      .from("webhook_endpoints")
      .insert({
        company_id: companyId,
        name: String(body.name || providerName),
        url: targetUrl,
        secret,
        events: Array.isArray(body.events) && body.events.length > 0 ? body.events : ["*"],
        active: true,
      })
      .select("id, name, url, events, active, created_at")
      .single();

    if (error) return json({ error: error.message }, 500);
    return json({ ok: true, webhook: data, secret }, 201);
  }

  // POST /v1/outbox/dispatch — Processamento assíncrono da fila outbox com assinatura HMAC
  if (req.method === "POST" && path === "/v1/outbox/dispatch") {
    if (!hasScope("webhooks:manage")) return json({ error: "Escopo webhooks:manage necessário" }, 403);

    await supabase.rpc("release_expired_stock_reservations");

    const { data: events } = await supabase
      .from("integration_outbox_events")
      .select("*")
      .eq("company_id", companyId)
      .in("status", ["pending", "failed"])
      .lte("next_retry_at", new Date().toISOString())
      .order("created_at", { ascending: true })
      .limit(25);

    const { data: endpoints } = await supabase
      .from("webhook_endpoints")
      .select("*")
      .eq("company_id", companyId)
      .eq("active", true);

    let deliveredCount = 0;
    for (const ev of events ?? []) {
      const targets = (endpoints ?? []).filter(
        (ep) => isSafeWebhookUrl(ep.url) && (ep.events?.includes("*") || ep.events?.includes(ev.event_type)),
      );

      if (targets.length === 0) {
        await supabase
          .from("integration_outbox_events")
          .update({ status: "delivered", delivered_at: new Date().toISOString() })
          .eq("id", ev.id);
        deliveredCount++;
        continue;
      }

      let allOk = true;
      for (const ep of targets) {
        const serialized = JSON.stringify({
          id: ev.id,
          event: ev.event_type,
          company_id: companyId,
          created_at: ev.created_at,
          data: ev.payload,
        });
        const signature = await hmacSha256Hex(ep.secret, serialized);

        try {
          const res = await fetch(ep.url, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Nexa-Event": ev.event_type,
              "X-Nexa-Signature": `sha256=${signature}`,
            },
            body: serialized,
          });
          await supabase.from("webhook_deliveries").insert({
            company_id: companyId,
            endpoint_id: ep.id,
            event_type: ev.event_type,
            payload: ev.payload,
            response_status: res.status,
            success: res.ok,
          });
          if (!res.ok) allOk = false;
        } catch {
          allOk = false;
        }
      }

      const nextAttempts = Number(ev.attempts || 0) + 1;
      if (allOk) {
        await supabase
          .from("integration_outbox_events")
          .update({ status: "delivered", attempts: nextAttempts, delivered_at: new Date().toISOString() })
          .eq("id", ev.id);
        deliveredCount++;
      } else {
        const backoffMinutes = Math.min(60, Math.pow(2, nextAttempts));
        await supabase
          .from("integration_outbox_events")
          .update({
            status: nextAttempts >= Number(ev.max_attempts || 5) ? "dead_letter" : "failed",
            attempts: nextAttempts,
            next_retry_at: new Date(Date.now() + backoffMinutes * 60_000).toISOString(),
            last_error: "Falha na entrega HTTP ao endpoint de destino",
          })
          .eq("id", ev.id);
      }
    }

    return json({ ok: true, processed: events?.length ?? 0, delivered: deliveredCount });
  }

  // GET /v1/sales — Exportação de vendas presenciais para ERPs e Contabilidade
  if (req.method === "GET" && path === "/v1/sales") {
    if (!hasScope("sales:read")) return json({ error: "Escopo sales:read necessário" }, 403);
    const since = url.searchParams.get("since");
    let query = supabase
      .from("sales")
      .select("id, receipt_number, total, discount, payment_method, status, customer_name, created_at")
      .eq("company_id", companyId)
      .order("created_at", { ascending: false })
      .limit(200);

    if (since) query = query.gte("created_at", since);
    const { data, error } = await query;
    if (error) return json({ error: error.message }, 500);
    return json({ company_id: companyId, count: data?.length ?? 0, sales: data ?? [] });
  }

  return json({ error: "Rota não encontrada na Nexa Connect API v1", path }, 404);
});