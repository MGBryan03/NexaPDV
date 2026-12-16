import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  isLegacyPlanCode,
  planCyclePrice,
  resolveInvoiceDisplay,
  resolvePlanCardState,
} from "@/lib/subscription-state";

/**
 * Cobrança/upgrade 16/12/2026 (prints): 4 faturas pendentes ao mesmo
 * tempo, fila PIX do superadmin em 0, anual como mensalidade.
 */
const migration = readFileSync(
  "supabase/migrations/202612160004_billing_single_pending_invoice.sql",
  "utf8",
);
const subscriptionService = readFileSync("src/services/subscription.service.ts", "utf8");
const superadminService = readFileSync("src/services/superadmin.service.ts", "utf8");
const minhaAssinatura = readFileSync("src/routes/_authenticated/minha-assinatura.tsx", "utf8");
const superadminPage = readFileSync("src/routes/_authenticated/superadmin.tsx", "utf8");
const edgeApi = readFileSync("supabase/functions/nexapdv-api/index.ts", "utf8");

const sub = {
  plan_code: "essencial",
  status: "active",
  expires_at: "2027-02-01T23:59:59.000Z",
};
const now = new Date("2026-12-16T15:00:00.000Z");

describe("uma fatura pendente por empresa (banco garante)", () => {
  it("índice único parcial de fatura aberta + cancelamento auditado da anterior", () => {
    expect(migration).toContain("uq_saas_invoices_one_open_per_company");
    expect(migration).toContain("WHERE status IN ('pending', 'overdue')");
    expect(migration).toContain("cancelled_superseded");
    expect(migration).toContain("saas_invoice_events");
    // normalização mantém a mais recente e preserva histórico pago
    expect(migration).toContain("ORDER BY i.created_at DESC");
    expect(migration).not.toMatch(/DELETE FROM public\.saas_invoices/);
  });

  it("geração só via RPC que recalcula preço do catálogo (cliente não adultera valor)", () => {
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.request_plan_invoice");
    expect(migration).toContain("v_plan.monthly_price * CASE WHEN v_cycle = 'yearly' THEN 10");
    expect(migration).toContain('DROP POLICY IF EXISTS "inv_insert_pending_own"');
    expect(subscriptionService).toContain('supabase.rpc("request_plan_invoice"');
    expect(subscriptionService).not.toMatch(/from\("saas_invoices"\)\s*\.insert/);
    // pedido idêntico devolve a mesma fatura (duplo clique/renovação antecipada)
    expect(migration).toContain("'reused', true");
  });

  it("plano atual não muda aguardando upgrade (RPC não toca a assinatura)", () => {
    const rpc = migration.slice(
      migration.indexOf("FUNCTION public.request_plan_invoice"),
      migration.indexOf("FUNCTION public.validate_saas_coupon"),
    );
    expect(rpc).not.toContain("UPDATE public.saas_subscriptions");
    const card = resolvePlanCardState({
      subscription: sub,
      invoices: [{ plan_code: "enterprise", status: "pending", kind: "upgrade" }],
      planCode: "essencial",
      now,
    });
    expect(card).toEqual({ isCurrent: true, label: "Renovar Plano Atual", disabled: false });
    const target = resolvePlanCardState({
      subscription: sub,
      invoices: [{ plan_code: "enterprise", status: "pending", kind: "upgrade" }],
      planCode: "enterprise",
      now,
    });
    expect(target.label).toBe("Upgrade aguardando aprovação");
    expect(target.disabled).toBe(true);
    // outro plano continua disponível: gerar substitui a pendente
    const other = resolvePlanCardState({
      subscription: sub,
      invoices: [{ plan_code: "enterprise", status: "pending", kind: "upgrade" }],
      planCode: "pro",
      now,
    });
    expect(other.disabled).toBe(false);
  });
});

describe("anual = total do ano com 2 meses grátis", () => {
  it("preço do ciclo é o total anual, não mensalidade", () => {
    expect(planCyclePrice(100, "yearly")).toEqual({
      total: 1000,
      monthlyEquivalent: 1000 / 12,
      label: "/ano (2 meses grátis)",
    });
    expect(planCyclePrice(159.9, "yearly").total).toBe(1599);
    expect(planCyclePrice(159.9, "monthly").total).toBe(159.9);
    expect(minhaAssinatura).toContain("Total anual cobrado de uma vez no PIX");
    expect(minhaAssinatura).not.toContain("/mês (anual)");
  });

  it("ciclo gravado na fatura e aprovação libera o ano inteiro", () => {
    expect(migration).toContain("billing_cycle text NOT NULL DEFAULT 'monthly'");
    expect(migration).toContain("interval '1 year' ELSE interval '1 month'");
    expect(migration).toContain("billing_cycle = v_inv.billing_cycle");
  });
});

describe("fila do superadmin e revisão auditada", () => {
  it("fila via RPC só nexa_admin com empresa atual→desejado/ciclo/valor/vencimento/nota", () => {
    expect(migration).toContain("FUNCTION public.superadmin_list_pending_invoices");
    expect(migration).toContain("'current_plan_code', s.plan_code");
    expect(migration).toContain("'customer_note', i.customer_note");
    expect(superadminService).toContain('supabase.rpc("superadmin_list_pending_invoices")');
    // causa da fila em 0: select de coluna inexistente removido
    expect(superadminService).not.toContain("companies ( name, document, email )");
    expect(superadminPage).toContain("pendingInvoicesError");
    expect(superadminPage).toContain("Comprovante/observação do cliente");
  });

  it("aprovar/recusar/cancelar exige justificativa, audita e é idempotente", () => {
    expect(migration).toContain("FUNCTION public.superadmin_review_invoice");
    expect(migration).toContain("length(v_just) < 10");
    expect(migration).toContain("'INVOICE_' || upper(v_decision)");
    expect(migration).toContain("own_company");
    expect(migration).toContain("'already_paid', true");
    expect(migration).toContain("platform_staff");
    expect(superadminService).toContain('supabase.rpc("superadmin_review_invoice"');
    expect(superadminPage).toContain("handleReviewInvoice");
    // aprovação antiga por update direto (no-op sem policy) removida
    expect(subscriptionService).not.toContain("processPaymentWebhookEvent");
    expect(superadminService).not.toContain("approveSaasInvoicePayment");
  });

  it("vencimento da licença empilha sobre o período vigente e bate com a fatura", () => {
    expect(migration).toContain("v_base := CASE WHEN v_sub.expires_at IS NOT NULL");
    expect(migration).toContain("v_new_expires := v_base + v_interval");
    expect(migration).toContain("status = 'paid', paid_at = now()");
  });
});

describe("varredura: cupom, vencida, downgrade, legado, webhook", () => {
  it("cupom consumido atomicamente na fatura, sem reuso e liberado ao cancelar", () => {
    expect(migration).toContain("billing_validate_coupon");
    expect(migration).toContain("já foi utilizado por esta empresa");
    expect(migration).toContain("billing_release_coupon");
    expect(migration).toContain("used_count = used_count + 1");
    expect(migration).toContain('DROP POLICY IF EXISTS "saas_coupons_read_auth"');
    expect(subscriptionService).toContain('supabase.rpc("validate_saas_coupon"');
    expect(subscriptionService).not.toMatch(/used_count\s*:/);
  });

  it("fatura vencida expira em 7 dias em vez de pendente eterna", () => {
    expect(migration).toContain("due_date < now() - interval '7 days'");
    expect(migration).toContain("cancelled_expired");
    expect(migration).toContain("SET status = 'overdue'");
  });

  it("downgrade aprovado agenda p/ fim do ciclo pago, sem corte imediato", () => {
    expect(migration).toContain("scheduled_plan_code");
    expect(migration).toContain("scheduled_plan_effective_at = v_base");
    expect(migration).toContain("SCHEDULED_DOWNGRADE_APPLIED");
    const display = resolveInvoiceDisplay({
      subscription: { ...sub, plan_code: "business" },
      invoice: { plan_code: "pro", status: "pending", kind: "downgrade" },
      now,
    });
    expect(display.kind).toBe("downgrade");
    expect(display.note).toContain("sem corte imediato");
  });

  it("legado Profissional/Essencial antigo sai de venda; histórico identificado", () => {
    expect(migration).toContain("UPDATE public.saas_plans SET active = false");
    expect(migration).toContain("monthly_price = 159.90");
    expect(isLegacyPlanCode("profissional")).toBe(true);
    expect(isLegacyPlanCode("pro")).toBe(false);
    expect(minhaAssinatura).toContain("plano legado, fora de venda");
    const cancelled = resolveInvoiceDisplay({
      subscription: sub,
      invoice: {
        plan_code: "profissional",
        status: "cancelled",
        cancelled_reason: "Substituída por nova fatura.",
      },
      now,
    });
    expect(cancelled).toMatchObject({ kind: "cancelled", showPix: false });
    expect(cancelled.note).toContain("Substituída");
  });

  it("webhook baixa pela mesma RPC idempotente com status canônico", () => {
    expect(edgeApi).toContain("billing_webhook_apply_invoice");
    expect(edgeApi).not.toContain("current_period_end:");
    expect(migration).toContain("auth.role(), '') <> 'service_role'");
    expect(migration).toContain("status = 'suspended'");
  });

  it("auto-renew e comprovante/cancelamento do cliente via RPC auditada", () => {
    expect(subscriptionService).toContain('supabase.rpc("set_subscription_auto_renew"');
    expect(subscriptionService).toContain('supabase.rpc("set_invoice_customer_note"');
    expect(subscriptionService).toContain('supabase.rpc("cancel_my_pending_invoice"');
    expect(minhaAssinatura).toContain("Cancelar esta fatura");
  });
});
