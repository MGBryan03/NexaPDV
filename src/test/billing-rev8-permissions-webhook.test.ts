import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Auditoria Revisão 8 §5.1–§5.5/§6: permissões comerciais por cargo,
 * webhook desabilitado com correções seguras, ordem única de locks,
 * harness às 68 e testes transacionais em PostgreSQL real.
 * A prova transacional/concorrência vive em
 * scripts/billing-rev8-real-pg.mjs (CI, banco isolado); aqui ficam as
 * guardas estruturais contra regressão.
 */
const migration = readFileSync(
  "supabase/migrations/202612160005_billing_rev8_permissions_webhook_locks.sql",
  "utf8",
);
const edgeApi = readFileSync("supabase/functions/nexapdv-api/index.ts", "utf8");
const harness = readFileSync("supabase/implantacao-oficial/harness-copia.mjs", "utf8");
const pgScript = readFileSync("scripts/billing-rev8-real-pg.mjs", "utf8");
const workflow = readFileSync("docs/ci/ci-quality-gate.yml", "utf8");
const doc = readFileSync("docs/COBRANCA-RECONCILIACAO-E-WEBHOOK.md", "utf8");
const minhaAssinatura = readFileSync("src/routes/_authenticated/minha-assinatura.tsx", "utf8");

describe("§5.1 harness acompanha o total de migrations", () => {
  it("EXPECTED_MIGRATIONS = arquivos SQL (70 com a QA70)", () => {
    const files = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql"));
    expect(files).toHaveLength(70);
    expect(harness).toContain("const EXPECTED_MIGRATIONS = 70;");
  });
});

describe("§5.2 permissões comerciais por cargo no backend", () => {
  it("assert por modo: read proprietário+gerente, write só proprietário (+superadmin)", () => {
    expect(migration).toContain("billing_assert_company_actor(\n  _company_id uuid, _mode text");
    expect(migration).toContain(
      "_mode = 'read' AND v_role IN ('proprietario', 'owner', 'gerente', 'manager')",
    );
    expect(migration).toContain("_mode = 'write' AND v_role IN ('proprietario', 'owner')");
    expect(migration).toContain("billing_actor_role");
  });

  it("escritas comerciais exigem write; consulta/reconcile exige read", () => {
    for (const fn of [
      "request_plan_invoice",
      "validate_saas_coupon",
      "set_invoice_customer_note",
      "cancel_my_pending_invoice",
      "set_subscription_auto_renew",
    ]) {
      const slice = migration.slice(migration.indexOf(`FUNCTION public.${fn}`));
      expect(slice.slice(0, 1600)).toContain("billing_assert_company_actor");
      expect(slice.slice(0, 1600)).toContain("'write'");
    }
    const reconcile = migration.slice(migration.indexOf("FUNCTION public.reconcile_my_billing"));
    expect(reconcile.slice(0, 500)).toContain("'read'");
  });

  it("RLS de leitura comercial por cargo (caixa/estoquista/financeiro fora)", () => {
    expect(migration).toContain("billing_actor_can_read(company_id)");
    expect(migration).toContain('"sub_select_billing_readers"');
    expect(migration).toContain('"inv_select_billing_readers"');
    expect(migration).toContain("billing_actor_can_read_settings()");
    // aprovar continua só superadmin
    expect(migration).toContain("Apenas Administrador Nexa (platform_staff) revisa pagamentos.");
  });

  it("tela reflete: gerente consulta, controles de escrita desabilitados", () => {
    expect(minhaAssinatura).toContain("canWriteBilling");
    expect(minhaAssinatura).toContain("consultando a assinatura como gerente");
  });
});

describe("§5.3/§5.4 reconciliação manual e webhook desabilitado", () => {
  it("procedimento documentado: nunca ignorar, nunca ativar automaticamente", () => {
    expect(doc).toContain("nunca ativa nada automaticamente");
    expect(doc).toContain("Reconciliação manual");
    expect(doc).toContain("crédito ou devolução");
    expect(doc).toContain("valor incorreto");
    expect(doc).toContain("DESABILITADO");
  });

  it("três travas do webhook: env, segredo e flag no banco", () => {
    expect(edgeApi).toContain('SAAS_BILLING_WEBHOOK_ENABLED") === "true"');
    expect(edgeApi).toContain("SAAS_WEBHOOK_DISABLED");
    expect(migration).toContain("WEBHOOK_DISABLED");
    expect(migration).toContain("webhook_active");
  });

  it("evento registrado antes, company confrontada, fora de ordem ignorado", () => {
    const rpc = migration.slice(migration.indexOf("FUNCTION public.billing_webhook_apply_invoice"));
    expect(rpc.indexOf("INSERT INTO public.payment_webhook_events")).toBeLessThan(
      rpc.indexOf("billing_apply_paid_invoice(_invoice_id"),
    );
    expect(rpc).toContain("ON CONFLICT (scope, provider_code, provider_event_id) DO NOTHING");
    expect(rpc).toContain("COMPANY_MISMATCH");
    expect(rpc).toContain("ignored_out_of_order");
    expect(rpc).toContain("INVOICE_NOT_OPEN_MANUAL_RECONCILIATION");
    // registro pós-processamento removido da Edge (erro != duplicado)
    expect(edgeApi).not.toContain("idempotent_replay: true, applied");
    expect(edgeApi).toContain("_company_id: companyId");
  });
});

describe("§5.5/§6 locks e testes em PostgreSQL real", () => {
  it("ordem única assinatura -> fatura declarada e aplicada na baixa/revisão", () => {
    expect(migration).toContain("assinatura -> fatura -> cupom");
    const apply = migration.slice(migration.indexOf("FUNCTION public.billing_apply_paid_invoice"));
    expect(apply.indexOf("FROM public.saas_subscriptions")).toBeLessThan(
      apply.indexOf("FROM public.saas_invoices WHERE id = _invoice_id FOR UPDATE"),
    );
  });

  it("script PG real cobre cargos, transacional, webhook e concorrência; CI executa", () => {
    for (const label of [
      "gerente NÃO solicita upgrade",
      "aprovação idempotente",
      "anual Pro = total 1599.00",
      "downgrade aplicado no fim do ciclo",
      "webhook desabilitado recusa",
      "duas solicitações idênticas: 1 fatura aberta",
      "aprovação simultânea: 1 baixa, 1 extensão",
      "consumo simultâneo do último cupom",
    ]) {
      expect(pgScript).toContain(label);
    }
    // Rev9 §5.1: corpo EXECUTÁVEL (linhas não-comentário) de docs/ci
    // contém o job billing-database rodando o script + artifact;
    // menção só em comentário reprova aqui.
    const body = workflow
      .split("\n")
      .filter((line) => line.trim() !== "" && !line.trim().startsWith("#"))
      .join("\n");
    expect(body).toContain("billing-database:");
    expect(body).toContain("node scripts/billing-rev8-real-pg.mjs | tee billing-rev8-report.txt");
    expect(body).toContain("BILLING_PG_HOST: 127.0.0.1");
    expect(body).toContain("name: billing-database-report");
    expect(body).toContain("needs: [quality, database, billing-database, e2e]");
  });
});
