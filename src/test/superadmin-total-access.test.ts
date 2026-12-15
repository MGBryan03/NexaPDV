import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  canAdvertise,
  COMMERCIAL_MODULES,
  evaluateFeatureAccess,
  resolveFeatureAccess,
  resolveFeatureReadAccess,
  type FeatureAccessContext,
} from "@/lib/commercial-catalog";

// Superadmin total (ordem do Miguel, 15/12/2026): o superadmin Nexa
// legítimo acessa todos os módulos sem restrição de plano/flag/canal/
// licença; proprietário comum continua exatamente como antes.

const ALL_MODULES = COMMERCIAL_MODULES.map((m) => m.id);

// Pior cenário comercial: stable, nenhuma flag individual, plano sem
// módulo nenhum, licença sem escrita, sem autorização offline.
const worstCase: FeatureAccessContext = {
  channel: "stable",
  enabledModules: [],
  planModules: [],
  licenseCanWrite: false,
  offlineAuthorized: false,
  userAuthorized: true,
  companyActive: true,
};

describe("Superadmin total — front (política única)", () => {
  it("superadmin acessa TODOS os módulos do catálogo no pior cenário (inclusive fiscal/offline/desktop)", () => {
    const ctx = { ...worstCase, isSuperadmin: true };
    for (const feature of ALL_MODULES) {
      expect(resolveFeatureAccess(feature, ctx), feature).toBe(true);
      expect(resolveFeatureReadAccess(feature, ctx), feature).toBe(true);
      expect(evaluateFeatureAccess(feature, ctx).reason, feature).toBeNull();
    }
    // Aliases legados também.
    for (const feature of ["fiscal", "sales", "integrations", "desktop", "offline"]) {
      expect(resolveFeatureAccess(feature, ctx), feature).toBe(true);
    }
  });

  it("superadmin sem empresa vinculada ainda monta as telas (dado falha honestamente depois)", () => {
    const ctx = { ...worstCase, isSuperadmin: true, companyActive: false };
    expect(resolveFeatureAccess("pdv", ctx)).toBe(true);
    expect(resolveFeatureAccess("nexa_fiscal", ctx)).toBe(true);
  });

  it("proprietário comum no mesmo cenário continua bloqueado em tudo", () => {
    for (const feature of ALL_MODULES) {
      expect(resolveFeatureAccess(feature, worstCase), feature).toBe(false);
      expect(resolveFeatureAccess(feature, { ...worstCase, isSuperadmin: false }), feature).toBe(
        false,
      );
    }
  });

  it("cenário do print (ESSENCIAL): PDV do plano libera, resto não; superadmin libera tudo", () => {
    const essencial: FeatureAccessContext = {
      channel: "stable",
      enabledModules: [],
      planModules: ["pdv", "estoque", "caixa", "compras", "financeiro", "relatorios"],
      licenseCanWrite: true,
      offlineAuthorized: false,
      userAuthorized: true,
      companyActive: true,
    };
    expect(resolveFeatureAccess("pdv", essencial)).toBe(true);
    for (const feature of [
      "crm",
      "operacoes",
      "nexa_connect",
      "nexacommerce",
      "nexa_fiscal",
      "offline",
    ]) {
      expect(resolveFeatureAccess(feature, essencial), feature).toBe(false);
      expect(resolveFeatureAccess(feature, { ...essencial, isSuperadmin: true }), feature).toBe(
        true,
      );
    }
  });

  it("usuário inativo e módulo desconhecido continuam bloqueados, mesmo superadmin", () => {
    expect(
      resolveFeatureAccess("pdv", { ...worstCase, isSuperadmin: true, userAuthorized: false }),
    ).toBe(false);
    expect(resolveFeatureAccess("modulo_inventado", { ...worstCase, isSuperadmin: true })).toBe(
      false,
    );
  });

  it("fiscal continua desabilitado/não vendável comercialmente (exceção é só acesso interno)", () => {
    const fiscal = COMMERCIAL_MODULES.find((m) => m.id === "nexa_fiscal")!;
    expect(fiscal.status).toBe("desabilitado");
    expect(canAdvertise(fiscal)).toBe(false);
  });
});

describe("Superadmin total — camadas (fonte)", () => {
  const read = (path: string) => readFileSync(path, "utf8");

  it("identidade vem do banco (is_nexa_admin), não de flag de cliente", () => {
    const hook = read("src/hooks/usePermissions.ts");
    expect(hook).toContain('supabase.rpc("is_nexa_admin")');
    expect(hook).toContain("fiscalIncluded: isSuperadmin");
  });

  it("layout libera qualquer rota autenticada e todos os módulos do menu", () => {
    const layout = read("src/routes/_authenticated/route.tsx");
    expect(layout).toContain("effectiveSuperadmin ||\n    currentPath");
    expect(layout).toContain("effectiveSuperadmin ||\n    enabledModules.some");
  });

  it("guard de escrita decide no banco e cacheia por usuário", () => {
    const guard = read("src/lib/feature-guard.ts");
    expect(guard).toContain('"company_feature_enabled"');
    expect(guard).toContain("session?.user?.id");
  });

  it("migration: bypass estrito por ator autenticado, documento fiscal segue bloqueado", () => {
    const sql = read("supabase/migrations/202612150005_superadmin_total_access.sql");
    expect(sql).toContain("is_nexa_superadmin_actor()");
    expect(sql).toContain("auth.uid() IS NOT NULL");
    expect(sql).toContain("public.is_nexa_admin()");
    // service_role puro não vira superadmin: bypass não usa commercial_admin.
    expect(sql).not.toContain("IF public.is_nexa_commercial_admin() THEN\n    RETURN v_id IN");
    expect(sql).toContain("TG_TABLE_NAME = 'fiscal_documents'");
    expect(sql).toContain("documento fiscal real não é emitido nem pelo superadmin");
  });

  it("edges com ator humano reconhecem o superadmin; emissão fiscal segue sem adaptador", () => {
    const shared = read("supabase/functions/_shared/security.ts");
    expect(shared).toContain("isNexaSuperadminActor");
    expect(shared).toContain('from("platform_staff")');
    const fiscal = read("supabase/functions/nexapdv-fiscal/index.ts");
    expect(fiscal).toContain("!isSuperadminActor");
    expect(fiscal).toContain("FISCAL_ADAPTER_NOT_REGISTERED");
    const offline = read("supabase/functions/nexapdv-offline-auth/index.ts");
    expect(offline).toContain("isSuperadminActor");
    // API por chave não tem ator humano: sem bypass de superadmin nela.
    const api = read("supabase/functions/nexapdv-api/index.ts");
    expect(api).not.toContain("isNexaSuperadminActor");
  });
});
