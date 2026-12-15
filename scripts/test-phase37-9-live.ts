import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

// Projeto de DESENVOLVIMENTO (egfn) — nunca o oficial de produção (Revisão 2 §5.1).
const SUPABASE_URL = "https://" + "egfnckltqroptiefzacz" + ".supabase.co";
const SERVICE_ROLE_KEY = process.env.DEV_SERVICE_ROLE_KEY || "";

if (!SERVICE_ROLE_KEY) {
  console.error("Defina DEV_SERVICE_ROLE_KEY antes de rodar.");
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

function sha256Hex(val: string) {
  return crypto.createHash("sha256").update(val).digest("hex");
}

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FALHA NO TESTE REAL 37.9: ${msg}`);
}

async function callApi(path: string, apiKey: string, init: RequestInit = {}) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/nexapdv-api${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      ...(init.headers || {}),
    },
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, headers: res.headers, body };
}

async function main() {
  // 1. Busca uma empresa existente no ambiente de dev (ou cria uma temporária para o teste)
  let { data: company } = await admin.from("companies").select("id").limit(1).maybeSingle();
  let createdTempCompanyId: string | null = null;
  if (!company?.id) {
    const { data: newComp, error: newCompErr } = await admin
      .from("companies")
      .insert({
        name: "Empresa Teste 37.9",
        document: "00000000000191",
        subscription_status: "active",
      })
      .select("id")
      .single();
    assert(
      !newCompErr && !!newComp?.id,
      `Erro ao criar empresa temporária: ${newCompErr?.message}`,
    );
    company = newComp;
    createdTempCompanyId = newComp.id;
  }

  const rawKey = `nxp_live_test_${crypto.randomBytes(16).toString("hex")}`;
  const keyHash = sha256Hex(rawKey);
  const externalOrderId = `TEST-37-9-${Date.now()}`;
  let createdKeyId: string | null = null;
  let createdOrderId: string | null = null;
  let createdProductId: string | null = null;

  try {
    // 2. Cria uma API key temporária com rate_limit_per_min = 3
    const { data: keyRow, error: keyErr } = await admin
      .from("api_keys")
      .insert({
        company_id: company.id,
        name: "Integração Nome Original",
        key_prefix: rawKey.slice(0, 8),
        key_hash: keyHash,
        scopes: ["orders:read", "orders:write", "products:read"],
        rate_limit_per_min: 3,
        active: true,
      })
      .select("id")
      .single();
    assert(!keyErr && !!keyRow?.id, `Erro ao criar chave de teste: ${keyErr?.message}`);
    createdKeyId = keyRow.id;
    const expectedImmutableId = `key:${createdKeyId}`;

    // 2B. Cria produto temporário com estoque para o pedido
    const { data: prodRow, error: prodErr } = await admin
      .from("products")
      .insert({
        company_id: company.id,
        name: "Produto Teste 37.9",
        sku: `SKU-379-${Date.now()}`,
        price: 10.0,
        stock: 50,
        reserved_stock: 0,
        stock_revision: 1,
        active: true,
      })
      .select("id")
      .single();
    assert(!prodErr && !!prodRow?.id, `Erro ao criar produto de teste: ${prodErr?.message}`);
    createdProductId = prodRow.id;

    // 3. Cria pedido via API usando o nome original (Consome 1/3 do rate limit)
    const orderPayload = {
      external_order_id: externalOrderId,
      channel: "ecommerce",
      customer_name: "Cliente Teste 37.9",
      payment_method: "pix",
      items: [
        { product_id: createdProductId, name: "Produto Teste 37.9", quantity: 1, unit_price: 10.0 },
      ],
    };

    const r1 = await callApi("/v1/orders", rawKey, {
      method: "POST",
      body: JSON.stringify(orderPayload),
    });
    if (r1.status !== 200 && r1.status !== 201) {
      const diag = await admin.rpc("create_omnichannel_order_tx", {
        p_company_id: company.id,
        p_provider: expectedImmutableId,
        p_channel: "ecommerce",
        p_external_order_id: externalOrderId + "-diag",
        p_customer: { name: "Cliente Teste 37.9" },
        p_items: orderPayload.items,
        p_payment_method: "pix",
      });
      throw new Error(
        `POST /v1/orders falhou (${r1.status}) | RPC diag: ${JSON.stringify(diag.error)}`,
      );
    }
    assert(r1.headers.get("X-RateLimit-Limit") === "3", "Header X-RateLimit-Limit diferente de 3");
    assert(
      r1.headers.get("X-RateLimit-Remaining") === "2",
      "Header X-RateLimit-Remaining deveria ser 2 após 1ª req",
    );
    createdOrderId = r1.body?.order?.id || r1.body?.id || null;

    // Confirma no banco que o integration_provider gravado é key:<id> e NÃO o nome comercial
    const { data: dbOrder, error: dbOrderErr } = await admin
      .from("omnichannel_orders")
      .select("*")
      .eq("company_id", company.id)
      .eq("external_order_id", externalOrderId)
      .single();
    if (dbOrderErr) console.log("dbOrderErr:", dbOrderErr, "r1.body:", r1.body);
    assert(
      dbOrder?.integration_provider === expectedImmutableId,
      `integration_provider esperado "${expectedImmutableId}", recebido "${dbOrder?.integration_provider}"`,
    );
    createdOrderId = dbOrder?.id || createdOrderId;

    // 4. Altera o NOME COMERCIAL da integração no banco (simulando edição na UI)
    await admin
      .from("api_keys")
      .update({ name: "Integração Nome Renomeado V2" })
      .eq("id", createdKeyId);

    // 5. Reenvia o MESMO external_order_id após renomear -> Idempotência deve reconhecer key:<id> (Consome 2/3)
    const r2 = await callApi("/v1/orders", rawKey, {
      method: "POST",
      body: JSON.stringify(orderPayload),
    });
    assert(
      r2.status === 200 || r2.status === 201,
      `Idempotência após renomear falhou: ${r2.status}`,
    );
    assert(
      r2.headers.get("X-RateLimit-Remaining") === "1",
      "Header X-RateLimit-Remaining deveria ser 1 após 2ª req",
    );

    const { count: dupCount } = await admin
      .from("omnichannel_orders")
      .select("*", { count: "exact", head: true })
      .eq("company_id", company.id)
      .eq("external_order_id", externalOrderId);
    assert(
      dupCount === 1,
      `Idempotência quebrou após renomear chave: encontrados ${dupCount} pedidos duplicados`,
    );

    // 6. Dispara 3ª requisição (Consome 3/3 -> deve passar com Remaining = 0)
    const r3 = await callApi("/v1/orders", rawKey, { method: "GET" });
    assert(r3.status === 200, `3ª requisição dentro do limite falhou: ${r3.status}`);
    assert(
      r3.headers.get("X-RateLimit-Remaining") === "0",
      "Header X-RateLimit-Remaining deveria ser 0 após 3ª req",
    );

    // 7. Dispara 4ª requisição dentro do mesmo minuto -> DEVE BLOQUEAR COM 429
    const r4 = await callApi("/v1/orders", rawKey, { method: "GET" });
    assert(
      r4.status === 429,
      `4ª requisição deveria retornar 429 Too Many Requests, retornou ${r4.status}`,
    );
    assert(!!r4.headers.get("Retry-After"), "Header Retry-After ausente na resposta 429");

    // 8. Revoga a chave e valida bloqueio imediato (401) + auditoria em api_audit_logs
    await admin
      .from("api_keys")
      .update({ active: false, revoked_at: new Date().toISOString() })
      .eq("id", createdKeyId);

    const r5 = await callApi("/v1/orders", rawKey, { method: "GET" });
    assert(r5.status === 401, `Chave revogada deveria retornar 401, retornou ${r5.status}`);

    const { count: auditCount } = await admin
      .from("api_audit_logs")
      .select("*", { count: "exact", head: true })
      .eq("company_id", company.id)
      .eq("api_key_id", createdKeyId);
    assert(
      (auditCount ?? 0) >= 2,
      `Esperados logs de auditoria para 429 e 401, encontrados ${auditCount}`,
    );

    console.log(
      "SUCESSO REAL 37.9: Identificador imutável key:<id>, idempotência pós-renomeação, rate limit 429, revogação 401 e api_audit_logs validados ao vivo!",
    );
  } finally {
    // 9. Limpeza total dos dados de teste no ambiente de dev
    if (createdOrderId) {
      await admin.from("omnichannel_order_items").delete().eq("external_order_id", createdOrderId);
      await admin.from("omnichannel_orders").delete().eq("id", createdOrderId);
    }
    if (createdProductId) {
      await admin.from("stock_movements").delete().eq("product_id", createdProductId);
      await admin.from("products").delete().eq("id", createdProductId);
    }
    if (createdKeyId) {
      await admin.from("api_audit_logs").delete().eq("api_key_id", createdKeyId);
      await admin.from("api_rate_limit_buckets").delete().eq("api_key_id", createdKeyId);
      await admin.from("api_keys").delete().eq("id", createdKeyId);
    }
    if (createdTempCompanyId) {
      await admin.from("company_roles").delete().eq("company_id", createdTempCompanyId);
      await admin.from("companies").delete().eq("id", createdTempCompanyId);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
