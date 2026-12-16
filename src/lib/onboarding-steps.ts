/**
 * Roteiro de implantação por plano (auditoria 16/12/2026).
 *
 * O roteiro reflete só as etapas do plano contratado/concessão:
 * etapa de módulo não contratado não aparece (ex.: "Instalação dos
 * terminais" é desktop Enterprise em homologação — fora do Essencial
 * do Bar do Naldo, que usa atalho web; seleção do segmento/módulo do
 * segmento é Business+). As etapas visíveis são renumeradas na ordem.
 */
export interface OnboardingStep {
  /** Número estável da etapa no roteiro completo (chave do checklist). */
  stepNumber: number;
  title: string;
  description: string;
  routeTo?: "/minha-assinatura" | "/usuarios" | "/produtos" | "/integracoes" | "/suporte" | "/pdv";
  /** Módulo/subfunção que a etapa exige; undefined = etapa de todos os planos. */
  feature?: string;
}

export const ONBOARDING_STEPS: OnboardingStep[] = [
  {
    stepNumber: 1,
    title: "Cadastro do estabelecimento",
    description: "Conta empresarial criada e isolada.",
  },
  {
    stepNumber: 2,
    title: "Seleção do segmento",
    description: "Perfil operacional do ramo de atividade.",
    feature: "operacoes",
  },
  {
    stepNumber: 3,
    title: "Configuração da empresa",
    description: "Nome fantasia, endereço e contato no cupom.",
  },
  {
    stepNumber: 4,
    title: "Definição do plano",
    description: "Licença comercial e limites ativos.",
    routeTo: "/minha-assinatura",
  },
  {
    stepNumber: 5,
    title: "Cadastro de operadores",
    description: "Usuários e permissões por cargo.",
    routeTo: "/usuarios",
    feature: "team",
  },
  {
    stepNumber: 6,
    title: "Importação de produtos",
    description: "Cadastro manual ou via planilha CSV.",
    routeTo: "/produtos",
    feature: "estoque",
  },
  {
    stepNumber: 7,
    title: "Configuração de estoque inicial",
    description: "Saldos iniciais e estoque mínimo.",
    routeTo: "/produtos",
    feature: "estoque",
  },
  {
    stepNumber: 8,
    title: "Configuração de pagamentos",
    description: "Chave PIX, dinheiro, cartão e crediário.",
    feature: "pdv",
  },
  {
    stepNumber: 9,
    title: "Configuração de impressoras",
    description: "Bobina térmica 58mm ou 80mm e teste.",
  },
  {
    stepNumber: 10,
    title: "Instalação dos terminais",
    description: "App Windows Desktop ou navegador PDV.",
    routeTo: "/integracoes",
    feature: "nexa_desktop",
  },
  {
    stepNumber: 11,
    title: "Treinamento da equipe",
    description: "Guia rápido de caixa, vendas e fechamento.",
    routeTo: "/suporte",
  },
  {
    stepNumber: 12,
    title: "Venda de teste",
    description: "Abertura de turno e venda piloto.",
    routeTo: "/pdv",
    feature: "pdv",
  },
  {
    stepNumber: 13,
    title: "Liberação da operação",
    description: "Estação homologada para vendas reais.",
  },
];

/**
 * Etapas visíveis para quem tem `featureAccess`, já renumeradas
 * (1..N) e com descrições coerentes com o plano: sem CRM não há
 * crediário na etapa de pagamentos; sem permissões avançadas a
 * etapa de operadores é só equipe básica; sem personalização de
 * comprovantes a impressora é a bobina padrão 58mm.
 */
export function onboardingStepsForAccess(
  featureAccess: (feature: string) => boolean,
): (OnboardingStep & { displayNumber: number })[] {
  return ONBOARDING_STEPS.filter((step) => !step.feature || featureAccess(step.feature)).map(
    (step, idx) => {
      let description = step.description;
      if (step.stepNumber === 8 && !featureAccess("crm")) {
        description = "Chave PIX, dinheiro e cartão.";
      }
      if (step.stepNumber === 5 && !featureAccess("permissoes_avancadas")) {
        description = "Usuários com cargos padrão.";
      }
      if (step.stepNumber === 9 && !featureAccess("personalizacao_comprovantes")) {
        description = "Bobina térmica 58mm e teste de impressão.";
      }
      return { ...step, description, displayNumber: idx + 1 };
    },
  );
}
