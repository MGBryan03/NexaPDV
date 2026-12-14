import { describe, expect, it } from "vitest";
import {
  buildOutboxEnvelope,
  deriveOutboxEventStatus,
  outboxBackoffSeconds,
  outboxEndpointSubscribes,
  outboxIsPermanentFailure,
  outboxOrderingBlocked,
  signOutboxPayload,
} from "@/lib/outbox-rules";

describe("Fase 38.12 — Outbox: backoff e falha permanente", () => {
  it("backoff exponencial 30s→60s→120s com teto de 1h", () => {
    expect(outboxBackoffSeconds(1)).toBe(30);
    expect(outboxBackoffSeconds(2)).toBe(60);
    expect(outboxBackoffSeconds(3)).toBe(120);
    expect(outboxBackoffSeconds(4)).toBe(240);
    expect(outboxBackoffSeconds(5)).toBe(480);
    expect(outboxBackoffSeconds(20)).toBe(3600);
    expect(outboxBackoffSeconds(0)).toBe(30);
  });

  it("410/SSRF/payload grande são permanentes; 5xx/408/429/rede fazem retry", () => {
    expect(outboxIsPermanentFailure(410, "HTTP_410")).toBe(true);
    expect(outboxIsPermanentFailure(0, "SSRF_BLOCKED_TARGET")).toBe(true);
    expect(outboxIsPermanentFailure(413, "PAYLOAD_TOO_LARGE")).toBe(true);
    expect(outboxIsPermanentFailure(500, "HTTP_500")).toBe(false);
    expect(outboxIsPermanentFailure(408, "HTTP_408")).toBe(false);
    expect(outboxIsPermanentFailure(429, "HTTP_429")).toBe(false);
    expect(outboxIsPermanentFailure(404, "HTTP_404")).toBe(false);
    expect(outboxIsPermanentFailure(0, "DELIVERY_FETCH_ERROR")).toBe(false);
    expect(outboxIsPermanentFailure(null, null)).toBe(false);
  });
});

describe("Fase 38.12 — Outbox: assinatura de endpoint", () => {
  it("events da tela assinam só o que foi escolhido", () => {
    expect(outboxEndpointSubscribes(["sale.created"], [], "sale.created")).toBe(true);
    expect(outboxEndpointSubscribes(["sale.created"], [], "order.created")).toBe(false);
    expect(outboxEndpointSubscribes([], [], "sale.created")).toBe(false);
    expect(outboxEndpointSubscribes(null, null, "sale.created")).toBe(false);
  });

  it("allowed_scopes da API tem precedência sobre events", () => {
    expect(outboxEndpointSubscribes(["sale.created"], ["order.created"], "sale.created")).toBe(
      false,
    );
    expect(outboxEndpointSubscribes(["sale.created"], ["order.created"], "order.created")).toBe(
      true,
    );
  });

  it("'*' e 'webhooks:manage' recebem tudo", () => {
    expect(outboxEndpointSubscribes(["*"], [], "sale.refunded")).toBe(true);
    expect(outboxEndpointSubscribes([], ["webhooks:manage"], "stock.updated")).toBe(true);
  });
});

describe("Fase 38.12 — Outbox: estado do evento por destinatário", () => {
  it("sem destinatário é no_subscriber, nunca delivered", () => {
    expect(deriveOutboxEventStatus([])).toBe("no_subscriber");
  });

  it("quem confirmou não mascara quem falhou (e vice-versa)", () => {
    expect(deriveOutboxEventStatus(["delivered", "delivered"])).toBe("delivered");
    expect(deriveOutboxEventStatus(["delivered", "failed"])).toBe("failed");
    expect(deriveOutboxEventStatus(["delivered", "dead_letter"])).toBe("dead_letter");
    expect(deriveOutboxEventStatus(["delivered", "pending"])).toBe("pending");
    expect(deriveOutboxEventStatus(["delivered", "processing"])).toBe("processing");
    expect(deriveOutboxEventStatus(["cancelled", "delivered"])).toBe("delivered");
    expect(deriveOutboxEventStatus(["cancelled"])).toBe("delivered");
  });

  it("ordenação por agregado: anterior aguardando bloqueia; terminal não", () => {
    expect(outboxOrderingBlocked(["pending"])).toBe(true);
    expect(outboxOrderingBlocked(["processing"])).toBe(true);
    expect(outboxOrderingBlocked(["failed"])).toBe(true);
    expect(outboxOrderingBlocked(["delivered", "dead_letter", "cancelled"])).toBe(false);
    expect(outboxOrderingBlocked([])).toBe(false);
  });
});

describe("Fase 38.12 — Outbox: envelope e assinatura", () => {
  it("envelope carrega id de idempotência, sequência e agregado", () => {
    const body = buildOutboxEnvelope({
      eventId: "evt-1",
      eventType: "sale.created",
      companyId: "empresa-1",
      createdAt: "2026-12-13T12:00:00.000Z",
      sequence: 42,
      aggregateType: "sale",
      aggregateId: "venda-1",
      data: { total: 100 },
    });
    expect(JSON.parse(body)).toEqual({
      id: "evt-1",
      event: "sale.created",
      company_id: "empresa-1",
      created_at: "2026-12-13T12:00:00.000Z",
      sequence: 42,
      aggregate: { type: "sale", id: "venda-1" },
      data: { total: 100 },
    });
  });

  it("assinatura HMAC-SHA256 de timestamp.body confere com vetor conhecido", async () => {
    // Vetor calculado fora da implementação (HMAC-SHA256 clássico).
    await expect(signOutboxPayload("whsec_test", "1700000000", '{"id":"evt-1"}')).resolves.toBe(
      "5056f09710e0bebdbcd623bb1a7714db4eac94f18745b31b96dd55a69f444e14",
    );
    // Segredo ou corpo diferentes mudam a assinatura.
    await expect(
      signOutboxPayload("whsec_outro", "1700000000", '{"id":"evt-1"}'),
    ).resolves.not.toBe("5056f09710e0bebdbcd623bb1a7714db4eac94f18745b31b96dd55a69f444e14");
  });
});
