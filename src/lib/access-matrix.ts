import type { ResolvedPermissions } from "@/lib/permissions";

/**
 * Matriz de acesso às telas (15/12/2026 — correção cargo/plano).
 *
 * Visibilidade de menu/rota = política única de módulos
 * (featureReadAccess/featureAccess, que já combina plano contratado,
 * enabled_modules/concessões e licença) + cargo (matriz Equipe e
 * Permissões). O plano decide pela política única a partir de
 * saas_plans.allowed_modules (catálogo canônico em
 * commercial-catalog.ts, espelhado dos cards): Essencial = PDV/
 * produtos/estoque básico/caixa/vendas/equipe básica; dashboard e
 * relatórios só Pro+; financeiro/compras/CRM/segmento só Business+;
 * integrações/API/e-commerce só Enterprise. Cargo nunca amplia o
 * plano; superadmin é a única exceção (política única).
 */
export type MenuKey =
  | "dashboard"
  | "pdv"
  | "operacao"
  | "pedidos-online"
  | "produtos"
  | "compras"
  | "vendas"
  | "clientes"
  | "caixa"
  | "financeiro"
  | "relatorios"
  | "equipe"
  | "integracoes"
  | "fiscal"
  | "assinatura"
  | "implantacao"
  | "suporte"
  | "superadmin";

export interface MenuAccessContext {
  isSuperadmin: boolean;
  permissions: ResolvedPermissions;
  /** Consulta permitida pela política única (licença suspensa = só consulta). */
  featureReadAccess: (feature: string) => boolean;
  /** Operação nova permitida pela política única. */
  featureAccess: (feature: string) => boolean;
  /** Módulo presente em enabled_modules da empresa (concessão/segmento). */
  hasModule: (module: string) => boolean;
  /** Segmento da empresa tem tela de operação própria. */
  hasSegmentOperation: boolean;
}

export function canAccessMenu(key: MenuKey, ctx: MenuAccessContext): boolean {
  const p = ctx.permissions;
  const read = ctx.featureReadAccess;
  switch (key) {
    case "dashboard":
    case "relatorios":
      // Números do negócio: proprietário, gerente (custos) e financeiro
      // (custos/lucros). Caixa e estoquista não veem relatórios.
      return read("relatorios") && (p.canViewCosts || p.canViewProfits || p.canConfigureCompany);
    case "pdv":
      return read("pdv") && ctx.hasModule("pdv") && p.canSell;
    case "operacao":
      // Operação do segmento: concessão segment_ops em enabled_modules,
      // fora do allowed_modules do plano; quem opera é quem vende.
      return (
        read("operacoes") && ctx.hasModule("segment_ops") && ctx.hasSegmentOperation && p.canSell
      );
    case "pedidos-online":
      // Flag demo em localStorage NÃO libera módulo fora do plano.
      return read("nexacommerce") && (p.canSell || p.canMoveStock);
    case "produtos":
      return (
        read("estoque") && ctx.hasModule("products") && (p.canManageProducts || p.canMoveStock)
      );
    case "compras":
      // Proprietário/gerente/estoquista (produtos/estoque) e financeiro
      // (custos/pagamento de fornecedores). Caixa não compra.
      return (
        read("compras") &&
        ctx.hasModule("purchases") &&
        (p.canManageProducts || p.canMoveStock || p.canViewCosts || p.canConfigureCompany)
      );
    case "vendas":
      return read("pdv") && ctx.hasModule("sales") && (p.canSell || p.cancelSaleMode !== "none");
    case "clientes":
      // CRM/fiado: quem vende, quem vê custos/lucros e proprietário.
      // Estoquista não acessa clientes.
      return read("crm") && (p.canSell || p.canViewCosts || p.canConfigureCompany);
    case "caixa":
      return read("caixa") && ctx.hasModule("cash") && (p.canSell || p.closeCashMode !== "none");
    case "financeiro":
      // Financeiro é de proprietário/gerente/financeiro — caixa vende e
      // opera o caixa, sem custos/financeiro.
      return (
        read("financeiro") &&
        ctx.hasModule("finance") &&
        (p.canViewCosts || p.canViewProfits || p.canConfigureCompany)
      );
    case "equipe":
      // Equipe básica (convites/cargos padrão) em todos os planos,
      // dentro do limite de usuários; cargos personalizados e matriz
      // editável exigem permissoes_avancadas (Pro+) na própria tela.
      return read("team") && p.manageUsersMode !== "none";
    case "integracoes":
      return read("nexa_connect") && p.canConfigureCompany;
    case "fiscal":
      // Fiscal real bloqueado para todos; só superadmin (featureAccess
      // já nega para os demais) acessa a tela para teste.
      return ctx.featureAccess("nexa_fiscal") && p.canConfigureCompany;
    case "assinatura":
    case "implantacao":
      // Consulta: proprietário e gerente (can_configure_company).
      // Escrita comercial é só do proprietário (canManageSubscription),
      // aplicada na própria tela.
      return p.canConfigureCompany;
    case "suporte":
      return true;
    case "superadmin":
      return ctx.isSuperadmin;
  }
}
