export type PlanTier = "essencial" | "pro" | "business" | "enterprise";

export interface ManualArticle {
  id: string;
  category: string;
  title: string;
  summary: string;
  steps: string[];
  minPlan: PlanTier;
  superadminOnly?: boolean;
  requiresSegmentOps?: boolean;
  requiresFiscal?: boolean;
}

const PLAN_WEIGHT: Record<PlanTier, number> = {
  essencial: 1,
  pro: 2,
  business: 3,
  enterprise: 4,
};

export function canUserReadArticle(
  article: ManualArticle,
  userContext: {
    isSuperadmin: boolean;
    planCode: string;
    hasSegmentOps: boolean;
    fiscalIncluded: boolean;
    /** Cargo do usuário (QA 17/12: Caixa via manual de módulo inacessível). */
    roleSlug?: string | null;
    isOwner?: boolean;
  },
): boolean {
  if (userContext.isSuperadmin) return true;
  if (article.superadminOnly) return false;

  const role = String(userContext.roleSlug || "").toLowerCase();
  if (!userContext.isOwner && role && !["proprietario", "gerente", "admin"].includes(role)) {
    const allowedByRole: Record<string, string[]> = {
      caixa: ["Frente de Caixa (PDV)", "Controle de Caixa", "Histórico de Vendas"],
      estoquista: ["Produtos & Estoque", "Compras & Fornecedores"],
      financeiro: ["Financeiro & Fiado", "Minha Assinatura", "Dashboard & Relatórios"],
    };
    const allowed = allowedByRole[role];
    if (allowed && !allowed.includes(article.category)) return false;
  }

  const normalizedPlan = (userContext.planCode?.toLowerCase() || "essencial") as PlanTier;
  const userWeight = PLAN_WEIGHT[normalizedPlan] || 1;
  const requiredWeight = PLAN_WEIGHT[article.minPlan] || 1;
  if (userWeight < requiredWeight) return false;

  if (article.requiresSegmentOps && !userContext.hasSegmentOps) return false;
  if (article.requiresFiscal && !userContext.fiscalIncluded) return false;

  return true;
}

export const NEXAPDV_MANUAL_ARTICLES: ManualArticle[] = [
  // ==================== PLANO ESSENCIAL ====================
  {
    id: "impl-1",
    category: "Implantação & Impressora",
    title: "Como configurar sua loja e impressora térmica (58mm ou 80mm)",
    summary: "Configure nome fantasia, telefone, chave PIX e largura da bobina do cupom.",
    steps: [
      "Acesse Implantação no menu lateral (ou clique em Cupom / Impressora dentro do PDV).",
      "Preencha o Nome Comercial, Telefone/WhatsApp e sua Chave PIX para sair nos comprovantes.",
      "Escolha a largura da bobina: 58mm (mini impressoras Bluetooth/USB) ou 80mm (padrão balcão).",
      "Clique em Salvar e Avançar para sincronizar automaticamente com o PDV.",
    ],
    minPlan: "essencial",
  },
  {
    id: "caixa-1",
    category: "Controle de Caixa",
    title: "Como abrir, reforçar (suprimento), sangrar e fechar o caixa",
    summary: "Fluxo diário obrigatório de abertura e fechamento cego/conferido de turno.",
    steps: [
      "Vá em Controle de Caixa e clique em Abrir Caixa informando o fundo de troco inicial em dinheiro.",
      "Durante o dia, use Suprimento para entrada de troco extra e Sangria para retiradas/pagamentos no balcão.",
      "No fim do expediente, clique em Fechar Caixa, informe os valores contados por forma de pagamento e confira a quebra/sobra.",
    ],
    minPlan: "essencial",
  },
  {
    id: "pdv-1",
    category: "Frente de Caixa (PDV)",
    title: "Como registrar vendas, usar leitor de código de barras e atalhos",
    summary: "Operação rápida de balcão com busca por nome, SKU ou bipagem EAN.",
    steps: [
      "Com o caixa aberto, acesse Ponto de Venda.",
      "Bipe o código de barras ou digite o nome/SKU do produto e pressione Enter.",
      "Para alterar a quantidade, clique nos botões + / - ou clique direto no número da quantidade para digitar.",
      "Pressione F2 (ou clique em Finalizar), selecione PIX, Dinheiro ou Cartão e confirme a venda.",
    ],
    minPlan: "essencial",
  },
  {
    id: "prod-1",
    category: "Produtos & Estoque",
    title: "Como cadastrar produtos, calcular margem e importar planilha CSV",
    summary: "Cadastro unitário ou em lote via planilha modelo.",
    steps: [
      "Acesse Produtos & Estoque > Novo Produto e preencha Nome, Preço de Custo, Preço de Venda e Estoque Atual.",
      "Para produtos vendidos por peso (KG), ative a opção Produto Pesável/Balança.",
      "Para cadastrar dezenas de produtos de uma vez, vá em Implantação > Passo 2, baixe o modelo .CSV, preencha e importe.",
    ],
    minPlan: "essencial",
  },
  {
    id: "vendas-1",
    category: "Histórico de Vendas",
    title: "Como reimprimir comprovante (2ª via) ou cancelar/estornar venda",
    summary: "Consulta de vendas realizadas, reimpressão e estorno com retorno ao estoque.",
    steps: [
      "Acesse Histórico de Vendas e filtre por data, número do cupom ou forma de pagamento.",
      "Clique em Imprimir Cupom para emitir uma 2ª via identificada.",
      "Para cancelar uma venda errada, clique em Cancelar/Estornar (se configurado, será exigido o PIN do Gerente) — o estoque é devolvido automaticamente.",
    ],
    minPlan: "essencial",
  },
  {
    id: "assinatura-1",
    category: "Minha Assinatura",
    title: "Como renovar mensalidade ou fazer upgrade de plano via PIX",
    summary:
      "Geração de QR Code PIX Copia e Cola, aplicação de cupons e acompanhamento de licença.",
    steps: [
      "Acesse Minha Assinatura no menu lateral.",
      "Se possuir um cupom promocional, digite o código e clique em Aplicar antes de gerar a fatura.",
      "Escolha o plano desejado (Essencial, Pro, Business ou Enterprise) e gere o QR Code PIX.",
      "Após pagar no app do banco, envie o comprovante ao suporte para liberação imediata.",
    ],
    minPlan: "essencial",
  },
  // ==================== PLANO PRO ====================
  {
    id: "pdv-pro-1",
    category: "PDV 2.0 & Operação Avançada",
    title: "Pagamentos divididos, vendas pausadas (em espera) e personalização",
    summary:
      "Divida a conta em múltiplos meios de pagamento ou pause um atendimento sem perder o carrinho.",
    steps: [
      "Na tela de finalização (F2), adicione mais de uma forma de pagamento (ex: parte em PIX e parte em Dinheiro ou Cartão).",
      "Se o cliente esquecer algo na prateleira, clique em Pausar (F4) para colocar a venda Em Espera e atender o próximo da fila.",
      "Clique em Em Espera (F6) a qualquer momento para retomar o carrinho pausado.",
    ],
    minPlan: "pro",
  },
  {
    id: "equipe-pro-1",
    category: "Equipe & Permissões",
    title: "Como cadastrar operadores, cargos e definir o PIN do Gerente",
    summary: "Controle quem pode dar descontos, cancelar vendas, fechar caixa ou ver relatórios.",
    steps: [
      "Acesse Equipe & Permissões no menu lateral.",
      "Crie cargos personalizados (ex: Operador de Caixa, Gerente, Estoquista) marcando apenas as permissões desejadas e o limite máximo de desconto (%).",
      "Cadastre o PIN de Segurança do Gerente para autorizar estornos e fechamentos sensíveis no balcão.",
    ],
    minPlan: "pro",
  },
  {
    id: "rel-pro-1",
    category: "Dashboard & Relatórios",
    title: "Como acompanhar faturamento, ticket médio e curva ABC de produtos",
    summary: "Indicadores gerenciais em tempo real e exportação de relatórios.",
    steps: [
      "Acesse Dashboard para visualizar vendas do dia, formas de pagamento mais usadas e alertas de estoque baixo.",
      "Em Relatórios, filtre por período para analisar produtos mais vendidos, desempenho por operador e movimentações de caixa.",
    ],
    minPlan: "pro",
  },

  // ==================== PLANO BUSINESS ====================
  {
    id: "fin-bus-1",
    category: "Financeiro & Fiado",
    title: "Como vender no Fiado (Crediário) e controlar Contas a Pagar/Receber",
    summary: "Gestão completa do fluxo de caixa, despesas fixas e recebimento de clientes.",
    steps: [
      "Cadastre o cliente em Clientes & CRM com telefone e limite de crédito.",
      "No PDV, finalize a venda escolhendo a opção Fiado / Crediário e vinculando o cliente.",
      "Para dar baixa quando o cliente pagar (total ou parcial), acesse Clientes & CRM ou Financeiro > Contas a Receber.",
      "Cadastre aluguel, energia e boletos em Contas a Pagar para acompanhar o lucro líquido real.",
    ],
    minPlan: "business",
  },
  {
    id: "compras-bus-1",
    category: "Compras & Fornecedores",
    title: "Como registrar entradas de compras e atualizar preço de custo",
    summary: "Reposição de estoque vinculada a fornecedores e histórico de compras.",
    steps: [
      "Cadastre seus distribuidores em Compras & Fornecedores.",
      "Ao receber mercadoria, lance uma Nova Compra informando os itens, quantidades e valores pagos — o estoque e o custo médio são atualizados automaticamente.",
    ],
    minPlan: "business",
  },
  {
    id: "fiscal-bus-1",
    category: "Módulo Fiscal (NFC-e / NF-e)",
    title: "Emissão fiscal NFC-e/NF-e: em homologação (ainda não disponível)",
    summary:
      "O módulo fiscal não faz parte de nenhum plano enquanto não houver provedor fiscal e certificado homologados. Os comprovantes emitidos são não fiscais.",
    steps: [
      "Não é necessário configurar certificado A1/CSC neste momento: a emissão fiscal real está bloqueada para todas as empresas.",
      "Quando o provedor for homologado, o módulo será anunciado no plano correspondente e este manual será atualizado.",
    ],
    minPlan: "enterprise",
    requiresFiscal: true,
  },
  {
    id: "seg-bus-1",
    category: "Operação Especializada do Segmento",
    title: "Como usar o painel especializado do seu segmento (Mesas, Cozinha, Marmitas ou Padaria)",
    summary: "Fluxo dedicado ativado conforme o ramo de atividade contratado pela sua empresa.",
    steps: [
      "Acesse a aba especializada no menu lateral (Mesas & Comandas, Cozinha & Pedidos, Marmitas & Entregas ou Produção & Perdas).",
      "Abra comandas/pedidos em andamento, lance itens adicionais durante o consumo e envie para o PDV na hora do fechamento da conta.",
      "Caso precise alterar o ramo de atividade da empresa, clique em Configurar Empresa (ícone no topo do menu) > Solicitar Alteração de Segmento.",
    ],
    minPlan: "business",
    requiresSegmentOps: true,
  },

  // ==================== PLANO ENTERPRISE ====================
  {
    id: "ent-api-1",
    category: "Integrações, API & Offline",
    title: "Como gerar chaves de API, integrar e-commerce e operar em modo Offline",
    summary: "Recursos corporativos de alta disponibilidade e integração externa.",
    steps: [
      "Acesse Integrações & API no menu lateral para gerar chaves de acesso seguras para seu e-commerce ou ERP externo.",
      "Em quedas momentâneas de internet, o PDV Enterprise continua registrando vendas localmente e sincroniza a fila automaticamente assim que a conexão retorna (acompanhe pelo indicador Online/Offline no topo).",
    ],
    minPlan: "enterprise",
  },
  // ==================== EXCLUSIVO SUPERADMIN ====================
  {
    id: "sa-1",
    category: "Manual Executivo SuperAdmin",
    title: "1. Gestão de Empresas, Licenças, Ficha Contratual e Troca de Segmento",
    summary:
      "Como ativar novas lojas, suspender inadimplentes, editar dados de contrato e mudar o ramo de um cliente.",
    steps: [
      "Acesse Superadmin > Empresas & Licenças.",
      "Clique em Gerenciar / Auditar na empresa desejada.",
      "Altere o Status da Licença (Ativa, Aguardando Ativação, Inadimplente ou Suspensa), o Plano Comercial, o Vencimento e o Segmento / Ramo de Atividade (que já libera automaticamente os módulos do novo ramo).",
      "Preencha a Ficha Contratual (Responsável, CPF/CNPJ, WhatsApp, E-mail e Endereço) e digite uma justificativa com pelo menos 10 caracteres (gravada na Auditoria).",
    ],
    minPlan: "enterprise",
    superadminOnly: true,
  },
  {
    id: "sa-2",
    category: "Manual Executivo SuperAdmin",
    title: "2. Sincronização de Planos Comerciais (Site, Assinatura e SuperAdmin)",
    summary:
      "Como alterar preços, taxas de implantação, selos e lista de funções em todo o sistema de uma só vez.",
    steps: [
      "Acesse Superadmin > Planos.",
      "Clique em Editar no plano desejado (Essencial, Pro, Business ou Enterprise).",
      "Altere a Mensalidade, Valor/Texto de Implantação, Selo (ex: Principal oferta) ou a lista de Funcionalidades (1 item por linha).",
      "Clique em Salvar Plano e Sincronizar — a vitrine pública (/site) e a tela Minha Assinatura dos clientes são atualizadas instantaneamente.",
    ],
    minPlan: "enterprise",
    superadminOnly: true,
  },
  {
    id: "sa-3",
    category: "Manual Executivo SuperAdmin",
    title: "3. Dados Bancários, Chave PIX e Aprovação de Pagamentos",
    summary: "Como configurar sua conta recebedora e liberar faturas pagas pelos clientes.",
    steps: [
      "Acesse Superadmin > Dados Bancários & PIX.",
      "Cadastre o Titular, Cidade (sem acentos), Banco, Chave PIX oficial e WhatsApp de comprovantes.",
      "Quando um cliente gerar uma fatura PIX e enviar o comprovante, confira o valor no seu extrato bancário e clique em Confirmar Recebimento e Liberar na fila acima do formulário — a licença é estendida automaticamente por +30 dias (ou +365 no anual).",
    ],
    minPlan: "enterprise",
    superadminOnly: true,
  },
  {
    id: "sa-4",
    category: "Manual Executivo SuperAdmin",
    title: "4. Atendimento de Chamados, Comunicados Globais e Trilha de Auditoria",
    summary: "Como responder solicitações dos estabelecimentos, enviar avisos e auditar ações.",
    steps: [
      "Na aba Chamados, visualize de qual estabelecimento veio cada solicitação (incluindo pedidos de troca de segmento), escreva a resposta oficial e clique em Enviar Resposta & Marcar Resolvido.",
      "Na aba Comunicados, publique avisos globais ou direcionados a uma loja específica.",
      "Na aba Auditoria, consulte o histórico imutável de todas as alterações administrativas e inspeções realizadas.",
    ],
    minPlan: "enterprise",
    superadminOnly: true,
  },
];
