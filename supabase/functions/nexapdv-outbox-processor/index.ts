/**
 * Processador automático da Outbox de webhooks (Fase 38.12).
 *
 * Um ciclo: libera reservas de estoque expiradas, reivindica entregas
 * vencidas de TODAS as empresas (claim atômico com lease no banco), entrega
 * assinado (HMAC com o segredo do endpoint, que nunca sai do servidor) e
 * registra o resultado por destinatário. Quem já confirmou não recebe de
 * novo; falha agenda retry com backoff; falha permanente vira dead_letter
 * visível no monitoramento.
 *
 * Autenticação (server-to-server, sem navegador): header
 * `x-outbox-processor-token` igual ao secret OUTBOX_PROCESSOR_TOKEN da edge
 * function, OU `Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>`. Sem
 * nenhum dos dois configurados, responde 503 — não finge que processou.
 * verify_jwt=false no config.toml porque a autenticação é este token próprio
 * (o pg_cron/pg_net chama com o token guardado no Vault).
 *
 * Agendamento: pg_cron + pg_net (schedule_outbox_processor) ou worker/cron
 * externo chamando esta URL a cada minuto. Ativação passo a passo em
 * docs/OUTBOX-WEBHOOKS-FASE38.md — até lá, nada roda sozinho.
 */
import { createClient } from "npm:@supabase/supabase-js@2";
import { logSecurityEvent } from "../_shared/security.ts";
import {
  deliverClaimedDeliveries,
  type ClaimedDelivery,
  type OutboxDeliverySummary,
} from "../_shared/outbox.ts";

const BATCH_SIZE = 25;
const MAX_BATCHES = 8;
const TIME_BUDGET_MS = 100_000;
const LEASE_SECONDS = 180;

/** Comparação em tempo constante, sensível a maiúsculas (token/JWT). */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length === 0 || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return json({ error: "Método não permitido. Use POST." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const processorToken = Deno.env.get("OUTBOX_PROCESSOR_TOKEN") ?? "";
  if (!supabaseUrl || !serviceRoleKey) {
    return json({ error: "Configuração do servidor indisponível." }, 503);
  }
  if (!processorToken) {
    // Sem token próprio configurado, só a service role chama — e o
    // agendamento por pg_cron depende do token no Vault (ver docs).
    logSecurityEvent("nexapdv-outbox-processor", "processor_token_not_configured", {});
  }

  const presentedToken = (req.headers.get("x-outbox-processor-token") || "").trim();
  const bearer = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  const tokenOk =
    processorToken.length >= 32 &&
    presentedToken.length > 0 &&
    timingSafeEqual(presentedToken, processorToken);
  const serviceRoleOk = bearer.length > 0 && timingSafeEqual(bearer, serviceRoleKey);
  if (!tokenOk && !serviceRoleOk) {
    logSecurityEvent("nexapdv-outbox-processor", "unauthorized_call", {});
    return json({ error: "Não autorizado." }, 401);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const startedAt = Date.now();
  const workerId = `outbox-processor:${crypto.randomUUID()}`;

  // Mesmo ciclo libera reservas expiradas (antes dependia do dispatch manual).
  const { data: released, error: releaseError } = await supabase.rpc(
    "release_expired_stock_reservations",
  );
  if (releaseError) {
    logSecurityEvent("nexapdv-outbox-processor", "release_reservations_failed", {
      detail: releaseError.message.slice(0, 160),
    });
  }

  const total: OutboxDeliverySummary = {
    claimed: 0,
    delivered: 0,
    failed: 0,
    dead_letter: 0,
    claim_lost: 0,
  };
  let batches = 0;

  while (batches < MAX_BATCHES && Date.now() - startedAt < TIME_BUDGET_MS) {
    const { data, error } = await supabase.rpc("claim_outbox_deliveries", {
      p_worker_id: workerId,
      p_limit: BATCH_SIZE,
      p_lease_seconds: LEASE_SECONDS,
      p_company_id: null,
    });
    if (error) {
      logSecurityEvent("nexapdv-outbox-processor", "claim_failed", {
        detail: error.message.slice(0, 160),
      });
      return json(
        { ok: false, error: "Falha ao reivindicar entregas da fila.", ...total, batches },
        500,
      );
    }

    const claimed = (Array.isArray(data) ? data : []) as ClaimedDelivery[];
    batches++;
    if (claimed.length === 0) break;

    const summary = await deliverClaimedDeliveries(supabase, workerId, claimed);
    total.claimed += summary.claimed;
    total.delivered += summary.delivered;
    total.failed += summary.failed;
    total.dead_letter += summary.dead_letter;
    total.claim_lost += summary.claim_lost;

    if (claimed.length < BATCH_SIZE) break;
  }

  const { data: health } = await supabase.rpc("outbox_queue_health", { p_company_id: null });

  return json({
    ok: true,
    worker_id: workerId,
    released_expired_reservations: typeof released === "number" ? released : null,
    batches,
    ...total,
    queue_health: health ?? null,
    duration_ms: Date.now() - startedAt,
  });
});
