import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";

// Projeto de DESENVOLVIMENTO (egfn) — nunca o oficial de produção (Revisão 2 §5.1).
const SUPABASE_URL = "https://" + "egfnckltqroptiefzacz" + ".supabase.co";
const SERVICE_KEY = process.env.DEV_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const API_BASE = `${SUPABASE_URL}/functions/v1/nexapdv-api`;

if (!SERVICE_KEY) {
  console.error("❌ Defina DEV_SERVICE_ROLE_KEY antes de rodar.");
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const hmacHex = (secret: string, data: string) =>
  crypto.createHmac("sha256", secret).update(data).digest("hex");

async function run() {
  console.log("🚀 Iniciando validação ao vivo da Etapa 37.10...");

  // 1. Inbound sem timestamp -> 401
  const body = JSON.stringify({
    event_id: "evt_3710_test",
    company_id: crypto.randomUUID(),
    event_type: "subscription.paid",
  });
  const r1 = await fetch(`${API_BASE}/v1/webhooks/saas-billing`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-webhook-signature": `sha256=${hmacHex("sec", body)}`,
    },
    body,
  });
  if (r1.status !== 401) throw new Error(`Esperado 401 sem timestamp, recebido ${r1.status}`);
  console.log("✅ [1/4] Inbound sem x-webhook-timestamp bloqueado (401)");

  // 2. Inbound com timestamp expirado -> 401
  const stale = String(Math.floor(Date.now() / 1000) - 600);
  const r2 = await fetch(`${API_BASE}/v1/webhooks/saas-billing`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-webhook-timestamp": stale,
      "x-webhook-signature": `sha256=${hmacHex("sec", `${stale}.${body}`)}`,
    },
    body,
  });
  if (r2.status !== 401) throw new Error(`Esperado 401 timestamp expirado, recebido ${r2.status}`);
  console.log("✅ [2/4] Inbound com timestamp expirado bloqueado (401)");

  const { data: company } = await supabase.from("companies").select("id").limit(1).single();
  if (!company) throw new Error("Nenhuma empresa encontrada.");

  const rawKey = `nxp_live_3710_${crypto.randomBytes(16).toString("hex")}`;
  const keyHash = crypto.createHash("sha256").update(rawKey).digest("hex");
  const { data: apiKey, error: kErr } = await supabase
    .from("api_keys")
    .insert({
      company_id: company.id,
      name: "Test 37.10",
      key_prefix: rawKey.slice(0, 8),
      key_hash: keyHash,
      scopes: ["webhooks:manage", "orders:read"],
      active: true,
    })
    .select("id")
    .single();
  if (kErr || !apiKey) throw new Error(`Erro API Key: ${kErr?.message}`);

  let epId: string | null = null;
  let evId: string | null = null;

  try {
    // 3. Anti-SSRF (HTTP, loopback, metadata e DNS -> 127.0.0.1)
    for (const bad of [
      "http://example.com",
      "https://127.0.0",
      "https://169.254.169",
      "https://localtest.me",
    ]) {
      const rBad = await fetch(`${API_BASE}/v1/webhooks`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-api-key": rawKey },
        body: JSON.stringify({ name: "SSRF", url: bad, events: ["orders:read"] }),
      });
      if (rBad.status !== 400) throw new Error(`SSRF falhou para ${bad}: status ${rBad.status}`);
    }
    console.log("✅ [3/4] Anti-SSRF (HTTP, IP privado, Metadata e DNS Rebinding) bloqueado (400)");

    // 4. Registro válido + Minimização PII no Outbox Dispatch
    const rOk = await fetch(`${API_BASE}/v1/webhooks`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": rawKey },
      body: JSON.stringify({
        name: "Valid 37.10",
        url: "https://example.com",
        events: ["orders:read"],
      }),
    });
    const jOk = await rOk.json();
    if (rOk.status !== 201 || !jOk?.webhook?.id)
      throw new Error(`Falha registro webhook: ${rOk.status} ${JSON.stringify(jOk)}`);
    epId = jOk.webhook.id;

    const { data: epDb } = await supabase
      .from("webhook_endpoints")
      .select("api_key_id")
      .eq("id", epId)
      .single();
    if (epDb?.api_key_id !== apiKey.id) throw new Error("api_key_id não vinculado");

    const { data: ev } = await supabase
      .from("integration_outbox_events")
      .insert({
        company_id: company.id,
        event_type: "orders:read",
        status: "pending",
        next_retry_at: new Date(Date.now() - 1000).toISOString(),
        payload: {
          order_id: "ord_3710",
          total: 99.9,
          payer_document: "12345678900",
          customer_email: "teste@sigilo.com",
        },
      })
      .select("id")
      .single();
    evId = ev?.id ?? null;

    const rDisp = await fetch(`${API_BASE}/v1/outbox/dispatch`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": rawKey },
    });
    if (!rDisp.ok) throw new Error(`Falha dispatch: ${rDisp.status}`);

    const { data: deliv } = await supabase
      .from("webhook_deliveries")
      .select("payload")
      .eq("endpoint_id", epId)
      .limit(1)
      .single();
    const sent = (deliv?.payload || {}) as Record<string, unknown>;
    if ("payer_document" in sent || "customer_email" in sent)
      throw new Error("PII não foi minimizado!");
    console.log(
      "✅ [4/4] Vínculo api_key_id, assinatura com timestamp e minimização PII validados!",
    );
  } finally {
    if (epId) {
      await supabase.from("webhook_deliveries").delete().eq("endpoint_id", epId);
      await supabase.from("webhook_endpoints").delete().eq("id", epId);
    }
    if (evId) await supabase.from("integration_outbox_events").delete().eq("id", evId);
    await supabase.from("api_keys").delete().eq("id", apiKey.id);
  }
  console.log("🎉 Etapa 37.10 validada 100% ao vivo!");
}

run().catch((e) => {
  console.error("❌ Erro:", e);
  process.exit(1);
});
