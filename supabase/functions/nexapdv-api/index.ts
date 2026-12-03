import { serve } from "https://deno.land";
import { createClient } from "https://esm.sh";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-api-key",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, OPTIONS",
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

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
  );

  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/nexapdv-api/, "");

  // --------------------------------------------------------------------------
  // 1. WEBHOOK PÚBLICO DE CONFIRMAÇÃO PIX (chamado pelo gateway bancário)
  // --------------------------------------------------------------------------
  if (req.method === "POST" && path === "/v1/webhooks/pix-confirm") {
    const body = await req.json().catch(() => ({}));
    const txid = String(body.txid || body.data?.txid || "").trim();
    if (!txid) return json({ error: "txid obrigatório" }, 400);

    const { data: charge, error } = await supabase
      .from("pix_charges")
      .update({
        status: "paid",
        paid_at: new Date().toISOString(),
        payer_name: body.payer_name || body.pagador?.nome || null,
        payer_document: body.payer_document || body.pagador?.cpf || null,
      })
      .eq("txid", txid)
      .select("*")
      .single();

    if (error || !charge) return json({ error: "Cobrança Pix não encontrada" }, 404);
    return json({ ok: true, txid: charge.txid, status: charge.status });
  }

  // --------------------------------------------------------------------------
  // 2. AUTENTICAÇÃO VIA X-API-KEY PARA ROTAS DA API OFICIAL
  // --------------------------------------------------------------------------
  const rawKey = req.headers.get("x-api-key") || "";
  if (!rawKey.startsWith("nxp_")) {
    return json({ error: "Cabeçalho x-api-key ausente ou inválido" }, 401);
  }

  const keyHash = await sha256Hex(rawKey);
  const { data: apiKey } = await supabase
    .from("api_keys")
    .select("id, company_id, scopes, active")
    .eq("key_hash", keyHash)
    .maybeSingle();

  if (!apiKey || !apiKey.active) {
    return json({ error: "Chave de API inválida ou revogada" }, 401);
  }

  await supabase
    .from("api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", apiKey.id);

  const companyId = apiKey.company_id;
  const scopes: string[] = apiKey.scopes || [];

  // GET /v1/products — Catálogo e estoque em tempo real (E-commerce Mercado Matos / ERP)
  if (req.method === "GET" && path === "/v1/products") {
    if (!scopes.includes("products:read")) return json({ error: "Escopo products:read necessário" }, 403);
    const { data, error } = await supabase
      .from("products")
      .select("id, name, sku, barcode, price, stock, category, unit, active, updated_at")
      .eq("company_id", companyId)
      .order("name");
    if (error) return json({ error: error.message }, 500);
    return json({ company_id: companyId, count: data?.length ?? 0, products: data ?? [] });
  }

  // POST /v1/stock/sync — Atualização bidirecional de estoque (SKU ou ID)
  if (req.method === "POST" && path === "/v1/stock/sync") {
    if (!scopes.includes("stock:write")) return json({ error: "Escopo stock:write necessário" }, 403);
    const body = await req.json().catch(() => ({}));
    const items: Array<{ product_id?: string; sku?: string; stock: number }> = body.items || [];
    const results = [];

    for (const item of items) {
      let query = supabase
        .from("products")
        .update({ stock: Number(item.stock) })
        .eq("company_id", companyId);

      if (item.product_id) query = query.eq("id", item.product_id);
      else if (item.sku) query = query.eq("sku", item.sku);
      else continue;

      const { data, error } = await query.select("id, name, sku, stock").maybeSingle();
      results.push({ sku: item.sku, product_id: item.product_id, updated: !error && Boolean(data), data });
    }
    return json({ ok: true, synced: results.length, results });
  }

  // POST /v1/orders — Recebe pedidos online (Mercado Matos E-commerce ou Plataformas de Delivery)
  if (req.method === "POST" && path === "/v1/orders") {
    if (!scopes.includes("orders:write")) return json({ error: "Escopo orders:write necessário" }, 403);
    const body = await req.json().catch(() => ({}));
    const source = String(body.source || "ecommerce");
    const externalOrderId = String(body.external_order_id || crypto.randomUUID());

    // Registra log de entrada e baixa estoque automaticamente se solicitado
    if (body.deduct_stock && Array.isArray(body.items)) {
      for (const it of body.items) {
        if (!it.product_id && !it.sku) continue;
        const sel = supabase
          .from("products")
          .select("id, stock")
          .eq("company_id", companyId);
        const { data: prod } = it.product_id
          ? await sel.eq("id", it.product_id).maybeSingle()
          : await sel.eq("sku", it.sku).maybeSingle();
        if (prod) {
          await supabase
            .from("products")
            .update({ stock: Math.max(0, Number(prod.stock || 0) - Number(it.qty || 1)) })
            .eq("id", prod.id);
        }
      }
    }

    await supabase.from("webhook_deliveries").insert({
      company_id: companyId,
      event_type: `incoming.order.${source}`,
      payload: { external_order_id: externalOrderId, ...body },
      response_status: 201,
      success: true,
    });

    return json({ ok: true, external_order_id: externalOrderId, source, status: "accepted" }, 201);
  }

  // GET /v1/sales — Exportação de vendas para ERPs e Contabilidade
  if (req.method === "GET" && path === "/v1/sales") {
    if (!scopes.includes("sales:read")) return json({ error: "Escopo sales:read necessário" }, 403);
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

  return json({ error: "Rota não encontrada na API v1", path }, 404);
});