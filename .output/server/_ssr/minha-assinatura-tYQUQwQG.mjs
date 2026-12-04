import { r as __toESM } from "../_runtime.mjs";
import { n as getCurrentCompanyId } from "./client-DFD_BGiH.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { t as Input } from "./input-DUWl3pXP.mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { B as Receipt, Rt as CreditCard, Ut as Clock, b as Tag, ct as Megaphone, in as Check, m as TriangleAlert, w as Sparkles, z as RefreshCw } from "../_libs/lucide-react.mjs";
import { i as useQueryClient, n as useQuery } from "../_libs/tanstack__react-query.mjs";
import { t as Badge } from "./badge-D38b0D5K.mjs";
import { n as fetchActiveSaasPlans } from "./superadmin.service-Cy2jlD5d.mjs";
import { c as toggleAutoRenew, i as getSubscriptionDashboard, n as buildPixCopyPastePayload, o as requestPlanChangeAndGenerateInvoice, r as getSaasBillingSettings, t as applyPromoCoupon } from "./subscription.service-athk2YYk.mjs";
import { t as QRCodeSVG } from "../_libs/qrcode.react.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/minha-assinatura-tYQUQwQG.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function MinhaAssinaturaPage() {
	const qc = useQueryClient();
	const [billingCycle, setBillingCycle] = (0, import_react.useState)("monthly");
	const [paymentMethod, setPaymentMethod] = (0, import_react.useState)("pix");
	const [couponInput, setCouponInput] = (0, import_react.useState)("");
	const [busy, setBusy] = (0, import_react.useState)(false);
	const { data, isLoading, error } = useQuery({
		queryKey: ["my-subscription-dashboard"],
		queryFn: async () => {
			const companyId = await getCurrentCompanyId();
			if (!companyId) throw new Error("Empresa não identificada.");
			return {
				companyId,
				...await getSubscriptionDashboard(companyId)
			};
		},
		staleTime: 6e4,
		refetchOnWindowFocus: false
	});
	const sub = data?.subscription;
	data?.plans;
	const invoices = data?.invoices || [];
	const announcements = data?.announcements || [];
	const { data: saasBilling } = useQuery({
		queryKey: ["saas-billing-settings"],
		queryFn: getSaasBillingSettings,
		staleTime: 6e4,
		refetchOnWindowFocus: false
	});
	const { data: dbPlans } = useQuery({
		queryKey: ["public-saas-plans"],
		queryFn: fetchActiveSaasPlans,
		staleTime: 3e4
	});
	const synchronizedPlans = (0, import_react.useMemo)(() => {
		const fallbackPlans = [
			{
				code: "essencial",
				name: "NexaPDV Essencial",
				monthlyPrice: 100,
				priceSuffix: "/mês",
				setupFeeLabel: "Implantação: R$ 400,00",
				idealFor: "Ideal para pequenos bares, adegas e comércios de bairro.",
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
					"Suporte básico"
				]
			},
			{
				code: "pro",
				name: "NexaPDV Pro",
				monthlyPrice: 159.9,
				priceSuffix: "/mês",
				setupFeeLabel: "Implantação: R$ 700,00",
				badge: "Principal oferta",
				idealFor: "Ideal para estabelecimentos que precisam de maior controle operacional.",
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
					"Personalização de comprovantes"
				]
			},
			{
				code: "business",
				name: "NexaPDV Business",
				monthlyPrice: 229.9,
				priceSuffix: "/mês",
				setupFeeLabel: "Implantação: R$ 1.000,00",
				idealFor: "Ideal para empresas que desejam centralizar toda a gestão fiscal e financeira.",
				highlights: [
					"Tudo do plano Pro",
					"Até 5 terminais de caixa",
					"Emissão fiscal NFC-e / NF-e",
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
				monthlyPrice: 349.9,
				priceSuffix: "/mês, a partir de",
				setupFeeLabel: "Implantação: a partir de R$ 1.800,00",
				idealFor: "Ideal para empresas maiores com múltiplas filiais, API e operação fiscal avançada.",
				highlights: [
					"Tudo do plano Business",
					"Múltiplas filiais",
					"Módulo fiscal completo (NFC-e / NF-e e XML)",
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
		if (!dbPlans || dbPlans.length === 0) return fallbackPlans;
		return dbPlans.map((p) => ({
			code: p.code,
			name: p.name,
			monthlyPrice: Number(p.monthly_price),
			priceSuffix: p.price_suffix || "/mês",
			setupFeeLabel: p.setup_fee_label || `Implantação: R$ ${Number(p.setup_fee || 0).toFixed(2).replace(".", ",")}`,
			badge: p.badge_label || void 0,
			idealFor: p.ideal_for || "",
			highlights: p.features && p.features.length > 0 ? p.features : []
		}));
	}, [dbPlans]);
	const pendingInvoice = (0, import_react.useMemo)(() => invoices.find((inv) => inv.status === "pending" || inv.status === "awaiting_approval") || null, [invoices]);
	const hasPendingPayment = sub?.status === "pending_payment" || Boolean(pendingInvoice);
	const daysRemaining = (0, import_react.useMemo)(() => {
		if (!sub?.expires_at) return null;
		const diff = new Date(sub.expires_at).getTime() - Date.now();
		return Math.ceil(diff / 864e5);
	}, [sub?.expires_at]);
	const isTrialActive = (0, import_react.useMemo)(() => {
		if (!sub?.trial_ends_at) return false;
		return new Date(sub.trial_ends_at).getTime() > Date.now();
	}, [sub?.trial_ends_at]);
	async function handleApplyCoupon() {
		if (!data?.companyId) return;
		setBusy(true);
		try {
			const res = await applyPromoCoupon(data.companyId, couponInput);
			toast.success(`Cupom ${res.code} aplicado! ${res.discountPercent}% de desconto.`);
			setCouponInput("");
			qc.invalidateQueries({ queryKey: ["my-subscription-dashboard"] });
		} catch (e) {
			toast.error(e.message);
		} finally {
			setBusy(false);
		}
	}
	async function handleSelectPlan(planCode) {
		if (!data?.companyId) return;
		setBusy(true);
		try {
			await requestPlanChangeAndGenerateInvoice({
				companyId: data.companyId,
				targetPlanCode: planCode,
				billingCycle,
				paymentMethod
			});
			toast.success("Fatura gerada! Confira abaixo na lista de cobranças.");
			qc.invalidateQueries({ queryKey: ["my-subscription-dashboard"] });
		} catch (e) {
			toast.error(e.message);
		} finally {
			setBusy(false);
		}
	}
	if (isLoading) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "p-6 text-sm text-muted-foreground",
		children: "Carregando assinatura..."
	});
	if (error || !sub) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "p-6 max-w-2xl mx-auto",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive",
			children: error?.message || "Erro ao carregar dados da assinatura."
		})
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-6 p-4 md:p-6 max-w-6xl mx-auto",
		children: [
			announcements.map((ann) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3.5 flex items-start gap-3 text-xs",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Megaphone, { className: "h-4 w-4 text-emerald-400 shrink-0 mt-0.5" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "font-bold text-emerald-300",
					children: ann.title
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "text-muted-foreground mt-0.5",
					children: ann.message
				})] })]
			}, ann.id)),
			isTrialActive && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-xl border border-sky-500/40 bg-sky-500/10 p-3.5 flex items-center gap-2.5 text-xs text-sky-300",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sparkles, { className: "h-4 w-4 shrink-0" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: "Período de Avaliação Ativo:" }),
					" você está testando o NexaPDV gratuitamente até",
					" ",
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: new Date(sub.trial_ends_at).toLocaleDateString("pt-BR") }),
					"."
				] })]
			}),
			daysRemaining !== null && daysRemaining <= 5 && daysRemaining >= 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex items-center gap-2.5 text-xs text-amber-300",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Clock, { className: "h-4 w-4 shrink-0" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: "Aviso de Vencimento:" }),
					" sua licença vence em ",
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("strong", { children: [daysRemaining, " dia(s)"] }),
					" (",
					new Date(sub.expires_at).toLocaleDateString("pt-BR"),
					")."
				] })]
			}),
			sub.status === "past_due" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 flex items-center gap-2.5 text-xs text-rose-300",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TriangleAlert, { className: "h-4 w-4 shrink-0" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: "Período de Tolerância Ativo:" }),
					" regularize sua fatura pendente até",
					" ",
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: sub.grace_until ? new Date(sub.grace_until).toLocaleDateString("pt-BR") : "breve" }),
					" para evitar suspensão automática."
				] })]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-5",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-2",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CreditCard, { className: "h-5 w-5 text-emerald-500" }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
							className: "text-xl font-bold tracking-tight",
							children: "Minha Assinatura"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
							variant: sub.status === "active" ? "default" : "destructive",
							children: sub.status === "active" ? "Ativa" : sub.status === "past_due" ? "Em Tolerância" : sub.status === "pending_activation" ? "Aguardando Ativação" : "Suspensa"
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
					className: "text-xs text-muted-foreground mt-1",
					children: [
						"Plano atual: ",
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", {
							className: "uppercase",
							children: sub.plan_code
						}),
						" • Ciclo:",
						" ",
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: sub.billing_cycle === "yearly" ? "Anual" : "Mensal" }),
						sub.expires_at ? ` • Próximo vencimento: ${new Date(sub.expires_at).toLocaleDateString("pt-BR")}` : ""
					]
				})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
					className: "flex items-center gap-2 text-xs cursor-pointer select-none",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							type: "checkbox",
							checked: sub.auto_renew,
							onChange: async (e) => {
								await toggleAutoRenew(data.companyId, e.target.checked);
								toast.success(e.target.checked ? "Renovação automática ativada." : "Renovação automática desativada.");
								qc.invalidateQueries({ queryKey: ["my-subscription-dashboard"] });
							}
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RefreshCw, { className: "h-3.5 w-3.5 text-emerald-400" }),
						"Renovação automática"
					]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid gap-3 md:grid-cols-2 rounded-xl border bg-card p-4 text-xs",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "font-semibold",
						children: "Ciclo e Forma de Pagamento"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap gap-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								size: "sm",
								variant: billingCycle === "monthly" ? "default" : "outline",
								onClick: () => setBillingCycle("monthly"),
								children: "Mensal"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								size: "sm",
								variant: billingCycle === "yearly" ? "default" : "outline",
								onClick: () => setBillingCycle("yearly"),
								children: "Anual (2 meses grátis)"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
								className: "rounded-md border bg-background px-2.5 py-1.5 text-xs",
								value: paymentMethod,
								onChange: (e) => setPaymentMethod(e.target.value),
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "pix",
										children: "PIX (Liberação imediata)"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "credit_card",
										children: "Cartão de Crédito"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "boleto",
										children: "Boleto Bancário"
									})
								]
							})
						]
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "font-semibold flex items-center gap-1.5",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Tag, { className: "h-3.5 w-3.5 text-amber-400" }),
							"Cupom Promocional",
							sub.applied_coupon && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
								variant: "default",
								children: [
									sub.applied_coupon,
									" (-",
									sub.discount_percent,
									"%)"
								]
							})
						]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							value: couponInput,
							onChange: (e) => setCouponInput(e.target.value),
							placeholder: "Ex: BEMVINDO20 ou NEXA10",
							className: "h-8 text-xs uppercase"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							size: "sm",
							variant: "secondary",
							disabled: busy,
							onClick: handleApplyCoupon,
							children: "Aplicar"
						})]
					})]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "grid gap-4 md:grid-cols-2 lg:grid-cols-4",
				children: synchronizedPlans.map((plan) => {
					const isCurrent = sub.plan_code === plan.code;
					const displayPrice = billingCycle === "yearly" ? plan.monthlyPrice * 10 / 12 : plan.monthlyPrice;
					const discountedPrice = sub.discount_percent > 0 ? displayPrice * (1 - sub.discount_percent / 100) : displayPrice;
					return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: `rounded-xl border p-5 flex flex-col justify-between bg-card ${isCurrent ? "border-emerald-500 ring-1 ring-emerald-500/40" : plan.badge ? "border-emerald-500/60" : ""}`,
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-start justify-between gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
									className: "text-base font-bold",
									children: plan.name
								}), isCurrent ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
									variant: "default",
									children: "Plano Atual"
								}) : plan.badge ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
									variant: "secondary",
									children: plan.badge
								}) : null]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "mt-3",
								children: [
									sub.discount_percent > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-xs line-through text-muted-foreground",
										children: ["R$ ", displayPrice.toFixed(2).replace(".", ",")]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex items-baseline gap-1 flex-wrap",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "text-3xl font-bold text-emerald-500",
											children: ["R$ ", discountedPrice.toFixed(2).replace(".", ",")]
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "text-xs text-muted-foreground",
											children: billingCycle === "yearly" ? "/mês (anual)" : plan.priceSuffix
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-xs font-medium text-foreground/90 mt-1",
										children: plan.setupFeeLabel
									})
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "my-4 border-t" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
								className: "space-y-2 text-xs",
								children: plan.highlights.map((item, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", {
									className: "flex items-start gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, { className: "h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: item })]
								}, idx))
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-[11px] text-muted-foreground mt-4",
								children: plan.idealFor
							})
						] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							className: "w-full mt-6",
							size: "sm",
							variant: isCurrent ? "secondary" : "default",
							disabled: busy || hasPendingPayment,
							onClick: () => handleSelectPlan(plan.code),
							children: hasPendingPayment ? "Aguardando Aprovação" : isCurrent ? "Renovar Plano Atual" : "Mudar para este Plano"
						})]
					}, plan.code);
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-xl border bg-card divide-y text-xs",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "p-4 font-bold text-sm flex items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Receipt, { className: "h-4 w-4 text-emerald-500" }), "Histórico de Faturas & Cobranças"]
				}), invoices.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "p-5 text-muted-foreground",
					children: "Nenhuma fatura gerada ainda. Selecione um plano acima para gerar sua primeira cobrança."
				}) : invoices.map((inv) => {
					const isPending = inv.status === "pending" || inv.status === "overdue";
					const invPixPayload = isPending && inv.payment_method === "pix" && saasBilling?.pix_key ? buildPixCopyPastePayload({
						pixKey: saasBilling.pix_key,
						receiverName: saasBilling.receiver_name || "NEXAPDV",
						receiverCity: saasBilling.receiver_city || "SAO PAULO",
						amount: Number(inv.final_amount || 0),
						txId: `NEXA${String(inv.id || "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 16) || "PLAN"}`
					}) : "";
					return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "p-4 space-y-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "flex flex-wrap items-center justify-between gap-3",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "font-bold flex items-center gap-2",
								children: [
									"Plano ",
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "uppercase",
										children: inv.plan_code
									}),
									" — R$",
									" ",
									Number(inv.final_amount).toFixed(2).replace(".", ","),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
										variant: inv.status === "paid" ? "default" : inv.status === "overdue" ? "destructive" : "outline",
										children: inv.status === "paid" ? "Pago" : inv.status === "pending" ? "Aguardando Aprovação" : inv.status === "overdue" ? "Vencido" : "Estornado"
									})
								]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-muted-foreground mt-0.5",
								children: [
									"Forma: ",
									inv.payment_method.toUpperCase(),
									" • Vencimento:",
									" ",
									new Date(inv.due_date).toLocaleDateString("pt-BR"),
									inv.paid_at ? ` • Pago em: ${new Date(inv.paid_at).toLocaleString("pt-BR")}` : ""
								]
							})] })
						}), isPending && inv.payment_method === "pix" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "rounded-xl border bg-muted/30 p-4",
							children: invPixPayload ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex flex-col sm:flex-row items-center gap-4",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "rounded-xl bg-white p-3 shadow-sm shrink-0",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(QRCodeSVG, {
										value: invPixPayload,
										size: 160,
										level: "M"
									})
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex-1 w-full space-y-2.5 text-xs",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "space-y-0.5",
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
													className: "font-semibold text-sm",
													children: "Pague via PIX para liberar seu plano"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
													className: "text-muted-foreground",
													children: [
														"Favorecido: ",
														/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: saasBilling?.receiver_name }),
														" ",
														saasBilling?.bank_name ? `(${saasBilling.bank_name})` : ""
													]
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
													className: "text-muted-foreground",
													children: [
														"Valor exato:",
														" ",
														/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("strong", {
															className: "text-emerald-500",
															children: ["R$ ", Number(inv.final_amount).toFixed(2).replace(".", ",")]
														})
													]
												})
											]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "space-y-1",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
												className: "text-[11px] font-semibold uppercase text-muted-foreground",
												children: "PIX Copia e Cola"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "flex gap-2",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
													readOnly: true,
													value: invPixPayload,
													className: "h-9 text-xs font-mono"
												}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
													type: "button",
													size: "sm",
													onClick: () => {
														navigator.clipboard.writeText(invPixPayload);
														toast.success("Código PIX Copia e Cola copiado!");
													},
													children: "Copiar"
												})]
											})]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-600 dark:text-amber-400",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: "Aguardando aprovação do administrador:" }), " após pagar, envie o comprovante para o suporte para ativação imediata."]
										})
									]
								})]
							}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive",
								children: "Chave PIX do administrador ainda não configurada no SuperAdmin. Entre em contato com o suporte."
							})
						})]
					}, inv.id);
				})]
			})
		]
	});
}
//#endregion
export { MinhaAssinaturaPage as component };
