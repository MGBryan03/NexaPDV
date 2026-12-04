import { r as __toESM } from "../_runtime.mjs";
import { i as supabase, r as getCurrentCompanyId } from "./client-CXoBwr5G.mjs";
import { i as errMsg } from "./format-DnxzoqY8.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { $t as ChevronUp, Jt as CircleCheck, M as Send, N as Search, O as ShieldCheck, Qt as CircleAlert, Ut as Clock, bt as Headphones, nn as ChevronDown, ot as MessageSquarePlus, un as BookOpen, w as Sparkles } from "../_libs/lucide-react.mjs";
import { n as useQuery, r as useQueryClient, t as useMutation } from "../_libs/tanstack__react-query.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/suporte-D_4JEyOp.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var PLAN_WEIGHT = {
	essencial: 1,
	pro: 2,
	business: 3,
	enterprise: 4
};
function canUserReadArticle(article, userContext) {
	if (userContext.isSuperadmin) return true;
	if (article.superadminOnly) return false;
	if ((PLAN_WEIGHT[userContext.planCode?.toLowerCase() || "essencial"] || 1) < (PLAN_WEIGHT[article.minPlan] || 1)) return false;
	if (article.requiresSegmentOps && !userContext.hasSegmentOps) return false;
	if (article.requiresFiscal && !userContext.fiscalIncluded) return false;
	return true;
}
var NEXAPDV_MANUAL_ARTICLES = [
	{
		id: "impl-1",
		category: "Implantação & Impressora",
		title: "Como configurar sua loja e impressora térmica (58mm ou 80mm)",
		summary: "Configure nome fantasia, telefone, chave PIX e largura da bobina do cupom.",
		steps: [
			"Acesse Implantação no menu lateral (ou clique em Cupom / Impressora dentro do PDV).",
			"Preencha o Nome Comercial, Telefone/WhatsApp e sua Chave PIX para sair nos comprovantes.",
			"Escolha a largura da bobina: 58mm (mini impressoras Bluetooth/USB) ou 80mm (padrão balcão).",
			"Clique em Salvar e Avançar para sincronizar automaticamente com o PDV."
		],
		minPlan: "essencial"
	},
	{
		id: "caixa-1",
		category: "Controle de Caixa",
		title: "Como abrir, reforçar (suprimento), sangrar e fechar o caixa",
		summary: "Fluxo diário obrigatório de abertura e fechamento cego/conferido de turno.",
		steps: [
			"Vá em Controle de Caixa e clique em Abrir Caixa informando o fundo de troco inicial em dinheiro.",
			"Durante o dia, use Suprimento para entrada de troco extra e Sangria para retiradas/pagamentos no balcão.",
			"No fim do expediente, clique em Fechar Caixa, informe os valores contados por forma de pagamento e confira a quebra/sobra."
		],
		minPlan: "essencial"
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
			"Pressione F2 (ou clique em Finalizar), selecione PIX, Dinheiro ou Cartão e confirme a venda."
		],
		minPlan: "essencial"
	},
	{
		id: "prod-1",
		category: "Produtos & Estoque",
		title: "Como cadastrar produtos, calcular margem e importar planilha CSV",
		summary: "Cadastro unitário ou em lote via planilha modelo.",
		steps: [
			"Acesse Produtos & Estoque > Novo Produto e preencha Nome, Preço de Custo, Preço de Venda e Estoque Atual.",
			"Para produtos vendidos por peso (KG), ative a opção Produto Pesável/Balança.",
			"Para cadastrar dezenas de produtos de uma vez, vá em Implantação > Passo 2, baixe o modelo .CSV, preencha e importe."
		],
		minPlan: "essencial"
	},
	{
		id: "vendas-1",
		category: "Histórico de Vendas",
		title: "Como reimprimir comprovante (2ª via) ou cancelar/estornar venda",
		summary: "Consulta de vendas realizadas, reimpressão e estorno com retorno ao estoque.",
		steps: [
			"Acesse Histórico de Vendas e filtre por data, número do cupom ou forma de pagamento.",
			"Clique em Imprimir Cupom para emitir uma 2ª via identificada.",
			"Para cancelar uma venda errada, clique em Cancelar/Estornar (se configurado, será exigido o PIN do Gerente) — o estoque é devolvido automaticamente."
		],
		minPlan: "essencial"
	},
	{
		id: "assinatura-1",
		category: "Minha Assinatura",
		title: "Como renovar mensalidade ou fazer upgrade de plano via PIX",
		summary: "Geração de QR Code PIX Copia e Cola, aplicação de cupons e acompanhamento de licença.",
		steps: [
			"Acesse Minha Assinatura no menu lateral.",
			"Se possuir um cupom promocional, digite o código e clique em Aplicar antes de gerar a fatura.",
			"Escolha o plano desejado (Essencial, Pro, Business ou Enterprise) e gere o QR Code PIX.",
			"Após pagar no app do banco, envie o comprovante ao suporte para liberação imediata."
		],
		minPlan: "essencial"
	},
	{
		id: "pdv-pro-1",
		category: "PDV 2.0 & Operação Avançada",
		title: "Pagamentos divididos, vendas pausadas (em espera) e personalização",
		summary: "Divida a conta em múltiplos meios de pagamento ou pause um atendimento sem perder o carrinho.",
		steps: [
			"Na tela de finalização (F2), adicione mais de uma forma de pagamento (ex: parte em PIX e parte em Dinheiro ou Cartão).",
			"Se o cliente esquecer algo na prateleira, clique em Pausar (F4) para colocar a venda Em Espera e atender o próximo da fila.",
			"Clique em Em Espera (F6) a qualquer momento para retomar o carrinho pausado."
		],
		minPlan: "pro"
	},
	{
		id: "equipe-pro-1",
		category: "Equipe & Permissões",
		title: "Como cadastrar operadores, cargos e definir o PIN do Gerente",
		summary: "Controle quem pode dar descontos, cancelar vendas, fechar caixa ou ver relatórios.",
		steps: [
			"Acesse Equipe & Permissões no menu lateral.",
			"Crie cargos personalizados (ex: Operador de Caixa, Gerente, Estoquista) marcando apenas as permissões desejadas e o limite máximo de desconto (%).",
			"Cadastre o PIN de Segurança do Gerente para autorizar estornos e fechamentos sensíveis no balcão."
		],
		minPlan: "pro"
	},
	{
		id: "rel-pro-1",
		category: "Dashboard & Relatórios",
		title: "Como acompanhar faturamento, ticket médio e curva ABC de produtos",
		summary: "Indicadores gerenciais em tempo real e exportação de relatórios.",
		steps: ["Acesse Dashboard para visualizar vendas do dia, formas de pagamento mais usadas e alertas de estoque baixo.", "Em Relatórios, filtre por período para analisar produtos mais vendidos, desempenho por operador e movimentações de caixa."],
		minPlan: "pro"
	},
	{
		id: "fin-bus-1",
		category: "Financeiro & Fiado",
		title: "Como vender no Fiado (Crediário) e controlar Contas a Pagar/Receber",
		summary: "Gestão completa do fluxo de caixa, despesas fixas e recebimento de clientes.",
		steps: [
			"Cadastre o cliente em Clientes & CRM com telefone e limite de crédito.",
			"No PDV, finalize a venda escolhendo a opção Fiado / Crediário e vinculando o cliente.",
			"Para dar baixa quando o cliente pagar (total ou parcial), acesse Clientes & CRM ou Financeiro > Contas a Receber.",
			"Cadastre aluguel, energia e boletos em Contas a Pagar para acompanhar o lucro líquido real."
		],
		minPlan: "business"
	},
	{
		id: "compras-bus-1",
		category: "Compras & Fornecedores",
		title: "Como registrar entradas de compras e atualizar preço de custo",
		summary: "Reposição de estoque vinculada a fornecedores e histórico de compras.",
		steps: ["Cadastre seus distribuidores em Compras & Fornecedores.", "Ao receber mercadoria, lance uma Nova Compra informando os itens, quantidades e valores pagos — o estoque e o custo médio são atualizados automaticamente."],
		minPlan: "business"
	},
	{
		id: "fiscal-bus-1",
		category: "Módulo Fiscal (NFC-e / NF-e)",
		title: "Como configurar Certificado A1, CSC e emitir NFC-e (Cupom Fiscal)",
		summary: "Emissão opcional de NFC-e (Modelo 65) e NF-e (Modelo 55) com DANFE e QR Code.",
		steps: [
			"Acesse Módulo Fiscal, informe CNPJ, Inscrição Estadual, Regime Tributário, Série e Código CSC fornecido pela SEFAZ.",
			"No PDV, ative a chave NFC-e: ON na barra superior quando desejar emitir o cupom fiscal automaticamente ao finalizar a venda.",
			"Você também pode emitir ou reimprimir o DANFE depois através do Histórico de Vendas."
		],
		minPlan: "business",
		requiresFiscal: true
	},
	{
		id: "seg-bus-1",
		category: "Operação Especializada do Segmento",
		title: "Como usar o painel especializado do seu segmento (Mesas, Cozinha, Marmitas ou Padaria)",
		summary: "Fluxo dedicado ativado conforme o ramo de atividade contratado pela sua empresa.",
		steps: [
			"Acesse a aba especializada no menu lateral (Mesas & Comandas, Cozinha & Pedidos, Marmitas & Entregas ou Produção & Perdas).",
			"Abra comandas/pedidos em andamento, lance itens adicionais durante o consumo e envie para o PDV na hora do fechamento da conta.",
			"Caso precise alterar o ramo de atividade da empresa, clique em Configurar Empresa (ícone no topo do menu) > Solicitar Alteração de Segmento."
		],
		minPlan: "business",
		requiresSegmentOps: true
	},
	{
		id: "ent-api-1",
		category: "Integrações, API & Offline",
		title: "Como gerar chaves de API, integrar e-commerce e operar em modo Offline",
		summary: "Recursos corporativos de alta disponibilidade e integração externa.",
		steps: ["Acesse Integrações & API no menu lateral para gerar chaves de acesso seguras para seu e-commerce ou ERP externo.", "Em quedas momentâneas de internet, o PDV Enterprise continua registrando vendas localmente e sincroniza a fila automaticamente assim que a conexão retorna (acompanhe pelo indicador Online/Offline no topo)."],
		minPlan: "enterprise"
	},
	{
		id: "sa-1",
		category: "Manual Executivo SuperAdmin",
		title: "1. Gestão de Empresas, Licenças, Ficha Contratual e Troca de Segmento",
		summary: "Como ativar novas lojas, suspender inadimplentes, editar dados de contrato e mudar o ramo de um cliente.",
		steps: [
			"Acesse Superadmin > Empresas & Licenças.",
			"Clique em Gerenciar / Auditar na empresa desejada.",
			"Altere o Status da Licença (Ativa, Aguardando Ativação, Inadimplente ou Suspensa), o Plano Comercial, o Vencimento e o Segmento / Ramo de Atividade (que já libera automaticamente os módulos do novo ramo).",
			"Preencha a Ficha Contratual (Responsável, CPF/CNPJ, WhatsApp, E-mail e Endereço) e digite uma justificativa com pelo menos 10 caracteres (gravada na Auditoria)."
		],
		minPlan: "enterprise",
		superadminOnly: true
	},
	{
		id: "sa-2",
		category: "Manual Executivo SuperAdmin",
		title: "2. Sincronização de Planos Comerciais (Site, Assinatura e SuperAdmin)",
		summary: "Como alterar preços, taxas de implantação, selos e lista de funções em todo o sistema de uma só vez.",
		steps: [
			"Acesse Superadmin > Planos.",
			"Clique em Editar no plano desejado (Essencial, Pro, Business ou Enterprise).",
			"Altere a Mensalidade, Valor/Texto de Implantação, Selo (ex: Principal oferta) ou a lista de Funcionalidades (1 item por linha).",
			"Clique em Salvar Plano e Sincronizar — a vitrine pública (/site) e a tela Minha Assinatura dos clientes são atualizadas instantaneamente."
		],
		minPlan: "enterprise",
		superadminOnly: true
	},
	{
		id: "sa-3",
		category: "Manual Executivo SuperAdmin",
		title: "3. Dados Bancários, Chave PIX e Aprovação de Pagamentos",
		summary: "Como configurar sua conta recebedora e liberar faturas pagas pelos clientes.",
		steps: [
			"Acesse Superadmin > Dados Bancários & PIX.",
			"Cadastre o Titular, Cidade (sem acentos), Banco, Chave PIX oficial e WhatsApp de comprovantes.",
			"Quando um cliente gerar uma fatura PIX e enviar o comprovante, confira o valor no seu extrato bancário e clique em Confirmar Recebimento e Liberar na fila acima do formulário — a licença é estendida automaticamente por +30 dias (ou +365 no anual)."
		],
		minPlan: "enterprise",
		superadminOnly: true
	},
	{
		id: "sa-4",
		category: "Manual Executivo SuperAdmin",
		title: "4. Atendimento de Chamados, Comunicados Globais e Trilha de Auditoria",
		summary: "Como responder solicitações dos estabelecimentos, enviar avisos e auditar ações.",
		steps: [
			"Na aba Chamados, visualize de qual estabelecimento veio cada solicitação (incluindo pedidos de troca de segmento), escreva a resposta oficial e clique em Enviar Resposta & Marcar Resolvido.",
			"Na aba Comunicados, publique avisos globais ou direcionados a uma loja específica.",
			"Na aba Auditoria, consulte o histórico imutável de todas as alterações administrativas e inspeções realizadas."
		],
		minPlan: "enterprise",
		superadminOnly: true
	}
];
function SuportePage() {
	const qc = useQueryClient();
	const [activeTab, setActiveTab] = (0, import_react.useState)("manuais");
	const [searchTerm, setSearchTerm] = (0, import_react.useState)("");
	const [selectedCategory, setSelectedCategory] = (0, import_react.useState)("TODOS");
	const [openArticleId, setOpenArticleId] = (0, import_react.useState)(null);
	const [subject, setSubject] = (0, import_react.useState)("");
	const [category, setCategory] = (0, import_react.useState)("Dúvida Operacional");
	const [message, setMessage] = (0, import_react.useState)("");
	(0, import_react.useEffect)(() => {
		const params = new URLSearchParams(window.location.search);
		const tabParam = params.get("tab");
		const catParam = params.get("categoria");
		const assuntoParam = params.get("assunto");
		if (tabParam === "chamados") setActiveTab("chamados");
		if (catParam === "segmento") setCategory("segmento");
		if (assuntoParam) setSubject(assuntoParam);
	}, []);
	const { data: accessState } = useQuery({
		queryKey: ["support-access-state"],
		queryFn: async () => {
			const { data: { session } } = await supabase.auth.getSession();
			if (!session?.user) return {
				isSuperadmin: false,
				planCode: "essencial",
				hasSegmentOps: false,
				fiscalIncluded: false
			};
			const { data: profile } = await supabase.from("user_profiles").select("company_id, is_superadmin").eq("id", session.user.id).maybeSingle();
			const isSuperadmin = Boolean(profile?.is_superadmin);
			if (!profile?.company_id) return {
				isSuperadmin,
				planCode: "essencial",
				hasSegmentOps: false,
				fiscalIncluded: false
			};
			const { data: comp } = await supabase.from("companies").select("plan_code, enabled_modules, fiscal_enabled").eq("id", profile.company_id).maybeSingle();
			const mods = Array.isArray(comp?.enabled_modules) ? comp.enabled_modules : [];
			return {
				isSuperadmin,
				planCode: String(comp?.plan_code || "essencial").toLowerCase(),
				hasSegmentOps: mods.includes("segment_ops"),
				fiscalIncluded: Boolean(comp?.fiscal_enabled || mods.includes("fiscal"))
			};
		}
	});
	const { data: tickets = [] } = useQuery({
		queryKey: ["my-support-tickets"],
		queryFn: async () => {
			const companyId = await getCurrentCompanyId();
			if (!companyId) return [];
			const { data, error } = await supabase.from("saas_support_tickets").select("*").eq("company_id", companyId).order("created_at", { ascending: false });
			if (error) {
				console.warn("Erro ao carregar chamados:", error.message);
				return [];
			}
			return data || [];
		}
	});
	const createTicketMutation = useMutation({
		mutationFn: async () => {
			const companyId = await getCurrentCompanyId();
			const { data: { session } } = await supabase.auth.getSession();
			if (!companyId || !session?.user) throw new Error("Sessão ou empresa não identificada.");
			const { error } = await supabase.from("saas_support_tickets").insert({
				company_id: companyId,
				user_email: session.user.email || "",
				category,
				subject: subject.trim(),
				description: message.trim(),
				status: "aberto"
			});
			if (error) throw error;
		},
		onSuccess: () => {
			toast.success("Chamado enviado com sucesso! Nossa equipe responderá em breve.");
			setSubject("");
			setMessage("");
			qc.invalidateQueries({ queryKey: ["my-support-tickets"] });
			qc.invalidateQueries({ queryKey: ["superadmin-all-tickets"] });
		},
		onError: (err) => {
			toast.error(errMsg(err));
		}
	});
	const isSuperadmin = Boolean(accessState?.isSuperadmin);
	const planCode = accessState?.planCode || "essencial";
	const hasSegmentOps = Boolean(accessState?.hasSegmentOps);
	const fiscalIncluded = Boolean(accessState?.fiscalIncluded);
	const allowedArticles = (0, import_react.useMemo)(() => {
		return NEXAPDV_MANUAL_ARTICLES.filter((article) => canUserReadArticle(article, {
			isSuperadmin,
			planCode,
			hasSegmentOps,
			fiscalIncluded
		}));
	}, [
		isSuperadmin,
		planCode,
		hasSegmentOps,
		fiscalIncluded
	]);
	const categories = (0, import_react.useMemo)(() => {
		return ["TODOS", ...Array.from(new Set(allowedArticles.map((a) => a.category)))];
	}, [allowedArticles]);
	const filteredArticles = (0, import_react.useMemo)(() => {
		return allowedArticles.filter((article) => {
			const matchesCategory = selectedCategory === "TODOS" || article.category === selectedCategory;
			const q = searchTerm.trim().toLowerCase();
			if (!q) return matchesCategory;
			return matchesCategory && (article.title.toLowerCase().includes(q) || article.summary.toLowerCase().includes(q) || article.category.toLowerCase().includes(q) || article.steps.some((s) => s.toLowerCase().includes(q)));
		});
	}, [
		allowedArticles,
		selectedCategory,
		searchTerm
	]);
	const handleOpenTicket = (e) => {
		e.preventDefault();
		if (!subject.trim() || !message.trim()) {
			toast.error("Preencha o assunto e a descrição do problema.");
			return;
		}
		createTicketMutation.mutate();
	};
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "max-w-6xl mx-auto space-y-6 pb-12",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "bg-[#0d1e3d] border border-slate-800 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-1",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center gap-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Headphones, { className: "w-6 h-6 text-[#10b981]" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
								className: "text-2xl font-bold text-white",
								children: "Central de Ajuda & Suporte"
							}),
							isSuperadmin ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
								className: "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { className: "w-3.5 h-3.5" }), " Modo SuperAdmin (Acesso Total)"]
							}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
								className: "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#10b981]/15 text-[#10b981] border border-[#10b981]/30 uppercase",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sparkles, { className: "w-3.5 h-3.5" }),
									" Plano ",
									planCode
								]
							})
						]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-sm text-slate-400",
						children: "Consulte os manuais passo a passo liberados para o seu plano ou abra um chamado direto com nossa equipe."
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex bg-[#071329] p-1 rounded-xl border border-slate-800 self-start md:self-auto",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => setActiveTab("manuais"),
						className: `flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${activeTab === "manuais" ? "bg-[#10b981] text-white shadow" : "text-slate-400 hover:text-white"}`,
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(BookOpen, { className: "w-4 h-4" }),
							"Manuais & Tutoriais (",
							allowedArticles.length,
							")"
						]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => setActiveTab("chamados"),
						className: `flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${activeTab === "chamados" ? "bg-[#10b981] text-white shadow" : "text-slate-400 hover:text-white"}`,
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(MessageSquarePlus, { className: "w-4 h-4" }),
							"Meus Chamados (",
							tickets.length,
							")"
						]
					})]
				})]
			}),
			activeTab === "manuais" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "relative",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Search, { className: "w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							type: "text",
							value: searchTerm,
							onChange: (e) => setSearchTerm(e.target.value),
							placeholder: "Pesquisar dúvida, funcionalidade ou passo a passo (ex: caixa, PIX, NFC-e, fiado)...",
							className: "w-full bg-[#0d1e3d] border border-slate-800 rounded-xl pl-12 pr-4 py-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#10b981]"
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "flex flex-wrap gap-2",
						children: categories.map((cat) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => setSelectedCategory(cat),
							className: `px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${selectedCategory === cat ? "bg-[#10b981]/20 border-[#10b981] text-[#10b981]" : "bg-[#0d1e3d] border-slate-800 text-slate-400 hover:text-white hover:border-slate-700"}`,
							children: cat === "TODOS" ? "Todos os Manuais" : cat
						}, cat))
					}),
					filteredArticles.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "bg-[#0d1e3d]/60 border border-slate-800 rounded-2xl p-10 text-center space-y-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleAlert, { className: "w-8 h-8 text-slate-500 mx-auto" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-slate-300 font-medium",
								children: "Nenhum manual encontrado para esse filtro."
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-xs text-slate-500",
								children: "Tente buscar por outra palavra-chave ou abra um chamado na aba ao lado."
							})
						]
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "space-y-3",
						children: filteredArticles.map((article) => {
							const isOpen = openArticleId === article.id;
							return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "bg-[#0d1e3d] border border-slate-800 rounded-xl overflow-hidden transition hover:border-slate-700",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									onClick: () => setOpenArticleId(isOpen ? null : article.id),
									className: "w-full p-5 text-left flex items-start justify-between gap-4 cursor-pointer",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1.5",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "flex flex-wrap items-center gap-2",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													className: "text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-slate-800 text-[#10b981]",
													children: article.category
												}), article.superadminOnly && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													className: "text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30",
													children: "Exclusivo SuperAdmin"
												})]
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
												className: "text-base font-semibold text-white",
												children: article.title
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
												className: "text-sm text-slate-400",
												children: article.summary
											})
										]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "p-2 rounded-lg bg-[#071329] border border-slate-800 text-slate-400 shrink-0",
										children: isOpen ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChevronUp, { className: "w-4 h-4 text-[#10b981]" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChevronDown, { className: "w-4 h-4" })
									})]
								}), isOpen && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "px-5 pb-5 pt-2 border-t border-slate-800/80 bg-[#071329]/60 space-y-3",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
										className: "text-xs font-semibold uppercase tracking-wider text-slate-400",
										children: "Passo a Passo:"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ol", {
										className: "space-y-2.5",
										children: article.steps.map((step, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
											className: "flex items-start gap-3 text-sm text-slate-200",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "w-6 h-6 rounded-full bg-[#10b981]/20 text-[#10b981] border border-[#10b981]/30 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5",
												children: idx + 1
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "leading-relaxed",
												children: step
											})]
										}, idx))
									})]
								})]
							}, article.id);
						})
					})
				]
			}),
			activeTab === "chamados" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid grid-cols-1 lg:grid-cols-12 gap-6",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
					onSubmit: handleOpenTicket,
					className: "lg:col-span-5 bg-[#0d1e3d] border border-slate-800 rounded-2xl p-6 space-y-4 self-start",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h2", {
								className: "text-lg font-bold text-white flex items-center gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(MessageSquarePlus, { className: "w-5 h-5 text-[#10b981]" }), "Abrir Novo Chamado"]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-xs text-slate-400",
								children: "Precisa de ajuda técnica, financeiro ou alteração cadastral? Envie para nossa equipe."
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-1.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
								className: "text-xs font-medium text-slate-300",
								children: "Categoria"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
								value: category,
								onChange: (e) => setCategory(e.target.value),
								className: "w-full bg-[#071329] border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#10b981]",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "operacional",
										children: "Dúvida Operacional"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "segmento",
										children: "Alteração de Segmento"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "tecnico",
										children: "Suporte Técnico / Erro"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "financeiro",
										children: "Financeiro & Assinatura"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "fiscal",
										children: "Módulo Fiscal (NFC-e)"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "melhoria",
										children: "Sugestão de Melhoria"
									})
								]
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-1.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
								className: "text-xs font-medium text-slate-300",
								children: "Assunto"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								type: "text",
								value: subject,
								onChange: (e) => setSubject(e.target.value),
								placeholder: "Ex: Dúvida na configuração da impressora 80mm",
								className: "w-full bg-[#071329] border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-[#10b981]"
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-1.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
								className: "text-xs font-medium text-slate-300",
								children: "Descrição detalhada"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
								rows: 4,
								value: message,
								onChange: (e) => setMessage(e.target.value),
								placeholder: "Explique o que aconteceu ou o que você precisa...",
								className: "w-full bg-[#071329] border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-[#10b981] resize-none"
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
							type: "submit",
							disabled: createTicketMutation.isPending,
							className: "w-full bg-[#10b981] hover:bg-[#0d9488] disabled:opacity-50 text-white font-semibold py-2.5 px-4 rounded-xl text-sm flex items-center justify-center gap-2 transition cursor-pointer",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Send, { className: "w-4 h-4" }), createTicketMutation.isPending ? "Enviando..." : "Enviar Chamado"]
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "lg:col-span-7 space-y-3",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h2", {
						className: "text-lg font-bold text-white",
						children: [
							"Histórico de Solicitações (",
							tickets.length,
							")"
						]
					}), tickets.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "bg-[#0d1e3d]/60 border border-slate-800 rounded-2xl p-10 text-center space-y-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "w-8 h-8 text-slate-600 mx-auto" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-sm text-slate-300 font-medium",
								children: "Você ainda não abriu nenhum chamado."
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-xs text-slate-500",
								children: "Use o formulário ao lado sempre que precisar falar com o suporte."
							})
						]
					}) : tickets.map((t) => {
						const isResolved = t.status === "resolved" || t.status === "resolvido";
						return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "bg-[#0d1e3d] border border-slate-800 rounded-xl p-5 space-y-3",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-start justify-between gap-3",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "text-[11px] font-medium px-2 py-0.5 rounded bg-slate-800 text-slate-300",
											children: t.category || "Suporte"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
											className: "text-base font-semibold text-white",
											children: t.subject
										})]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: `inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 ${isResolved ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30" : "bg-amber-500/15 text-amber-300 border border-amber-500/30"}`,
										children: isResolved ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "w-3.5 h-3.5" }), " Resolvido"] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Clock, { className: "w-3.5 h-3.5" }), " Em Análise"] })
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-sm text-slate-300 whitespace-pre-line",
									children: t.description || t.message
								}),
								(t.admin_reply || t.adminReply) && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "bg-emerald-950/30 border border-emerald-500/30 rounded-xl p-4 space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
										className: "text-xs font-semibold text-[#10b981] flex items-center gap-1.5",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { className: "w-4 h-4" }), " Resposta do Suporte NexaPDV:"]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
										className: "text-sm text-slate-200 whitespace-pre-line",
										children: t.admin_reply || t.adminReply
									})]
								})
							]
						}, t.id || t._id);
					})]
				})]
			})
		]
	});
}
//#endregion
export { SuportePage as component };
