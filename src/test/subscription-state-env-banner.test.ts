import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { shouldShowEnvironmentBanner } from "@/lib/env";
import {
  resolveInvoiceDisplay,
  resolvePlanCardState,
  type InvoiceLike,
  type SubscriptionLike,
} from "@/lib/subscription-state";

const NOW = new Date("2026-12-15T12:00:00-03:00");
const PLANS = ["essencial", "pro", "business", "enterprise"];

describe("faixa de ambiente — fail-safe (produção nunca exibe faixa de dev)", () => {
  const devUrl = "https://egfnckltqroptiefzacz.supabase.co";
  const prodUrl = "https://ynmigmkgvcdlzwhcoejn.supabase.co";

  it("development explícito + projeto dev conhecido mostra", () => {
    expect(shouldShowEnvironmentBanner({ appEnvRaw: "development", supabaseUrl: devUrl })).toBe(
      true,
    );
    expect(
      shouldShowEnvironmentBanner({
        appEnvRaw: "development",
        supabaseUrl: devUrl,
        supabaseProjectRef: "egfnckltqroptiefzacz",
      }),
    ).toBe(true);
  });

  it("produção nunca mostra, mesmo com URL de dev por engano", () => {
    expect(shouldShowEnvironmentBanner({ appEnvRaw: "production", supabaseUrl: prodUrl })).toBe(
      false,
    );
    expect(shouldShowEnvironmentBanner({ appEnvRaw: "production", supabaseUrl: devUrl })).toBe(
      false,
    );
    expect(shouldShowEnvironmentBanner({ appEnvRaw: "prod", supabaseUrl: devUrl })).toBe(false);
  });

  it("ausente/desconhecido/divergente não mostra (dúvida = sem faixa)", () => {
    expect(shouldShowEnvironmentBanner({ supabaseUrl: devUrl })).toBe(false);
    expect(shouldShowEnvironmentBanner({ appEnvRaw: "", supabaseUrl: devUrl })).toBe(false);
    expect(shouldShowEnvironmentBanner({ appEnvRaw: "dev", supabaseUrl: devUrl })).toBe(false);
    expect(shouldShowEnvironmentBanner({ appEnvRaw: "development" })).toBe(false);
    expect(shouldShowEnvironmentBanner({ appEnvRaw: "development", supabaseUrl: prodUrl })).toBe(
      false,
    );
    expect(
      shouldShowEnvironmentBanner({
        appEnvRaw: "development",
        supabaseUrl: devUrl,
        supabaseProjectRef: "ynmigmkgvcdlzwhcoejn",
      }),
    ).toBe(false);
  });

  it("staging só com projeto isolado declarado igual ao da URL", () => {
    const stagingUrl = "https://abcdefghijklmnopqrst.supabase.co";
    expect(
      shouldShowEnvironmentBanner({
        appEnvRaw: "staging",
        supabaseUrl: stagingUrl,
        supabaseProjectRef: "abcdefghijklmnopqrst",
      }),
    ).toBe(true);
    expect(shouldShowEnvironmentBanner({ appEnvRaw: "staging", supabaseUrl: stagingUrl })).toBe(
      false,
    );
    expect(
      shouldShowEnvironmentBanner({
        appEnvRaw: "staging",
        supabaseUrl: prodUrl,
        supabaseProjectRef: "ynmigmkgvcdlzwhcoejn",
      }),
    ).toBe(false);
  });

  it("__root usa a condição fail-safe, não !isProduction", () => {
    const root = readFileSync("src/routes/__root.tsx", "utf8");
    expect(root).toContain("appEnv.showEnvironmentBanner");
    expect(root).not.toContain("!appEnv.isProduction");
  });
});

describe("/minha-assinatura — estado fatura x assinatura", () => {
  const essencialAtivo: SubscriptionLike = {
    plan_code: "essencial",
    status: "active",
    expires_at: "2026-12-18T12:00:00-03:00",
  };

  it("caso dos prints: Essencial ativo + fatura pendente do mesmo plano é renovação", () => {
    const invoice: InvoiceLike = {
      plan_code: "essencial",
      status: "pending",
      due_date: "2026-12-18T12:00:00-03:00",
    };
    const display = resolveInvoiceDisplay({
      subscription: essencialAtivo,
      invoice,
      now: NOW,
    });
    expect(display.kind).toBe("renewal");
    expect(display.badgeLabel).toBe("Renovação pendente");
    expect(display.pixTitle).toContain("renovar");
    expect(display.pixTitle).not.toContain("liberar");
    expect(display.note).toContain("já está ativo");

    const cards = PLANS.map((planCode) =>
      resolvePlanCardState({
        subscription: essencialAtivo,
        invoices: [invoice],
        planCode,
        now: NOW,
      }),
    );
    expect(cards[0]).toEqual({ isCurrent: true, label: "Plano Atual — Ativo", disabled: true });
    for (const card of cards.slice(1)) {
      expect(card.label).toBe("Mudar para este Plano");
      expect(card.disabled).toBe(false);
    }
    expect(cards.some((card) => card.label === "Aguardando Aprovação")).toBe(false);
  });

  it("Essencial ativo + fatura do mesmo plano paga: só histórico, cards livres", () => {
    const invoice: InvoiceLike = { plan_code: "essencial", status: "paid" };
    const display = resolveInvoiceDisplay({ subscription: essencialAtivo, invoice, now: NOW });
    expect(display).toMatchObject({ kind: "paid", badgeLabel: "Pago", showPix: false });
    expect(
      resolvePlanCardState({
        subscription: essencialAtivo,
        invoices: [invoice],
        planCode: "essencial",
        now: NOW,
      }),
    ).toEqual({ isCurrent: true, label: "Renovar Plano Atual", disabled: false });
    expect(
      resolvePlanCardState({
        subscription: essencialAtivo,
        invoices: [invoice],
        planCode: "pro",
        now: NOW,
      }).disabled,
    ).toBe(false);
  });

  it("upgrade pendente: só o card alvo aguarda; atual segue ativo", () => {
    const invoice: InvoiceLike = { plan_code: "pro", status: "pending" };
    const display = resolveInvoiceDisplay({ subscription: essencialAtivo, invoice, now: NOW });
    expect(display.kind).toBe("plan_change");
    expect(display.badgeLabel).toBe("Upgrade aguardando aprovação");
    expect(display.pixTitle).toContain("PRO");
    expect(display.note).toContain("segue ativo");

    const byPlan = Object.fromEntries(
      PLANS.map((planCode) => [
        planCode,
        resolvePlanCardState({
          subscription: essencialAtivo,
          invoices: [invoice],
          planCode,
          now: NOW,
        }),
      ]),
    );
    expect(byPlan.essencial.label).toBe("Renovar Plano Atual");
    expect(byPlan.pro).toMatchObject({ label: "Upgrade aguardando aprovação", disabled: true });
    expect(byPlan.business).toMatchObject({ label: "Mudar para este Plano", disabled: false });
    expect(byPlan.enterprise.disabled).toBe(false);
  });

  it("sem assinatura: fatura pendente é ativação e só o alvo aguarda", () => {
    const invoice: InvoiceLike = { plan_code: "essencial", status: "pending" };
    const display = resolveInvoiceDisplay({ subscription: null, invoice, now: NOW });
    expect(display).toMatchObject({ kind: "activation", badgeLabel: "Aguardando Aprovação" });
    expect(display.pixTitle).toContain("liberar");
    expect(
      resolvePlanCardState({ subscription: null, invoices: [invoice], planCode: "essencial" }),
    ).toMatchObject({ label: "Aguardando Aprovação", disabled: true });
    expect(
      resolvePlanCardState({ subscription: null, invoices: [], planCode: "pro" }),
    ).toMatchObject({ label: "Escolher este Plano", disabled: false });
  });

  it("superadmin vendo a empresa: mesmo estado coerente, sem 'liberar' plano ativo", () => {
    const invoice: InvoiceLike = { plan_code: "essencial", status: "pending" };
    for (const planCode of PLANS) {
      const card = resolvePlanCardState({
        subscription: essencialAtivo,
        invoices: [invoice],
        planCode,
        viewerIsSuperadmin: true,
        now: NOW,
      });
      expect(card.label).not.toBe("Aguardando Aprovação");
    }
    expect(
      resolvePlanCardState({
        subscription: essencialAtivo,
        invoices: [invoice],
        planCode: "essencial",
        viewerIsSuperadmin: true,
        now: NOW,
      }).label,
    ).toBe("Plano Atual — Ativo");
  });

  it("Naldo pós-virada: Essencial ativo sem fatura, sem QR e sem bloqueio", () => {
    const naldo: SubscriptionLike = {
      plan_code: "essencial",
      status: "active",
      expires_at: null,
    };
    expect(
      resolvePlanCardState({ subscription: naldo, invoices: [], planCode: "essencial", now: NOW }),
    ).toEqual({ isCurrent: true, label: "Renovar Plano Atual", disabled: false });
    for (const planCode of PLANS.slice(1)) {
      expect(
        resolvePlanCardState({ subscription: naldo, invoices: [], planCode, now: NOW }),
      ).toMatchObject({ label: "Mudar para este Plano", disabled: false });
    }
  });

  it("página não usa mais o bloqueio global hasPendingPayment", () => {
    const page = readFileSync("src/routes/_authenticated/minha-assinatura.tsx", "utf8");
    expect(page).not.toContain("hasPendingPayment");
    expect(page).toContain("resolvePlanCardState");
    expect(page).toContain("resolveInvoiceDisplay");
    expect(page).not.toContain("Pague via PIX para liberar seu plano");
  });
});
