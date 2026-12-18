import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Auditoria Revisão 9 §5.1–§5.4/§6.3/§7/§8/§9 — guardas estruturais.
 * A prova transacional vive em scripts/billing-rev8-real-pg.mjs
 * (job billing-database) e no harness da cópia.
 */
const migration = readFileSync(
  "supabase/migrations/202612170001_audit_rev9_license_state_link.sql",
  "utf8",
);
const billingPg = readFileSync("scripts/billing-rev8-real-pg.mjs", "utf8");
const phase39Pg = readFileSync("scripts/phase39-real-pg-concurrency.mjs", "utf8");
const harness = readFileSync("supabase/implantacao-oficial/harness-copia.mjs", "utf8");
const vps = readFileSync("docs/IMPLANTACAO-VPS-SABADO.md", "utf8");
const janela = readFileSync("docs/IMPLANTACAO-6-JANELA-BAR-DO-NALDO.md", "utf8");

describe("Rev9 §5.2 papéis idempotentes nos scripts PostgreSQL real", () => {
  it("nenhum CREATE ROLE direto; criação só se ausente em pg_roles", () => {
    for (const script of [billingPg, phase39Pg]) {
      expect(script).not.toMatch(/^\s*CREATE ROLE anon;/m);
      expect(script).toContain("IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r)");
      expect(script).toContain("CREATE SCHEMA IF NOT EXISTS auth;");
    }
  });
});

describe("Rev9 §5.3 get_company_license_state exige vínculo", () => {
  it("perfil ativo da empresa ou superadmin; anon bloqueado; internos preservados", () => {
    expect(migration).toContain("auth.role(), 'authenticated') = 'anon'");
    expect(migration).toContain("NOT public.is_nexa_admin()");
    expect(migration).toContain("up.id = auth.uid()");
    expect(migration).toContain("up.company_id = _company_id");
    expect(migration).toContain("lower(coalesce(up.status, 'pendente')) = 'ativo'");
    expect(migration).toContain(
      "REVOKE ALL ON FUNCTION public.get_company_license_state(uuid) FROM PUBLIC, anon;",
    );
    expect(migration).toContain(
      "GRANT EXECUTE ON FUNCTION public.get_company_license_state(uuid) TO authenticated, service_role;",
    );
  });

  it("cenários provados no script PostgreSQL real", () => {
    for (const label of [
      "Rev9 licenca: caixa da propria empresa permite",
      "Rev9 licenca: gerente da propria empresa permite",
      "Rev9 licenca: caixa de outra empresa bloqueia",
      "Rev9 licenca: superadmin permite qualquer empresa",
      "Rev9 licenca: service_role interno permite",
      "Rev9 licenca: anon bloqueia",
    ]) {
      expect(billingPg).toContain(label);
    }
  });
});

describe("Rev9 §5.4 licença do Bar do Naldo no harness", () => {
  it("exatamente 1 Essencial R$100 ativa, sem faturas fictícias", () => {
    const nMig = readdirSync("supabase/migrations").filter((f) => f.endsWith(".sql")).length;
    expect(harness).toContain(`const EXPECTED_MIGRATIONS = ${nMig};`);
    expect(harness).toContain(
      "exatamente 1 assinatura Essencial R$100 ativa, sem faturas ficticias",
    );
    expect(janela).toContain("Vencimento = decisão do Miguel na janela");
  });
});

describe("Rev9 §6.3/§7/§8/§9 roteiros da janela", () => {
  it("Nginx existente, sem troca de DNS; Caddy só contingência", () => {
    expect(vps).toContain("Proxy reverso: Nginx existente (Rev9 §6.3 + Rev10 §5.2/§5.3)");
    expect(vps).toContain("Caddy só como contingência");
    expect(janela).toContain("DNS preservado");
  });

  it("snapshot novo sexta cobrindo a janela; manutenção/congelamento no início", () => {
    expect(vps).toContain("Snapshot NOVO da VPS na sexta (Rev9 §7)");
    expect(janela).toContain("Manutenção 503 do Nginx ligada + congelamento efetivo total");
    expect(janela).toContain("gravações diretas no");
    expect(janela).toContain("Restauração isolada do backup definitivo");
  });

  it("anomalias históricas preservadas, sem correção automática", () => {
    expect(janela).toContain("Anomalias históricas preservadas, sem correção automática");
  });
});
