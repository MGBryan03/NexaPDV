/**
 * Envia notificações admin enfileiradas em admin_email_notifications.
 * Provedor: Resend (RESEND_API_KEY + EMAIL_FROM nos secrets da função).
 * Sem provedor configurado responde 503 e NÃO marca nada como enviado:
 * a fila fica pendente e visível, sem fingir entrega.
 * Auth server-to-server: x-admin-notifications-token igual ao secret
 * ADMIN_NOTIFICATIONS_TOKEN, ou Bearer service role.
 */
import { createClient } from "npm:@supabase/supabase-js@2";

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
function timingSafeEqual(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  const url = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const token = Deno.env.get("ADMIN_NOTIFICATIONS_TOKEN") ?? "";
  const resendKey = Deno.env.get("RESEND_API_KEY") ?? "";
  const from = Deno.env.get("EMAIL_FROM") ?? "";
  if (!url || !serviceKey) return json({ error: "Servidor indisponível." }, 503);
  const presented = (req.headers.get("x-admin-notifications-token") || "").trim();
  const bearer = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const ok =
    (token.length >= 32 && timingSafeEqual(presented, token)) ||
    (bearer.length > 0 && timingSafeEqual(bearer, serviceKey));
  if (!ok) return json({ error: "Não autorizado." }, 401);
  if (!resendKey || !from) {
    return json(
      {
        error:
          "Provedor de e-mail não configurado (RESEND_API_KEY/EMAIL_FROM). Fila mantida pendente.",
      },
      503,
    );
  }
  const supabase = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  await supabase.rpc("enqueue_billing_alerts");
  const { data: rows, error } = await supabase
    .from("admin_email_notifications")
    .select("id, recipient, subject, body, attempts")
    .eq("status", "pending")
    .order("created_at", { ascending: true })
    .limit(25);
  if (error) return json({ error: error.message }, 500);
  let sent = 0;
  let failed = 0;
  for (const row of rows ?? []) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": row.id,
      },
      body: JSON.stringify({ from, to: [row.recipient], subject: row.subject, text: row.body }),
    });
    if (res.ok) {
      await supabase
        .from("admin_email_notifications")
        .update({ status: "sent", sent_at: new Date().toISOString(), attempts: row.attempts + 1 })
        .eq("id", row.id);
      sent++;
    } else {
      const detail = (await res.text()).slice(0, 300);
      await supabase
        .from("admin_email_notifications")
        .update({
          attempts: row.attempts + 1,
          last_error: `Resend ${res.status}: ${detail}`,
          status: row.attempts + 1 >= 5 ? "failed" : "pending",
        })
        .eq("id", row.id);
      failed++;
    }
  }
  return json({ ok: true, sent, failed, pending_checked: rows?.length ?? 0 });
});
