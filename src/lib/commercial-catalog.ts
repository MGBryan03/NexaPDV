/**
 * Fase 40 — Catálogo comercial oficial (40.2/40.3/40.8).
 *
 * Fonte única do que pode ser anunciado/vendido. Regra da fase:
 * funcionalidade não homologada NÃO entra em site, proposta ou plano.
 * Status possíveis:
 * - disponivel: homologado, pode anunciar e vender;
 * - parcial: funciona com limites documentados, anunciar só com a ressalva;
 * - piloto: só empresas piloto autorizadas (release_channel = 'pilot');
 * - desabilitado: existe no código, mas bloqueado comercialmente;
 * - aguardando_homologacao: depende de teste físico/provedor.
 */

export type CommercialStatus =
  "disponivel" | "parcial" | "piloto" | "desabilitado" | "aguardando_homologacao";

export type ReleaseChannel = "stable" | "pilot";

export interface CommercialModule {
  id: string;
  name: string;
  benefit: string;
  status: CommercialStatus;
  note?: string;
}

export const COMMERCIAL_MODULES: CommercialModule[] = [
  {
    id: "pdv",
    name: "PDV (frente de caixa)",
    benefit: "Agilidade no atendimento",
    status: "disponivel",
  },
  {
    id: "estoque",
    name: "Estoque",
    benefit: "Controle de produtos e saldos",
    status: "disponivel",
  },
  {
    id: "caixa",
    name: "Caixa",
    benefit: "Abertura, sangria, suprimento e fechamento conferido",
    status: "disponivel",
  },
  {
    id: "compras",
    name: "Compras e fornecedores",
    benefit: "Relação com fornecedores e custo médio",
    status: "disponivel",
  },
  {
    id: "crm",
    name: "CRM / fiado / fidelidade",
    benefit: "Relacionamento com clientes",
    status: "parcial",
    note: "Pontos/cashback/cupons validados em regras; operação comercial acompanhada no piloto.",
  },
  {
    id: "financeiro",
    name: "Financeiro",
    benefit: "Visibilidade de contas, baixas e DRE",
    status: "disponivel",
  },
  {
    id: "relatorios",
    name: "Relatórios e dashboard",
    benefit: "Decisão com números do negócio",
    status: "disponivel",
  },
  {
    id: "operacoes",
    name: "Operações (mesas/comandas)",
    benefit: "Atendimento por mesa/comanda por segmento",
    status: "parcial",
    note: "Fora do motor comercial unificado; validação por segmento no piloto.",
  },
  {
    id: "nexa_connect",
    name: "Nexa Connect (API/integrações/webhooks)",
    benefit: "Menos trabalho manual entre sistemas",
    status: "parcial",
    note: "API /v1 e Outbox homologados; integrações novas entram como piloto.",
  },
  {
    id: "integracao_experimental",
    name: "Integração experimental",
    benefit: "Conector em validação",
    status: "piloto",
    note: "Somente empresa piloto com autorização explícita.",
  },
  {
    id: "nexacommerce",
    name: "NexaCommerce (White Label)",
    benefit: "Vendas online com a marca do cliente",
    status: "parcial",
    note: "Depende de ajustes do lado White Label (idempotência, evidência de pagamento).",
  },
  {
    id: "nexa_payments",
    name: "Nexa Payments (Pix)",
    benefit: "Recebimento Pix",
    status: "parcial",
    note: "Pix estático com confirmação manual; PSP real ainda não contratado — não anunciar pagamento automático.",
  },
  {
    id: "nexa_fiscal",
    name: "Nexa Fiscal (NFC-e/NF-e)",
    benefit: "Emissão fiscal",
    status: "desabilitado",
    note: "Sem provedor fiscal e certificado homologados. Não anunciar, não vender, não habilitar para nenhum canal.",
  },
  {
    id: "offline",
    name: "Offline (desktop)",
    benefit: "Continuidade de vendas nos limites autorizados",
    status: "piloto",
    note: "Motor offline novo só para piloto autorizado; homologação física Windows pendente.",
  },
  {
    id: "nexa_desktop",
    name: "Nexa Desktop (Windows)",
    benefit: "Aplicativo instalável no caixa",
    status: "aguardando_homologacao",
    note: "Checklist físico 39.15/39.16 pendente no Windows.",
  },
  {
    id: "nexa_admin",
    name: "Nexa Admin (Super Admin)",
    benefit: "Licenças, planos e módulos sem SQL manual",
    status: "parcial",
    note: "Operações auditadas; homologação comercial completa na Fase 40.9.",
  },
];

/** Só pode ir para site/proposta o que está disponível (ou parcial com ressalva). */
export function canAdvertise(module: CommercialModule): boolean {
  return module.status === "disponivel" || module.status === "parcial";
}

export interface FeatureAccessContext {
  channel: ReleaseChannel;
  enabledModules: string[];
  isSuperadmin?: boolean;
}

/**
 * 40.3 — Regra de feature flag por empresa/canal. Espelhada no banco por
 * public.company_feature_enabled (migration 202612150001), para a restrição
 * valer na UI e no backend.
 */
export function resolveFeatureAccess(feature: string, ctx: FeatureAccessContext): boolean {
  // Fiscal não homologado: ninguém, em nenhum canal, nem superadmin via flag.
  if (feature === "nexa_fiscal" || feature === "fiscal") return false;

  const module = COMMERCIAL_MODULES.find((m) => m.id === feature);
  if (!module) return ctx.enabledModules.includes(feature);

  switch (module.status) {
    case "disponivel":
      return true;
    case "parcial":
      return ctx.enabledModules.includes(feature) || ctx.channel === "pilot";
    case "piloto":
      return ctx.channel === "pilot" && ctx.enabledModules.includes(feature);
    case "desabilitado":
    case "aguardando_homologacao":
      return false;
  }
}
