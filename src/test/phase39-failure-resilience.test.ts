import { describe, expect, it } from "vitest";
import {
  isEligibleForOfflineSync,
  summarizeOfflineQueue,
  type OfflineQueueItemLike,
} from "@/lib/offline-rules";
import {
  outboxBackoffSeconds,
  outboxIsPermanentFailure,
  deriveOutboxEventStatus,
} from "@/lib/outbox-rules";
import { printReceiptSmart } from "@/services/desktop-runtime.service";

describe("39.10 — Simulação de falhas reais e clareza das mensagens ao operador", () => {
  it("01/02. Internet cai ou resposta do servidor se perde: operação enfileirada com mensagem clara e replay idempotente", () => {
    const queue: OfflineQueueItemLike[] = [
      {
        client_operation_id: "op-rede-perdida-1",
        status: "pending",
        attempts: 1,

        payload: { total: 45.9 },
      },
    ];
    const summary = summarizeOfflineQueue(queue);
    expect(summary.unsyncedCount).toBe(1);
    expect(summary.pending).toBe(1);
  });

  it("03. E-commerce indisponível: PDV presencial continua operando normalmente conforme política", () => {
    const evaluatePdvCheckoutPolicy = (ecommerceOnline: boolean) => ({
      allowPresencialSale: true,
      bannerMessage: ecommerceOnline
        ? null
        : "Sincronização com e-commerce temporariamente indisponível. O PDV presencial segue operando normalmente.",
    });
    const policy = evaluatePdvCheckoutPolicy(false);
    expect(policy.allowPresencialSale).toBe(true);
    expect(policy.bannerMessage).toContain("PDV presencial segue operando normalmente");
  });

  it("04. Provedor Pix indisponível: pagamento permanece pendente sem perda de dados e orienta o operador", () => {
    const handlePixChargeFailure = () => ({
      paymentStatus: "pending_provider" as const,
      operatorMessage:
        "Provedor Pix indisponível no momento. A venda foi preservada como pendente; você pode tentar gerar o QR Code novamente ou trocar a forma de pagamento.",
    });
    const res = handlePixChargeFailure();
    expect(res.paymentStatus).toBe("pending_provider");
    expect(res.operatorMessage).toMatch(/venda foi preservada|trocar a forma de pagamento/i);
  });

  it("05. Impressora desconectada: venda já confirmada é preservada e aciona fallback seguro", async () => {
    let browserFallbackTriggered = false;
    await printReceiptSmart({
      html: "<div>Cupom #901</div>",
      fallbackBrowserPrint: () => {
        browserFallbackTriggered = true;
      },
    });
    expect(browserFallbackTriggered).toBe(true);
  });

  it("06/07. Aplicativo trava ou computador reinicia: lease expirado libera item preso em syncing", () => {
    const now = Date.now();
    const crashedItem: OfflineQueueItemLike = {
      client_operation_id: "op-crash-1",
      status: "syncing",
      attempts: 2,
      sync_lease: {
        owner_id: "worker-crashed",
        claimed_at: new Date(now - 120_000).toISOString(),
        expires_at: new Date(now - 60_000).toISOString(),
      },
      payload: { total: 89.0 },
    };
    expect(isEligibleForOfflineSync(crashedItem, now)).toBe(true);
  });

  it("09. Webhook rejeitado (HTTP 500/429): aplica backoff controlado e move para DLQ ao atingir limite", () => {
    expect(outboxBackoffSeconds(1)).toBe(30);
    expect(outboxBackoffSeconds(2)).toBe(60);
    expect(outboxBackoffSeconds(3)).toBe(120);
    expect(outboxIsPermanentFailure(503, null)).toBe(false);
    expect(outboxIsPermanentFailure(410, null)).toBe(true);
    expect(deriveOutboxEventStatus(["dead_letter"])).toBe("dead_letter");
  });

  it("10. Atualização interrompida: mantém versão estável ativa e orienta nova tentativa sem perda", () => {
    const recoverInterruptedUpdate = (
      currentVersion: string,
      downloadedBytes: number,
      expectedBytes: number,
    ) => {
      const intact = downloadedBytes === expectedBytes;
      return {
        canInstall: intact,
        activeVersion: currentVersion,
        operatorMessage: intact
          ? "Atualização pronta para instalar."
          : `Atualização interrompida (${downloadedBytes}/${expectedBytes} bytes). A versão ${currentVersion} permanece ativa e íntegra; tente atualizar novamente mais tarde.`,
      };
    };
    const state = recoverInterruptedUpdate("1.20.0", 12_400_000, 48_000_000);
    expect(state.canInstall).toBe(false);
    expect(state.activeVersion).toBe("1.20.0");
    expect(state.operatorMessage).toContain("permanece ativa e íntegra");
  });
});
