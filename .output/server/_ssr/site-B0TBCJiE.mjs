import { r as __toESM } from "../_runtime.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { b as Link } from "../_libs/@tanstack/react-router+[...].mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { K as Play, O as ShieldCheck, S as Store, T as ShoppingCart, _ as Trash2, _n as Activity, in as Check, nt as MonitorDown, t as Zap, w as Sparkles } from "../_libs/lucide-react.mjs";
import { n as useQuery } from "../_libs/tanstack__react-query.mjs";
import { t as Badge } from "./badge-D38b0D5K.mjs";
import { n as fetchActiveSaasPlans } from "./superadmin.service-Cy2jlD5d.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/site-B0TBCJiE.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var COMMERCIAL_PLANS = [
	{
		code: "essencial",
		name: "NexaPDV Essencial",
		priceLabel: "R$ 100,00",
		priceSuffix: "/mês",
		setupFeeLabel: "Implantação: R$ 400,00",
		idealFor: "Ideal para pequenos bares, adegas e comércios de bairro.",
		features: [
			"1 terminal de caixa",
			"Frente de caixa completa",
			"Cadastro de produtos",
			"Controle de estoque básico",
			"Histórico de vendas",
			"Abertura e fechamento de caixa",
			"Comprovantes não fiscais",
			"Hospedagem e manutenção",
			"Atualizações de segurança",
			"Suporte básico"
		]
	},
	{
		code: "pro",
		name: "NexaPDV Pro",
		priceLabel: "R$ 159,90",
		priceSuffix: "/mês",
		setupFeeLabel: "Implantação: R$ 700,00",
		badge: "Principal oferta",
		idealFor: "Ideal para estabelecimentos que precisam de maior controle operacional.",
		features: [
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
			"Personalização de comprovantes"
		]
	},
	{
		code: "business",
		name: "NexaPDV Business",
		priceLabel: "R$ 229,90",
		priceSuffix: "/mês",
		setupFeeLabel: "Implantação: R$ 1.000,00",
		idealFor: "Ideal para empresas que desejam centralizar toda a gestão do estabelecimento.",
		features: [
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
			"Suporte prioritário"
		]
	},
	{
		code: "enterprise",
		name: "NexaPDV Enterprise",
		priceLabel: "R$ 349,90",
		priceSuffix: "/mês, a partir de",
		setupFeeLabel: "Implantação: a partir de R$ 1.800,00",
		idealFor: "Ideal para empresas maiores. Integrações personalizadas e serviços fiscais sob orçamento.",
		features: [
			"Tudo do plano Business",
			"Múltiplas filiais",
			"Terminais adicionais conforme contrato",
			"Funcionamento offline",
			"Aplicativo desktop avançado",
			"Acesso à API",
			"Integração com e-commerce",
			"Sincronização de estoque",
			"Integrações comerciais",
			"Treinamento especializado",
			"Suporte prioritário com prazo contratual"
		]
	}
];
var DEMO_CATALOG = [
	{
		id: "1",
		name: "Combo X-Burger + Refri",
		price: 32.9
	},
	{
		id: "2",
		name: "Cerveja Lata 350ml",
		price: 6.5
	},
	{
		id: "3",
		name: "Marmitex Executiva G",
		price: 24
	},
	{
		id: "4",
		name: "Água Mineral 500ml",
		price: 4
	}
];
function NexaCommercialSitePage() {
	const [demoCart, setDemoCart] = (0, import_react.useState)([{
		id: "1",
		name: "Combo X-Burger + Refri",
		price: 32.9,
		qty: 1
	}]);
	const [legalModal, setLegalModal] = (0, import_react.useState)(null);
	const { data: dbPlans } = useQuery({
		queryKey: ["public-saas-plans"],
		queryFn: fetchActiveSaasPlans,
		staleTime: 3e4
	});
	const displayedPlans = dbPlans && dbPlans.length > 0 ? dbPlans.map((p) => ({
		code: p.code,
		name: p.name,
		priceLabel: `R$ ${Number(p.monthly_price).toFixed(2).replace(".", ",")}`,
		priceSuffix: p.price_suffix || "/mês",
		setupFeeLabel: p.setup_fee_label || `Implantação: R$ ${Number(p.setup_fee || 0).toFixed(2).replace(".", ",")}`,
		badge: p.badge_label || void 0,
		idealFor: p.ideal_for || "",
		features: p.features || []
	})) : COMMERCIAL_PLANS;
	const demoTotal = demoCart.reduce((acc, item) => acc + item.price * item.qty, 0);
	function addDemoItem(item) {
		setDemoCart((prev) => {
			if (prev.find((p) => p.id === item.id)) return prev.map((p) => p.id === item.id ? {
				...p,
				qty: p.qty + 1
			} : p);
			return [...prev, {
				...item,
				qty: 1
			}];
		});
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "min-h-screen bg-background text-foreground",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("header", {
				className: "sticky top-0 z-30 border-b bg-background/90 backdrop-blur",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-4",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2 font-bold text-lg",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Store, { className: "h-6 w-6 text-emerald-500" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "NexaPDV" })]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("nav", {
							className: "hidden md:flex items-center gap-6 text-xs font-medium text-muted-foreground",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", {
									href: "#funcionalidades",
									className: "hover:text-foreground",
									children: "Funcionalidades"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", {
									href: "#demo",
									className: "hover:text-foreground",
									children: "Demonstração"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", {
									href: "#planos",
									className: "hover:text-foreground",
									children: "Planos & Preços"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", {
									href: "#comparativo",
									className: "hover:text-foreground",
									children: "Comparativo"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("a", {
									href: "#status",
									className: "hover:text-foreground flex items-center gap-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "h-2 w-2 rounded-full bg-emerald-500" }), "Status: 100% Online"]
								})
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", {
								href: "/auth",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									size: "sm",
									variant: "outline",
									children: "Entrar no Sistema"
								})
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", {
								href: "/auth?mode=up",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									size: "sm",
									children: "Cadastrar Empresa"
								})
							})]
						})
					]
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				className: "max-w-7xl mx-auto px-4 py-14 md:py-20 text-center space-y-6",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
						variant: "outline",
						className: "border-emerald-500/40 text-emerald-500",
						children: "Sistema Completo de PDV, Estoque, Financeiro & Gestão Comercial"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "text-3xl md:text-5xl font-extrabold tracking-tight max-w-3xl mx-auto",
						children: "Venda rápido no balcão e controle toda a sua loja em um único sistema"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-sm md:text-base text-muted-foreground max-w-2xl mx-auto",
						children: "Do pequeno comércio de bairro às operações com múltiplos caixas e filiais. PDV ágil, controle de estoque, fiado, financeiro, CRM e aplicativo desktop para Windows."
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center justify-center gap-3 pt-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", {
								href: "/auth?mode=up",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
									size: "lg",
									className: "gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sparkles, { className: "h-4 w-4" }), "Criar Conta da Minha Empresa"]
								})
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", {
								href: "#demo",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
									size: "lg",
									variant: "outline",
									className: "gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Play, { className: "h-4 w-4" }), "Testar Demonstração Interativa"]
								})
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/download",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
									size: "lg",
									variant: "secondary",
									className: "gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(MonitorDown, { className: "h-4 w-4" }), "Baixar App Windows (.exe)"]
								})
							})
						]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				id: "funcionalidades",
				className: "max-w-7xl mx-auto px-4 py-10 grid gap-4 md:grid-cols-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border bg-card p-5 space-y-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Zap, { className: "h-5 w-5 text-emerald-500" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
								className: "font-bold text-sm",
								children: "Frente de Caixa Ultra-Rápido"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-xs text-muted-foreground",
								children: "Atalhos de teclado, leitor de código de barras, balança, venda suspensa, pagamentos divididos e impressão térmica 58mm/80mm."
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border bg-card p-5 space-y-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { className: "h-5 w-5 text-emerald-500" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
								className: "font-bold text-sm",
								children: "Estoque, Financeiro & Fiado"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-xs text-muted-foreground",
								children: "Controle de entradas, inventário, contas a pagar/receber, fluxo de caixa, lucratividade real e caderneta de fiado por cliente."
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border bg-card p-5 space-y-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Activity, { className: "h-5 w-5 text-emerald-500" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
								className: "font-bold text-sm",
								children: "Multi-empresa & App Windows"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-xs text-muted-foreground",
								children: "Acesse pelo navegador ou instale o executável nativo no Windows com suporte a operação offline no plano Enterprise."
							})
						]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("section", {
				id: "demo",
				className: "max-w-5xl mx-auto px-4 py-12",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-2xl border bg-card p-6 space-y-4",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center justify-between gap-2 border-b pb-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h2", {
							className: "text-lg font-bold flex items-center gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShoppingCart, { className: "h-5 w-5 text-emerald-500" }), "Demonstração Interativa — Simulador de Caixa NexaPDV"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-muted-foreground",
							children: "Clique nos produtos abaixo para simular uma venda instantânea no balcão."
						})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
							variant: "outline",
							children: "Modo Demonstração"
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "grid gap-4 md:grid-cols-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs font-semibold text-muted-foreground",
								children: "Catálogo Rápido"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "grid grid-cols-2 gap-2",
								children: DEMO_CATALOG.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									onClick: () => addDemoItem(item),
									className: "rounded-lg border p-3 text-left hover:border-emerald-500 transition text-xs space-y-1 bg-background",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "font-semibold",
										children: item.name
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-emerald-500 font-bold",
										children: ["R$ ", item.price.toFixed(2).replace(".", ",")]
									})]
								}, item.id))
							})]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "rounded-xl border bg-background p-4 flex flex-col justify-between space-y-3 text-xs",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "font-semibold flex items-center justify-between",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Cupom da Venda" }), demoCart.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
										type: "button",
										onClick: () => setDemoCart([]),
										className: "text-destructive flex items-center gap-1 hover:underline",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, { className: "h-3.5 w-3.5" }), " Limpar"]
									})]
								}), demoCart.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-muted-foreground py-6 text-center",
									children: "Clique em um produto ao lado para iniciar a venda."
								}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "divide-y max-h-36 overflow-y-auto",
									children: demoCart.map((c) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "py-1.5 flex items-center justify-between",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
											c.qty,
											"x ",
											c.name
										] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("strong", { children: ["R$ ", (c.price * c.qty).toFixed(2).replace(".", ",")] })]
									}, c.id))
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "border-t pt-3 flex items-center justify-between",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-muted-foreground",
									children: "Total a Pagar"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "text-xl font-extrabold text-emerald-500",
									children: ["R$ ", demoTotal.toFixed(2).replace(".", ",")]
								})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									size: "sm",
									disabled: demoCart.length === 0,
									onClick: () => {
										toast.success(`Venda demo de R$ ${demoTotal.toFixed(2).replace(".", ",")} finalizada em menos de 1 segundo!`);
										setDemoCart([]);
									},
									children: "Finalizar Venda (PIX / Dinheiro)"
								})]
							})]
						})]
					})]
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				id: "planos",
				className: "max-w-7xl mx-auto px-4 py-12 space-y-6",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "text-center space-y-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "text-2xl md:text-3xl font-bold",
						children: "Planos e Preços Transparentes"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs md:text-sm text-muted-foreground",
						children: "Escolha o plano ideal para o tamanho da sua operação e evolua quando precisar."
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "grid gap-4 md:grid-cols-2 lg:grid-cols-4",
					children: displayedPlans.map((plan) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: `rounded-2xl border bg-card p-5 flex flex-col justify-between ${plan.badge ? "border-emerald-500 ring-1 ring-emerald-500/40" : ""}`,
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-start justify-between gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
									className: "text-base font-bold",
									children: plan.name
								}), plan.badge && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
									variant: "secondary",
									children: plan.badge
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "mt-3",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-3xl font-extrabold text-emerald-600 dark:text-emerald-400",
										children: plan.priceLabel
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-xs text-muted-foreground ml-1",
										children: plan.priceSuffix
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-xs font-medium mt-1",
										children: plan.setupFeeLabel
									})
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("hr", { className: "my-4 border-border" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
								className: "space-y-2 text-xs",
								children: plan.features.map((feat, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
									className: "flex items-start gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, { className: "h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: feat })]
								}, i))
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-[11px] text-muted-foreground mt-4",
								children: plan.idealFor
							})
						] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", {
							href: "/auth?mode=up",
							className: "mt-6 block",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								className: "w-full",
								size: "sm",
								variant: plan.badge ? "default" : "outline",
								children: ["Contratar ", plan.name.replace("NexaPDV ", "")]
							})
						})]
					}, plan.code))
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", {
				id: "comparativo",
				className: "max-w-6xl mx-auto px-4 py-12 space-y-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
					className: "text-2xl font-bold",
					children: "Comparativo dos planos"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "rounded-xl border bg-card overflow-x-auto",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
						className: "w-full text-xs",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
							className: "border-b text-left",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "p-3.5 font-semibold",
									children: "Funcionalidade"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "p-3.5 text-center font-semibold",
									children: "Essencial"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "p-3.5 text-center font-semibold",
									children: "Pro"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "p-3.5 text-center font-semibold",
									children: "Business"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "p-3.5 text-center font-semibold",
									children: "Enterprise"
								})
							]
						}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tbody", {
							className: "divide-y",
							children: [
								[
									{
										label: "PDV",
										values: [
											true,
											true,
											true,
											true
										]
									},
									{
										label: "Estoque básico",
										values: [
											true,
											true,
											true,
											true
										]
									},
									{
										label: "Controle de caixa",
										values: [
											true,
											true,
											true,
											true
										]
									},
									{
										label: "Estoque avançado",
										values: [
											false,
											true,
											true,
											true
										]
									},
									{
										label: "Múltiplos caixas",
										values: [
											false,
											true,
											true,
											true
										]
									},
									{
										label: "Permissões avançadas",
										values: [
											false,
											true,
											true,
											true
										]
									},
									{
										label: "Dashboard",
										values: [
											false,
											true,
											true,
											true
										]
									},
									{
										label: "Relatórios avançados",
										values: [
											false,
											true,
											true,
											true
										]
									},
									{
										label: "CRM",
										values: [
											false,
											false,
											true,
											true
										]
									},
									{
										label: "Fornecedores",
										values: [
											false,
											false,
											true,
											true
										]
									},
									{
										label: "Financeiro",
										values: [
											false,
											false,
											true,
											true
										]
									},
									{
										label: "Fidelização",
										values: [
											false,
											false,
											true,
											true
										]
									},
									{
										label: "Offline",
										values: [
											false,
											false,
											false,
											true
										]
									},
									{
										label: "API",
										values: [
											false,
											false,
											false,
											true
										]
									},
									{
										label: "E-commerce integrado",
										values: [
											false,
											false,
											false,
											true
										]
									},
									{
										label: "Múltiplas filiais",
										values: [
											false,
											false,
											false,
											true
										]
									}
								].map((row) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
									className: "hover:bg-muted/30",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "p-3.5 font-medium",
										children: row.label
									}), row.values.map((has, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "p-3.5 text-center",
										children: has ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, { className: "h-4 w-4 text-emerald-500 mx-auto" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "text-muted-foreground",
											children: "—"
										})
									}, idx))]
								}, row.label)),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
									className: "font-semibold bg-muted/20",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "p-3.5",
											children: "Implantação"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "p-3.5 text-center",
											children: "R$ 400"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "p-3.5 text-center",
											children: "R$ 700"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "p-3.5 text-center",
											children: "R$ 1.000"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "p-3.5 text-center",
											children: "R$ 1.800+"
										})
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
									className: "font-bold bg-muted/20",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "p-3.5",
											children: "Mensalidade"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "p-3.5 text-center",
											children: "R$ 100"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "p-3.5 text-center",
											children: "R$ 159,90"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "p-3.5 text-center",
											children: "R$ 229,90"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "p-3.5 text-center",
											children: "R$ 349,90+"
										})
									]
								})
							]
						})]
					})
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("section", {
				id: "status",
				className: "max-w-5xl mx-auto px-4 py-8",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-xl border bg-card p-5 space-y-3",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
							className: "font-bold text-sm",
							children: "Status dos Serviços NexaPDV"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
							className: "bg-emerald-500/15 text-emerald-500 border-emerald-500/30",
							children: "Todos os sistemas operacionais (99,98% uptime)"
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "grid gap-2 sm:grid-cols-2 md:grid-cols-4 text-xs",
						children: [
							"API & Autenticação",
							"Frente de Caixa Web",
							"Banco de Dados & Backup",
							"Emissão Fiscal (NFC-e / NF-e)"
						].map((srv) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "rounded-lg border p-2.5 flex items-center justify-between",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: srv }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-emerald-500 font-semibold",
								children: "Online"
							})]
						}, srv))
					})]
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("footer", {
				className: "border-t mt-12 py-8 text-xs text-muted-foreground",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "max-w-7xl mx-auto px-4 flex flex-wrap items-center justify-between gap-4",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
						"© ",
						(/* @__PURE__ */ new Date()).getFullYear(),
						" NexaPDV Tecnologia. Todos os direitos reservados."
					] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-4",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => setLegalModal("terms"),
								className: "hover:text-foreground underline",
								children: "Termos de Uso"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => setLegalModal("privacy"),
								className: "hover:text-foreground underline",
								children: "Política de Privacidade (LGPD)"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
								to: "/auth",
								className: "hover:text-foreground underline",
								children: "Área do Cliente"
							})
						]
					})]
				})
			}),
			legalModal && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "w-full max-w-2xl rounded-xl border bg-card p-6 space-y-4 max-h-[80vh] overflow-y-auto text-xs",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between border-b pb-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
							className: "text-base font-bold",
							children: legalModal === "terms" ? "Termos de Uso — NexaPDV SaaS" : "Política de Privacidade e Proteção de Dados (LGPD)"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							size: "sm",
							variant: "ghost",
							onClick: () => setLegalModal(null),
							children: "Fechar"
						})]
					}), legalModal === "terms" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "space-y-3 text-muted-foreground leading-relaxed",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", {
								className: "text-foreground",
								children: "1. Objeto:"
							}), " O NexaPDV concede licença de uso não exclusiva e intransferível do software de gestão comercial e frente de caixa conforme o plano contratado (Essencial, Pro, Business ou Enterprise)."] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", {
								className: "text-foreground",
								children: "2. Assinatura e Implantação:"
							}), " A taxa de implantação cobre a liberação do ambiente, configuração inicial e parametrização básica. As mensalidades são pré-pagas e renovadas conforme a periodicidade escolhida."] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", {
								className: "text-foreground",
								children: "3. Responsabilidade Fiscal:"
							}), " O cliente é responsável pela guarda do certificado digital A1, preenchimento correto de NCM/CFOP/CSOSN e conferência das obrigações tributárias junto à sua contabilidade."] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", {
								className: "text-foreground",
								children: "4. Disponibilidade e Suporte:"
							}), " O NexaPDV mantém rotina automatizada de backup diário e canais de atendimento conforme o nível de SLA do plano contratado."] })
						]
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "space-y-3 text-muted-foreground leading-relaxed",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", {
								className: "text-foreground",
								children: "1. Controlador e Operador:"
							}), " Os dados operacionais de vendas, clientes e estoque inseridos no NexaPDV pertencem exclusivamente à empresa contratante, atuando o NexaPDV como operador tecnológico nos termos da Lei nº 13.709/2018 (LGPD)."] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", {
								className: "text-foreground",
								children: "2. Coleta e Finalidade:"
							}), " Coletamos apenas dados necessários para autenticação, faturamento da assinatura, emissão fiscal e suporte técnico."] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", {
								className: "text-foreground",
								children: "3. Segurança e Isolamento:"
							}), " Cada empresa opera em ambiente lógico isolado com controle de permissões por cargo, criptografia em trânsito (HTTPS/TLS) e trilha de auditoria."] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", {
								className: "text-foreground",
								children: "4. Direitos do Titular:"
							}), " O administrador da empresa pode exportar seus dados cadastrais e financeiros a qualquer momento pelo painel do sistema."] })
						]
					})]
				})
			})
		]
	});
}
//#endregion
export { NexaCommercialSitePage as component };
