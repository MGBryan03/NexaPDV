import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolvePermissions } from "@/lib/permissions";
import { canAccessMenu, type MenuAccessContext } from "@/lib/access-matrix";
import { buildCatalogCsv } from "@/services/catalog.service";
import {
  brl,
  enumLabel,
  maskCnpjInput,
  maskCpfCnpjInput,
  maskPhoneInput,
  percentBR,
  plural,
} from "@/utils/format";
import type { UserPermissions } from "@/types/permissions";

function perm(partial: Partial<UserPermissions>): UserPermissions {
  return {
    user_id: "u",
    company_id: "c",
    full_name: null,
    email: "a@b.c",
    status: "active",
    role_id: null,
    role_slug: "caixa",
    role_name: "Caixa",
    can_sell: false,
    can_manage_products: false,
    can_move_stock: false,
    can_view_costs: false,
    cancel_sale_mode: "none",
    discount_mode: "none",
    max_discount_percent: 0,
    close_cash_mode: "none",
    can_view_profits: false,
    manage_users_mode: "none",
    can_configure_company: false,
    ...partial,
  } as UserPermissions;
}

const src = (path: string) => readFileSync(path, "utf8");

describe("QA matriz front — permissões derivadas (matriz 37.4)", () => {
  it("caixa não configura, não vê custo/lucro, não compra nem assina", () => {
    const p = resolvePermissions(perm({ role_slug: "caixa", can_sell: true }), false);
    expect(p.canSell).toBe(true);
    expect(p.canConfigureCompany).toBe(false);
    expect(p.canViewCosts).toBe(false);
    expect(p.canViewProfits).toBe(false);
    expect(p.canManageSuppliers).toBe(false);
    expect(p.canPaySuppliers).toBe(false);
    expect(p.canManageSubscription).toBe(false);
  });

  it("estoquista move estoque sem custo, fornecedor ou pagamento", () => {
    const p = resolvePermissions(
      perm({ role_slug: "estoquista", can_move_stock: true, can_manage_products: true }),
      false,
    );
    expect(p.canMoveStock).toBe(true);
    expect(p.canViewCosts).toBe(false);
    expect(p.canManageSuppliers).toBe(false);
    expect(p.canPaySuppliers).toBe(false);
  });

  it("financeiro vê custos/lucros e paga fornecedor, sem gerir fornecedor", () => {
    const p = resolvePermissions(
      perm({ role_slug: "financeiro", can_view_costs: true, can_view_profits: true }),
      false,
    );
    expect(p.canPaySuppliers).toBe(true);
    expect(p.canManageSuppliers).toBe(false);
    expect(p.canManageSubscription).toBe(false);
  });

  it("gerente configura e gere fornecedores, mas não escreve assinatura", () => {
    const p = resolvePermissions(
      perm({
        role_slug: "gerente",
        can_configure_company: true,
        can_view_costs: true,
        can_view_profits: true,
      }),
      false,
    );
    expect(p.canManageSuppliers).toBe(true);
    expect(p.canPaySuppliers).toBe(true);
    expect(p.canManageSubscription).toBe(false);
  });

  it("proprietário tem tudo, inclusive assinatura", () => {
    const p = resolvePermissions(perm({ role_slug: "proprietario" }), false);
    expect(p.canManageSubscription).toBe(true);
    expect(p.canManageSuppliers).toBe(true);
    expect(p.canPaySuppliers).toBe(true);
  });

  it("flags explícitas do RPC vencem a derivação", () => {
    const p = resolvePermissions(
      perm({
        role_slug: "gerente",
        can_configure_company: true,
        can_view_costs: true,
        can_manage_suppliers: false,
        can_pay_suppliers: false,
      }),
      false,
    );
    expect(p.canManageSuppliers).toBe(false);
    expect(p.canPaySuppliers).toBe(false);
  });
});

describe("QA matriz front — menu sem bypass demo", () => {
  const ctx = (over: Partial<MenuAccessContext>): MenuAccessContext => ({
    isSuperadmin: false,
    permissions: resolvePermissions(perm({ can_sell: true }), false),
    featureReadAccess: () => false,
    featureAccess: () => false,
    hasModule: () => true,
    hasSegmentOperation: false,
    ...over,
  });

  it("pedidos-online fora do plano não abre (flag demo removida)", () => {
    expect(canAccessMenu("pedidos-online", ctx({}))).toBe(false);
    expect(
      canAccessMenu("pedidos-online", ctx({ featureReadAccess: (f) => f === "nexacommerce" })),
    ).toBe(true);
  });

  it("gerente consulta assinatura; caixa não", () => {
    const gerente = resolvePermissions(perm({ can_configure_company: true }), false);
    expect(canAccessMenu("assinatura", ctx({ permissions: gerente }))).toBe(true);
    expect(canAccessMenu("assinatura", ctx({}))).toBe(false);
  });

  it("dashboard/relatórios exigem custos, lucros ou configuração", () => {
    const read = () => true;
    expect(canAccessMenu("dashboard", ctx({ featureReadAccess: read }))).toBe(false);
    const financeiro = resolvePermissions(perm({ can_view_costs: true }), false);
    expect(
      canAccessMenu("relatorios", ctx({ featureReadAccess: read, permissions: financeiro })),
    ).toBe(true);
  });
});

describe("QA matriz front — formatação PT-BR", () => {
  it("percentual, plural e milhar", () => {
    expect(percentBR(12.5)).toBe("12,5%");
    expect(percentBR(10)).toBe("10%");
    expect(plural(1, "venda", "vendas")).toBe("1 venda");
    expect(plural(3, "venda", "vendas")).toBe("3 vendas");
    expect(brl(1234.5)).toContain("1.234,50");
  });

  it("máscaras progressivas de telefone e documentos", () => {
    expect(maskPhoneInput("11960292454")).toBe("(11) 96029-2454");
    expect(maskPhoneInput("1133334444")).toBe("(11) 3333-4444");
    expect(maskCnpjInput("12345678000199")).toBe("12.345.678/0001-99");
    expect(maskCpfCnpjInput("12345678901")).toBe("123.456.789-01");
    expect(maskCpfCnpjInput("12345678000199")).toBe("12.345.678/0001-99");
  });

  it("enums crus viram PT-BR", () => {
    expect(enumLabel("dead_letter")).not.toContain("_");
    expect(enumLabel("pending")).toBe("Pendente");
    expect(enumLabel("")).toBe("—");
  });
});

describe("QA matriz front — CSV de produtos sem custo por padrão", () => {
  const product = {
    sku: "SKU1",
    barcode: "789",
    name: "Produto",
    category: "Geral",
    price: 10,
    cost: 6.5,
    stock: 3,
    min_stock: 1,
    ideal_stock: 5,
    unit: "un",
    active: true,
  } as never;

  it("estoquista (sem includeCost) não recebe coluna de custo", () => {
    const csv = buildCatalogCsv([product]);
    expect(csv).not.toContain("Custo");
    expect(csv).not.toContain("6,5");
  });

  it("quem vê custos recebe a coluna", () => {
    const csv = buildCatalogCsv([product], { includeCost: true });
    expect(csv).toContain("Custo");
  });
});

describe("QA matriz front — fontes sem dado fixo nem promessa enganosa", () => {
  it("Receipt lê receipt_settings/empresa, sem telefone/Pix/endereço fixos", () => {
    const s = src("src/components/Receipt.tsx");
    expect(s).toContain("receipt_settings");
    expect(s).not.toMatch(/96029|Bar do Naldo|Rua do Cristal/);
  });

  it("download não promete instalador nem link .exe", () => {
    const s = src("src/routes/download.tsx");
    expect(s).not.toContain("INSTALLER_URL");
    expect(s).not.toMatch(/\.exe["')]/);
    expect(s).toContain("piloto acompanhado");
  });

  it("placeholders sem dados reais do cliente", () => {
    for (const f of [
      "src/features/pdv/ReceiptSettingsModal.tsx",
      "src/routes/auth.tsx",
      "src/routes/_authenticated/route.tsx",
    ]) {
      expect(src(f)).not.toMatch(/96029|Bar do Naldo|06506/);
    }
  });

  it("PDV: cupom/impressora só com canConfigureCompany; atalhos F8/F9/F10 ligados", () => {
    const s = src("src/routes/_authenticated/pdv.tsx");
    expect(s).toContain("canConfigureCompany");
    expect(s).toMatch(/F8|open_suspended/);
    expect(s).toMatch(/F9|finish_sale/);
    expect(s).toMatch(/F10|identify_customer/);
  });

  it("vendas não busca fiscal para cliente", () => {
    const s = src("src/routes/_authenticated/vendas.tsx");
    expect(s).toContain("enabled: fiscalIncluded");
  });

  it("FeatureGate/feature-guard sem bypass demo de localStorage", () => {
    // Só comentários documentando a remoção; nenhum código lê a flag.
    expect(src("src/components/FeatureGate.tsx")).not.toContain("getItem");
    expect(src("src/lib/feature-guard.ts")).not.toContain("getItem");
  });

  it("self-guards: superadmin/assinatura/onboarding não montam queries sem acesso", () => {
    expect(src("src/routes/_authenticated/superadmin.tsx")).toContain("enabled: isSuperadmin");
    expect(src("src/routes/_authenticated/minha-assinatura.tsx")).toContain(
      "enabled: canConsultBilling",
    );
    expect(src("src/routes/_authenticated/onboarding.tsx")).toContain("canConfigureCompany");
  });

  it("compras e CRM têm subgates sensíveis", () => {
    expect(src("src/routes/_authenticated/compras.tsx")).toContain("canViewCosts");
    expect(src("src/routes/_authenticated/clientes.tsx")).toMatch(
      /canViewCosts \|\| canConfigureCompany|isSensitive|sensitive/,
    );
  });

  it("fonte do Google no host correto e error-page em PT-BR", () => {
    expect(src("src/routes/__root.tsx")).toContain("fonts.googleapis.com");
    expect(src("src/routes/__root.tsx")).not.toMatch(/"https:\/\/googleapis\.com/);
    expect(src("src/lib/error-page.ts")).toMatch(/erro|Erro/);
  });
});
