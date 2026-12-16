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
    note: "Sem provedor fiscal e certificado homologados. Não anunciar, não vender, não habilitar para nenhum canal/empresa. Só o superadmin Nexa acessa a tela para teste; emissão real segue bloqueada no backend.",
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
    id: "team",
    name: "Equipe (operadores e cargos padrão)",
    benefit: "Convites e cargos padrão dentro do limite do plano",
    status: "disponivel",
    note: "Cargos personalizados/permissões avançadas são do Pro em diante (permissoes_avancadas).",
  },
  {
    id: "settings",
    name: "Configurações da empresa",
    benefit: "Dados da empresa, assinatura e comprovante não fiscal básico",
    status: "disponivel",
  },
  {
    id: "estoque_avancado",
    name: "Estoque avançado e inventário",
    benefit: "Lotes/validade, inventário físico, reposição e histórico de preços",
    status: "disponivel",
    note: "Anunciado a partir do Pro; Essencial tem cadastro e controle básico de estoque.",
  },
  {
    id: "pagamentos_divididos",
    name: "Pagamentos divididos",
    benefit: "Múltiplas formas de pagamento e divisão da conta",
    status: "disponivel",
    note: "Anunciado a partir do Pro; Essencial finaliza com uma forma de pagamento.",
  },
  {
    id: "permissoes_avancadas",
    name: "Cargos e permissões avançadas",
    benefit: "Cargos personalizados e matriz de permissões editável",
    status: "disponivel",
    note: "Anunciado a partir do Pro.",
  },
  {
    id: "personalizacao_comprovantes",
    name: "Personalização de comprovantes",
    benefit: "Identidade visual do comprovante não fiscal",
    status: "disponivel",
    note: "Anunciado a partir do Pro.",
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
  /** Módulos do plano contratado (allowed_modules); undefined = plano não consultado. */
  planModules?: string[];
  /** Licença permite operações de escrita; false (suspensa/vencida) bloqueia tudo. */
  licenseCanWrite?: boolean;
  /** Autorização offline explícita da empresa (companies.offline_authorized). */
  offlineAuthorized?: boolean;
  /**
   * Superadmin Nexa legítimo, confirmado no banco (is_nexa_admin:
   * platform_staff nexa_admin ativo — única fonte, Revisão 3 §6.1).
   * Nunca vem de flag de cliente: quem preenche é usePermissions a partir
   * da RPC do banco. Com ele, plano/módulo/canal/licença não bloqueiam
   * nenhum módulo do catálogo (inclusive fiscal, para tela/teste — a
   * emissão real continua exigindo provedor/certificado no backend).
   */
  isSuperadmin?: boolean;
  /**
   * Concessões individuais documentadas por empresa
   * (company_feature_concessions, migration 202612160002). Hoje só a
   * subfunção personalizacao_comprovantes pode ser concedida fora do
   * plano (ex.: Bar do Naldo, Essencial, combinado com o cliente);
   * concessão de qualquer outra função NÃO ativa fora do plano.
   * Quem preenche é usePermissions a partir do banco; o banco
   * (company_feature_enabled_mode) é a autoridade final.
   */
  concededFeatures?: string[];
  /** Usuário autenticado e ativo (status ativo); undefined = não consultado. */
  userAuthorized?: boolean;
  /** Empresa existe/ativa para a sessão; undefined = não consultado. */
  companyActive?: boolean;
}

/**
 * Auditoria v1.20.0 §4.1 — identificadores canônicos únicos.
 * O licenciamento histórico usa ids em inglês (products/sales/cash/...);
 * o catálogo comercial usa ids em português. Toda comparação passa por
 * esta normalização, no front e no banco (company_feature_enabled).
 */
export const MODULE_ALIASES: Record<string, string> = {
  products: "estoque",
  sales: "pdv",
  customers: "crm",
  cash: "caixa",
  finance: "financeiro",
  reports: "relatorios",
  purchases: "compras",
  integrations: "nexa_connect",
  api: "nexa_connect",
  omnichannel: "nexa_connect",
  fiscal: "nexa_fiscal",
  segment_ops: "operacoes",
  commerce: "nexacommerce",
  payments: "nexa_payments",
  desktop: "nexa_desktop",
  admin: "nexa_admin",
  equipe: "team",
  configuracoes: "settings",
  inventory: "estoque_avancado",
  advanced_stock: "estoque_avancado",
  split_payments: "pagamentos_divididos",
  advanced_permissions: "permissoes_avancadas",
  receipt_customization: "personalizacao_comprovantes",
};

export function normalizeModuleId(raw: string): string {
  const id = String(raw || "")
    .trim()
    .toLowerCase();
  return MODULE_ALIASES[id] ?? id;
}

function normalizedSet(modules: string[] | undefined): Set<string> {
  return new Set((modules ?? []).map(normalizeModuleId));
}

/**
 * Política ÚNICA de feature flags (auditoria §4.1/§4.2 pré-piloto),
 * espelhada no banco por public.company_feature_enabled /
 * company_feature_read_enabled (migrations 202612150001/2/3/4).
 *
 * Cadeia completa — qualquer "não" bloqueia operação nova:
 * usuário autorizado → empresa ativa → plano permite → módulo habilitado
 * (autorização individual) → canal permite → licença permite escrita.
 * Com a licença suspensa/vencida, a CONSULTA/exportação/reconciliação de
 * registros anteriores continua permitida (readAllowed) para módulos que
 * a empresa tinha habilitados; fiscal segue negado para todos.
 *
 * Exceção única (ordem do Miguel, 15/12/2026): o superadmin Nexa
 * legítimo (confirmado no banco, ver FeatureAccessContext.isSuperadmin)
 * acessa TODOS os módulos do catálogo sem restrição de plano, flag,
 * canal ou licença, para validar/melhorar o sistema — inclusive fiscal
 * (tela/configuração/teste; documento fiscal real continua bloqueado no
 * backend sem provedor/certificado homologados, e o módulo continua
 * desabilitado/não vendável comercialmente). Usuário inativo continua
 * bloqueado e módulo desconhecido continua fail-closed, mesmo para ele.
 * A mesma exceção existe no banco (company_feature_enabled_mode +
 * is_nexa_superadmin_actor, migration 202612150005), que é a autoridade
 * final: forjar este contexto no cliente não concede escrita nenhuma.
 */
export interface FeatureAccessDecision {
  /** Pode executar operação nova (escrita) no módulo. */
  allowed: boolean;
  /** Pode consultar/exportar/reconciliar registros anteriores. */
  readAllowed: boolean;
  /** Motivo do bloqueio de escrita (null quando allowed). */
  reason: string | null;
  checks: {
    userAuthorized: boolean;
    companyActive: boolean;
    planAllows: boolean;
    moduleEnabled: boolean;
    channelAllows: boolean;
    licenseCanWrite: boolean;
  };
}

export function evaluateFeatureAccess(
  feature: string,
  ctx: FeatureAccessContext,
): FeatureAccessDecision {
  const id = normalizeModuleId(feature);
  const checks = {
    userAuthorized: ctx.userAuthorized !== false,
    companyActive: ctx.companyActive !== false,
    planAllows: true,
    moduleEnabled: false,
    channelAllows: true,
    licenseCanWrite: ctx.licenseCanWrite !== false,
  };
  const deny = (reason: string, readAllowed = false): FeatureAccessDecision => ({
    allowed: false,
    readAllowed,
    reason,
    checks,
  });

  const module = COMMERCIAL_MODULES.find((m) => m.id === id);
  if (!module) return deny("Módulo desconhecido (fail-closed).");
  if (!checks.userAuthorized) return deny("Usuário não autorizado ou inativo.");

  // Superadmin Nexa legítimo: acesso total a qualquer módulo do catálogo
  // (plano, flag individual, canal e licença não se aplicam). Sem empresa
  // vinculada a tela monta mesmo assim; operações que exigem empresa
  // seguem falhando honestamente na camada de dados.
  if (ctx.isSuperadmin) {
    return {
      allowed: true,
      readAllowed: true,
      reason: null,
      checks: {
        userAuthorized: true,
        companyActive: checks.companyActive,
        planAllows: true,
        moduleEnabled: true,
        channelAllows: true,
        licenseCanWrite: true,
      },
    };
  }

  if (id === "nexa_fiscal") return deny("Módulo fiscal bloqueado para todos os canais.");
  if (!checks.companyActive) return deny("Empresa inativa ou não identificada.");

  const enabled = normalizedSet(ctx.enabledModules);
  const plan = ctx.planModules === undefined ? null : normalizedSet(ctx.planModules);
  checks.planAllows = plan === null || plan.has(id);

  switch (module.status) {
    case "disponivel":
      // Núcleo homologado: plano contratado é a concessão. Exceção
      // única e documentada: personalizacao_comprovantes concedida
      // individualmente à empresa (company_feature_concessions) vale
      // fora do plano; nenhuma outra subfunção/módulo ganha esse
      // caminho, e a empresa não consegue se conceder (RLS só Nexa).
      checks.moduleEnabled =
        checks.planAllows ||
        (id === "personalizacao_comprovantes" && normalizedSet(ctx.concededFeatures).has(id));
      break;
    case "parcial":
      // Autorização individual registrada é obrigatória em qualquer canal;
      // pertencer ao pilot NÃO concede módulo parcial (pré-piloto §4.2).
      // Cards dos planos (15/12/2026): crm/fiado só Business+,
      // operacoes (módulo do segmento) só Business+ E com segment_ops
      // do segmento em enabled_modules, nexa_connect e nexacommerce
      // só Enterprise. Concessão individual preservada em
      // enabled_modules (segment_ops/nexacommerce) NÃO ativa fora do
      // plano: fica registrada e volta a valer no upgrade.
      // nexa_payments/nexa_admin seguem concessão individual (Pix
      // estático do PDV não depende dele). Plano não consultado
      // (planModules undefined) não bloqueia aqui; o banco
      // (company_feature_enabled_mode) é a autoridade final.
      checks.moduleEnabled = enabled.has(id);
      if (["nexa_connect", "crm", "operacoes", "nexacommerce"].includes(id) && !checks.planAllows)
        checks.moduleEnabled = false;
      break;
    case "piloto":
      checks.channelAllows = ctx.channel === "pilot";
      // Offline é item do Enterprise (em piloto acompanhado): plano +
      // canal pilot + flag + autorização explícita. Integração
      // experimental segue concessão individual de piloto.
      checks.moduleEnabled =
        enabled.has(id) &&
        (id !== "offline" || (ctx.offlineAuthorized === true && checks.planAllows));
      break;
    case "desabilitado":
    case "aguardando_homologacao":
      return deny("Módulo não homologado para operação comercial.");
  }

  if (!checks.planAllows && module.status !== "piloto" && !checks.moduleEnabled)
    return deny("Plano contratado não inclui este módulo.");
  if (!checks.channelAllows) return deny("Canal comercial da empresa não permite este módulo.");
  if (!checks.moduleEnabled)
    return deny("Módulo sem autorização individual registrada para esta empresa.");
  if (!checks.licenseCanWrite)
    return deny(
      "Licença suspensa ou vencida: novas operações bloqueadas; consulta, exportação e reconciliação de registros anteriores preservadas.",
      true,
    );

  return { allowed: true, readAllowed: true, reason: null, checks };
}

export function resolveFeatureAccess(feature: string, ctx: FeatureAccessContext): boolean {
  return evaluateFeatureAccess(feature, ctx).allowed;
}

/** Consulta/exportação/reconciliação mesmo com licença suspensa. */
export function resolveFeatureReadAccess(feature: string, ctx: FeatureAccessContext): boolean {
  return evaluateFeatureAccess(feature, ctx).readAllowed;
}

/**
 * Catálogo canônico plano × módulos (auditoria 15/12/2026).
 *
 * Fonte da verdade = itens marcados nos cards (site/Minha Assinatura,
 * saas_plans.features). allowedModules usa os ids gravados em
 * saas_plans.allowed_modules/enabled_modules (legado em inglês +
 * subfunções em português) e é espelhado pela migration
 * 202612150010. Fiscal NÃO consta de nenhum plano (sem provedor/
 * certificado homologados: não anunciar, não vender, não liberar);
 * offline/desktop constam do Enterprise mas só operam em piloto
 * autorizado/homologação, nunca como concessão automática.
 */
export interface PlanCatalogEntry {
  code: "essencial" | "pro" | "business" | "enterprise";
  name: string;
  monthlyPrice: number;
  setupFee: number;
  maxRegisters: number;
  maxBranches: number;
  integrationsIncluded: boolean;
  fiscalIncluded: false;
  allowedModules: string[];
  highlights: string[];
}

const ESSENCIAL_MODULES = ["pdv", "sales", "products", "cash", "settings", "team"];
const PRO_MODULES = [
  ...ESSENCIAL_MODULES,
  "reports",
  "estoque_avancado",
  "pagamentos_divididos",
  "permissoes_avancadas",
  "personalizacao_comprovantes",
];
const BUSINESS_MODULES = [...PRO_MODULES, "finance", "purchases", "customers", "segment_ops"];
const ENTERPRISE_MODULES = [
  ...BUSINESS_MODULES,
  "integrations",
  "api",
  "omnichannel",
  "nexacommerce",
  "offline",
  "nexa_desktop",
];

export const PLAN_CATALOG: PlanCatalogEntry[] = [
  {
    code: "essencial",
    name: "NexaPDV Essencial",
    monthlyPrice: 100,
    setupFee: 400,
    maxRegisters: 1,
    maxBranches: 1,
    integrationsIncluded: false,
    fiscalIncluded: false,
    allowedModules: ESSENCIAL_MODULES,
    highlights: [
      "1 terminal de caixa",
      "Frente de caixa completa",
      "Cadastro de produtos",
      "Controle de estoque básico",
      "Histórico de vendas",
      "Abertura e fechamento de caixa",
      "Comprovantes não fiscais",
      "Hospedagem e manutenção",
      "Atualizações de segurança",
      "Suporte básico",
    ],
  },
  {
    code: "pro",
    name: "NexaPDV Pro",
    monthlyPrice: 159.9,
    setupFee: 700,
    maxRegisters: 3,
    maxBranches: 1,
    integrationsIncluded: false,
    fiscalIncluded: false,
    allowedModules: PRO_MODULES,
    highlights: [
      "Tudo do plano Essencial",
      "Até 3 terminais de caixa",
      "Múltiplos operadores",
      "Cargos e permissões",
      "PDV 2.0",
      "Pagamentos divididos",
      "Estoque avançado",
      "Inventário de produtos",
      "Dashboard administrativo",
      "Relatórios avançados",
      "Personalização de comprovantes",
    ],
  },
  {
    code: "business",
    name: "NexaPDV Business",
    monthlyPrice: 229.9,
    setupFee: 1000,
    maxRegisters: 5,
    maxBranches: 1,
    integrationsIncluded: false,
    fiscalIncluded: false,
    allowedModules: BUSINESS_MODULES,
    highlights: [
      "Tudo do plano Pro",
      "Até 5 terminais de caixa",
      "Gestão financeira completa",
      "Contas a pagar e receber",
      "Controle de fiado",
      "Cadastro de fornecedores",
      "Gestão de compras",
      "CRM de clientes",
      "Programa de fidelidade",
      "Controle de lucratividade",
      "Módulo específico do segmento",
      "Suporte prioritário",
    ],
  },
  {
    code: "enterprise",
    name: "NexaPDV Enterprise",
    monthlyPrice: 349.9,
    setupFee: 1800,
    maxRegisters: 50,
    maxBranches: 5,
    integrationsIncluded: true,
    fiscalIncluded: false,
    allowedModules: ENTERPRISE_MODULES,
    highlights: [
      "Tudo do plano Business",
      "Múltiplas filiais",
      "Terminais adicionais conforme contrato",
      "Modo offline em piloto acompanhado (homologação)",
      "Aplicativo desktop avançado",
      "Acesso à API",
      "Integração com e-commerce",
      "Sincronização de estoque",
      "Integrações comerciais",
      "Treinamento especializado",
      "Suporte prioritário com prazo contratual",
    ],
  },
];

export function planCatalogEntry(code: string): PlanCatalogEntry | undefined {
  return PLAN_CATALOG.find(
    (p) =>
      p.code ===
      String(code || "")
        .trim()
        .toLowerCase(),
  );
}

/** enabled_modules provisionado = plano sem fiscal/offline/desktop. */
export function provisionedModulesForPlan(code: string): string[] {
  const entry = planCatalogEntry(code) ?? PLAN_CATALOG[0];
  return entry.allowedModules.filter(
    (m) => !["fiscal", "nexa_fiscal", "offline", "nexa_desktop", "desktop"].includes(m),
  );
}

/** Mapa rota autenticada → módulo comercial (gate de rota, pré-piloto §4.2). */
export const ROUTE_FEATURE_MODULES: Record<string, string> = {
  "/dashboard": "relatorios",
  "/pdv": "pdv",
  "/operacao": "operacoes",
  "/pedidos-online": "nexacommerce",
  "/produtos": "estoque",
  "/compras": "compras",
  "/vendas": "pdv",
  "/clientes": "crm",
  "/caixa": "caixa",
  "/financeiro": "financeiro",
  "/relatorios": "relatorios",
  "/integracoes": "nexa_connect",
  "/fiscal": "nexa_fiscal",
  "/usuarios": "team",
};
