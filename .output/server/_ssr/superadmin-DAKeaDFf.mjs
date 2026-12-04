import { r as __toESM } from "../_runtime.mjs";
import { r as supabase } from "./client-DFD_BGiH.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { t as Input } from "./input-DUWl3pXP.mjs";
import { n as getSegmentDefinition, t as BUSINESS_SEGMENT_LIST } from "./business-segments-BZthBkrh.mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { Jt as CircleCheck, N as Search, Nt as Eye, O as ShieldCheck, _n as Activity, at as MessageSquare, ct as Megaphone, ln as Building2, mt as Layers, vt as History } from "../_libs/lucide-react.mjs";
import { i as useQueryClient, n as useQuery } from "../_libs/tanstack__react-query.mjs";
import { t as Badge } from "./badge-D38b0D5K.mjs";
import { a as listPendingSaasInvoices, c as toggleAnnouncementActive, i as inspectCompanyWithAudit, l as updateSaasSubscription, n as fetchActiveSaasPlans, o as resolveSystemLog, r as fetchSuperAdminOverview, s as saveSaasPlan, t as createSaasAnnouncement } from "./superadmin.service-Cy2jlD5d.mjs";
import { a as processPaymentWebhookEvent, r as getSaasBillingSettings, s as saveSaasBillingSettings } from "./subscription.service-athk2YYk.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/superadmin-DAKeaDFf.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var STATUS_BADGE = {
	active: {
		label: "Ativo",
		variant: "default"
	},
	pending_activation: {
		label: "Pendente",
		variant: "outline"
	},
	past_due: {
		label: "Inadimplente",
		variant: "destructive"
	},
	suspended: {
		label: "Suspenso",
		variant: "secondary"
	}
};
function SuperAdminPage() {
	const qc = useQueryClient();
	const [tab, setTab] = (0, import_react.useState)("companies");
	const [search, setSearch] = (0, import_react.useState)("");
	const [statusFilter, setStatusFilter] = (0, import_react.useState)("all");
	const { data: overview, isLoading, error } = useQuery({
		queryKey: ["superadmin-overview"],
		queryFn: fetchSuperAdminOverview,
		staleTime: 6e4,
		refetchOnWindowFocus: false
	});
	const { data: livePlans } = useQuery({
		queryKey: ["public-saas-plans"],
		queryFn: fetchActiveSaasPlans,
		staleTime: 3e4
	});
	const { data: billingData } = useQuery({
		queryKey: ["saas-billing-settings"],
		queryFn: getSaasBillingSettings,
		staleTime: Infinity,
		refetchOnWindowFocus: false
	});
	const [billingDraft, setBillingDraft] = (0, import_react.useState)(null);
	const currentBilling = billingDraft ?? billingData;
	async function handleSaveBilling() {
		if (!currentBilling) return;
		setActionBusy(true);
		try {
			await saveSaasBillingSettings(currentBilling);
			qc.setQueryData(["saas-billing-settings"], currentBilling);
			toast.success("Dados bancários e chave PIX do SaaS salvos com sucesso!");
		} catch (e) {
			toast.error(e.message);
		} finally {
			setActionBusy(false);
		}
	}
	const { data: pendingInvoices = [], refetch: refetchPendingInvoices } = useQuery({
		queryKey: ["superadmin-pending-invoices"],
		queryFn: listPendingSaasInvoices,
		staleTime: 3e4
	});
	const { data: allTickets = [], refetch: refetchAllTickets } = useQuery({
		queryKey: ["superadmin-all-tickets"],
		queryFn: async () => {
			const { data, error } = await supabase.from("saas_support_tickets").select("*, companies(name)").order("created_at", { ascending: false });
			if (error) throw new Error(error.message);
			return data || [];
		},
		staleTime: 3e4
	});
	const [replyDrafts, setReplyDrafts] = (0, import_react.useState)({});
	async function handleReplyTicket(ticketId, newStatus) {
		const replyText = (replyDrafts[ticketId] || "").trim();
		if (!replyText && newStatus === "resolvido") return toast.error("Escreva uma resposta para o cliente antes de finalizar o chamado.");
		setActionBusy(true);
		try {
			const { error } = await supabase.from("saas_support_tickets").update({
				admin_reply: replyText || null,
				status: newStatus,
				updated_at: (/* @__PURE__ */ new Date()).toISOString()
			}).eq("id", ticketId);
			if (error) throw new Error(error.message);
			toast.success("Resposta enviada ao cliente com sucesso!");
			refetchAllTickets();
		} catch (e) {
			toast.error(e.message);
		} finally {
			setActionBusy(false);
		}
	}
	async function handleApproveInvoice(invoiceId) {
		setActionBusy(true);
		try {
			await processPaymentWebhookEvent({
				invoiceId,
				eventType: "payment.approved",
				gatewayEventId: `superadmin_pix_${Date.now()}`
			});
			toast.success("Pagamento aprovado e plano liberado com sucesso!");
			refetchPendingInvoices();
			qc.invalidateQueries({ queryKey: ["superadmin-overview"] });
		} catch (e) {
			toast.error(e.message);
		} finally {
			setActionBusy(false);
		}
	}
	const companies = overview?.companies || [];
	const plans = livePlans && livePlans.length > 0 ? livePlans : overview?.plans || [];
	const announcements = overview?.announcements || [];
	const logs = overview?.logs || [];
	const audits = overview?.audits || [];
	const stats = (0, import_react.useMemo)(() => {
		return {
			total: companies.length,
			active: companies.filter((c) => c.status === "active").length,
			pending: companies.filter((c) => c.status === "pending_activation").length,
			suspendedOrPastDue: companies.filter((c) => c.status === "suspended" || c.status === "past_due").length
		};
	}, [companies]);
	const filteredCompanies = (0, import_react.useMemo)(() => {
		const term = search.trim().toLowerCase();
		return companies.filter((c) => {
			if (statusFilter !== "all" && c.status !== statusFilter) return false;
			if (!term) return true;
			return c.name.toLowerCase().includes(term) || c.plan_name.toLowerCase().includes(term) || c.id.toLowerCase().includes(term);
		});
	}, [
		companies,
		search,
		statusFilter
	]);
	const [selectedCompany, setSelectedCompany] = (0, import_react.useState)(null);
	const [editStatus, setEditStatus] = (0, import_react.useState)("active");
	const [editPlan, setEditPlan] = (0, import_react.useState)("essencial");
	const [editSegment, setEditSegment] = (0, import_react.useState)("general_retail");
	const [editExpiresAt, setEditExpiresAt] = (0, import_react.useState)("");
	const [editNotes, setEditNotes] = (0, import_react.useState)("");
	const [editOwnerName, setEditOwnerName] = (0, import_react.useState)("");
	const [editOwnerDocument, setEditOwnerDocument] = (0, import_react.useState)("");
	const [editOwnerPhone, setEditOwnerPhone] = (0, import_react.useState)("");
	const [editOwnerEmail, setEditOwnerEmail] = (0, import_react.useState)("");
	const [editContractAddress, setEditContractAddress] = (0, import_react.useState)("");
	const [justification, setJustification] = (0, import_react.useState)("");
	const [actionBusy, setActionBusy] = (0, import_react.useState)(false);
	const [inspectedData, setInspectedData] = (0, import_react.useState)(null);
	function openManageCompany(c) {
		setSelectedCompany(c);
		setEditStatus(c.status);
		setEditPlan(c.plan_code || "essencial");
		setEditSegment(c.business_segment || "general_retail");
		setEditExpiresAt(c.expires_at ? c.expires_at.slice(0, 10) : "");
		setEditNotes(c.notes || "");
		setEditOwnerName(c.owner_name || "");
		setEditOwnerDocument(c.owner_document || "");
		setEditOwnerPhone(c.owner_phone || "");
		setEditOwnerEmail(c.owner_email || "");
		setEditContractAddress(c.contract_address || "");
		setJustification("");
		setInspectedData(null);
		supabase.from("companies").select("business_segment").eq("id", c.id).single().then(({ data: compRow }) => {
			if (compRow?.business_segment) setEditSegment(compRow.business_segment);
		});
	}
	async function handleSaveCompanyLicense() {
		if (!selectedCompany) return;
		setActionBusy(true);
		try {
			await updateSaasSubscription({
				companyId: selectedCompany.id,
				status: editStatus,
				planCode: editPlan,
				expiresAt: editExpiresAt ? `${editExpiresAt}T23:59:59Z` : null,
				notes: editNotes,
				justification,
				ownerName: editOwnerName,
				ownerDocument: editOwnerDocument,
				ownerPhone: editOwnerPhone,
				ownerEmail: editOwnerEmail,
				contractAddress: editContractAddress
			});
			const segDef = getSegmentDefinition(editSegment);
			const { error: segError } = await supabase.from("companies").update({
				business_segment: segDef.id,
				enabled_modules: segDef.defaultModules
			}).eq("id", selectedCompany.id);
			if (segError) throw new Error(segError.message);
			toast.success(`Licença de ${selectedCompany.name} atualizada e auditada!`);
			qc.invalidateQueries({ queryKey: ["superadmin-overview"] });
			setSelectedCompany(null);
		} catch (e) {
			toast.error(e.message);
		} finally {
			setActionBusy(false);
		}
	}
	async function handleInspectCompany() {
		if (!selectedCompany) return;
		setActionBusy(true);
		try {
			const res = await inspectCompanyWithAudit({
				companyId: selectedCompany.id,
				justification
			});
			setInspectedData(res);
			toast.success("Acesso auditado registrado com sucesso.");
			qc.invalidateQueries({ queryKey: ["superadmin-overview"] });
		} catch (e) {
			toast.error(e.message);
		} finally {
			setActionBusy(false);
		}
	}
	const [planCode, setPlanCode] = (0, import_react.useState)("pro");
	const [planName, setPlanName] = (0, import_react.useState)("Pro");
	const [planPrice, setPlanPrice] = (0, import_react.useState)("149.90");
	const [planRegisters, setPlanRegisters] = (0, import_react.useState)("3");
	const [planUsers, setPlanUsers] = (0, import_react.useState)("10");
	const [planFiscal, setPlanFiscal] = (0, import_react.useState)(true);
	const [planSetupFee, setPlanSetupFee] = (0, import_react.useState)("700.00");
	const [planSetupLabel, setPlanSetupLabel] = (0, import_react.useState)("Implantação: R$ 700,00");
	const [planPriceSuffix, setPlanPriceSuffix] = (0, import_react.useState)("/mês");
	const [planBadge, setPlanBadge] = (0, import_react.useState)("Principal oferta");
	const [planIdealFor, setPlanIdealFor] = (0, import_react.useState)("");
	const [planFeaturesText, setPlanFeaturesText] = (0, import_react.useState)("");
	const [annTitle, setAnnTitle] = (0, import_react.useState)("");
	const [annMessage, setAnnMessage] = (0, import_react.useState)("");
	const [annSeverity, setAnnSeverity] = (0, import_react.useState)("info");
	const [annTargetCompanyId, setAnnTargetCompanyId] = (0, import_react.useState)("");
	async function handleSavePlanForm() {
		if (!planCode.trim() || !planName.trim()) return toast.error("Informe código e nome do plano.");
		setActionBusy(true);
		try {
			const featuresArray = planFeaturesText.split("\n").map((line) => line.trim()).filter(Boolean);
			await saveSaasPlan({
				code: planCode.trim().toLowerCase(),
				name: planName.trim(),
				monthly_price: Number(planPrice) || 0,
				setup_fee: Number(planSetupFee) || 0,
				setup_fee_label: planSetupLabel.trim() || `Implantação: R$ ${Number(planSetupFee || 0).toFixed(2).replace(".", ",")}`,
				price_suffix: planPriceSuffix.trim() || "/mês",
				badge_label: planBadge.trim() || null,
				ideal_for: planIdealFor.trim() || null,
				features: featuresArray,
				max_registers: Number(planRegisters) || 1,
				max_users: Number(planUsers) || 3,
				fiscal_included: planFiscal,
				active: true
			});
			toast.success("Plano comercial atualizado em todo o sistema!");
			qc.invalidateQueries({ queryKey: ["superadmin-overview"] });
			qc.invalidateQueries({ queryKey: ["public-saas-plans"] });
		} catch (e) {
			toast.error(e.message);
		} finally {
			setActionBusy(false);
		}
	}
	async function handlePublishAnnouncement() {
		if (!annTitle.trim() || !annMessage.trim()) return toast.error("Preencha título e mensagem do comunicado.");
		setActionBusy(true);
		try {
			await createSaasAnnouncement({
				title: annTitle.trim(),
				message: annMessage.trim(),
				severity: annSeverity,
				targetCompanyId: annTargetCompanyId || null,
				justification: `Envio de comunicado: ${annTitle.trim()}`
			});
			toast.success("Comunicado publicado!");
			setAnnTitle("");
			setAnnMessage("");
			qc.invalidateQueries({ queryKey: ["superadmin-overview"] });
		} catch (e) {
			toast.error(e.message);
		} finally {
			setActionBusy(false);
		}
	}
	if (isLoading) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "p-6 text-sm text-muted-foreground",
		children: "Carregando Painel Super Admin..."
	});
	if (error) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "p-6 max-w-2xl mx-auto",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
			className: "rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive",
			children: error.message
		})
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-6 p-4 md:p-6 max-w-6xl mx-auto",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center gap-2.5",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { className: "h-6 w-6 text-emerald-500" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "text-2xl font-bold tracking-tight",
					children: "NexaPDV — Super Admin"
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border bg-card p-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-xs text-muted-foreground",
							children: "Empresas cadastradas"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-3xl font-bold mt-1",
							children: stats.total
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border bg-card p-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-xs text-muted-foreground",
							children: "Licenças ativas"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-3xl font-bold mt-1 text-emerald-500",
							children: stats.active
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border bg-card p-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-xs text-muted-foreground",
							children: "Aguardando ativação"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-3xl font-bold mt-1 text-amber-400",
							children: stats.pending
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border bg-card p-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-xs text-muted-foreground",
							children: "Licenças suspensas / inadimplentes"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-3xl font-bold mt-1 text-rose-500",
							children: stats.suspendedOrPastDue
						})]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap gap-2 border-b pb-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						size: "sm",
						variant: tab === "companies" ? "default" : "outline",
						onClick: () => setTab("companies"),
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Building2, { className: "h-4 w-4 mr-1.5" }), "Empresas & Licenças"]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						size: "sm",
						variant: tab === "plans" ? "default" : "outline",
						onClick: () => setTab("plans"),
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Layers, { className: "h-4 w-4 mr-1.5" }),
							"Planos (",
							plans.length,
							")"
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						size: "sm",
						variant: tab === "billing" ? "default" : "outline",
						onClick: () => setTab("billing"),
						children: [
							"Dados Bancários & PIX (",
							pendingInvoices.length,
							")"
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						size: "sm",
						variant: tab === "tickets" ? "default" : "outline",
						onClick: () => setTab("tickets"),
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(MessageSquare, { className: "h-4 w-4 mr-1.5" }),
							"Chamados (",
							allTickets.filter((t) => t.status !== "resolvido").length,
							")"
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						size: "sm",
						variant: tab === "announcements" ? "default" : "outline",
						onClick: () => setTab("announcements"),
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Megaphone, { className: "h-4 w-4 mr-1.5" }),
							"Comunicados (",
							announcements.length,
							")"
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						size: "sm",
						variant: tab === "monitoring" ? "default" : "outline",
						onClick: () => setTab("monitoring"),
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Activity, { className: "h-4 w-4 mr-1.5" }),
							"Versões & Erros (",
							logs.filter((l) => !l.resolved).length,
							")"
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						size: "sm",
						variant: tab === "audit" ? "default" : "outline",
						onClick: () => setTab("audit"),
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(History, { className: "h-4 w-4 mr-1.5" }),
							"Auditoria (",
							audits.length,
							")"
						]
					})
				]
			}),
			tab === "companies" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-xl border bg-card divide-y text-xs",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "p-3 flex flex-wrap gap-2 items-center justify-between",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "relative w-full sm:w-72",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Search, { className: "h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								value: search,
								onChange: (e) => setSearch(e.target.value),
								placeholder: "Buscar estabelecimento ou plano...",
								className: "pl-8 h-8 text-xs"
							})]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
							className: "rounded-md border bg-background px-2.5 py-1.5 text-xs",
							value: statusFilter,
							onChange: (e) => setStatusFilter(e.target.value),
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
									value: "all",
									children: "Todos os status"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
									value: "active",
									children: "Ativo"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
									value: "pending_activation",
									children: "Pendente"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
									value: "past_due",
									children: "Inadimplente"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
									value: "suspended",
									children: "Suspenso"
								})
							]
						})]
					}),
					selectedCompany && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "p-4 bg-muted/40 space-y-3 border-b",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "font-bold text-sm",
									children: ["Administrar Estabelecimento: ", selectedCompany.name]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									size: "sm",
									variant: "ghost",
									onClick: () => setSelectedCompany(null),
									children: "Fechar"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-4",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "block mb-1 font-medium",
										children: "Status da Licença"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
										className: "w-full rounded-md border bg-background px-2.5 py-2 text-xs",
										value: editStatus,
										onChange: (e) => setEditStatus(e.target.value),
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "active",
												children: "Ativo"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "pending_activation",
												children: "Aguardando Ativação"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "past_due",
												children: "Inadimplente"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "suspended",
												children: "Suspenso"
											})
										]
									})] }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "block mb-1 font-medium",
										children: "Plano Comercial"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
										className: "w-full rounded-md border bg-background px-2.5 py-2 text-xs",
										value: editPlan,
										onChange: (e) => setEditPlan(e.target.value),
										children: plans.map((p) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("option", {
											value: p.code,
											children: [
												p.name,
												" — R$ ",
												Number(p.monthly_price).toFixed(2),
												"/mês"
											]
										}, p.code))
									})] }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "block mb-1 font-medium",
										children: "Vencimento da Licença"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										type: "date",
										value: editExpiresAt,
										onChange: (e) => setEditExpiresAt(e.target.value),
										className: "h-9 text-xs"
									})] }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "block mb-1 font-medium",
										children: "Segmento / Ramo"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "block mb-1 font-medium",
										children: "Segmento / Ramo"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
										className: "w-full rounded-md border bg-background px-2.5 py-2 text-xs",
										value: editSegment,
										onChange: (e) => setEditSegment(e.target.value),
										children: BUSINESS_SEGMENT_LIST.map((seg) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: seg.id,
											children: seg.label
										}, seg.id))
									})] })] })
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "rounded-lg border bg-background/60 p-3 space-y-2.5",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "font-semibold text-xs",
											children: "Ficha Contratual do Responsável"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "grid gap-2.5 sm:grid-cols-2",
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
													className: "block mb-1 font-medium",
													children: "Nome Completo do Responsável"
												}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
													value: editOwnerName,
													onChange: (e) => setEditOwnerName(e.target.value),
													placeholder: "Ex: João da Silva",
													className: "h-8 text-xs"
												})] }),
												/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
													className: "block mb-1 font-medium",
													children: "CPF ou CNPJ"
												}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
													value: editOwnerDocument,
													onChange: (e) => setEditOwnerDocument(e.target.value),
													placeholder: "000.000.000-00 ou 00.000.000/0001-00",
													className: "h-8 text-xs"
												})] }),
												/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
													className: "block mb-1 font-medium",
													children: "WhatsApp / Telefone"
												}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
													value: editOwnerPhone,
													onChange: (e) => setEditOwnerPhone(e.target.value),
													placeholder: "(11) 99999-9999",
													className: "h-8 text-xs"
												})] }),
												/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
													className: "block mb-1 font-medium",
													children: "E-mail de Contrato / Cobrança"
												}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
													value: editOwnerEmail,
													onChange: (e) => setEditOwnerEmail(e.target.value),
													placeholder: "cliente@empresa.com.br",
													className: "h-8 text-xs"
												})] })
											]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
											className: "block mb-1 font-medium",
											children: "Endereço Comercial Completo"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											value: editContractAddress,
											onChange: (e) => setEditContractAddress(e.target.value),
											placeholder: "Rua, Número, Bairro, Cidade - UF, CEP",
											className: "h-8 text-xs"
										})] })
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block mb-1 font-medium",
									children: "Observações Internas (Suporte / Cobrança)"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: editNotes,
									onChange: (e) => setEditNotes(e.target.value),
									placeholder: "Ex: Pagamento via PIX confirmado até dia 10...",
									className: "h-9 text-xs"
								})
							] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
								className: "block mb-1 font-bold text-amber-400",
								children: "Justificativa Obrigatória para Auditoria (mín. 10/15 caracteres)"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								value: justification,
								onChange: (e) => setJustification(e.target.value),
								placeholder: "Ex: Ativação de licença após confirmação de pagamento do plano Pro...",
								className: "h-9 text-xs"
							})] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex flex-wrap gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
									size: "sm",
									disabled: actionBusy,
									onClick: handleSaveCompanyLicense,
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "h-3.5 w-3.5 mr-1.5" }), "Salvar Licença & Registrar Auditoria"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
									size: "sm",
									variant: "secondary",
									disabled: actionBusy,
									onClick: handleInspectCompany,
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Eye, { className: "h-3.5 w-3.5 mr-1.5" }), "Inspecionar Dados do Cliente (Auditado)"]
								})]
							}),
							inspectedData && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "rounded-lg border bg-background p-3 space-y-1 font-mono text-[11px]",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
										"ID: ",
										inspectedData.company?.id,
										" • Criada em: ",
										inspectedData.company?.created_at
									] }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: ["Membros vinculados: ", inspectedData.members?.length || 0] }),
									inspectedData.members?.map((m, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-muted-foreground",
										children: [
											"• Usuário ",
											m.user_id,
											" — Cargo: ",
											m.role
										]
									}, i))
								]
							})
						]
					}),
					filteredCompanies.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "p-6 text-center text-muted-foreground",
						children: "Nenhuma empresa encontrada."
					}) : filteredCompanies.map((c) => {
						const badge = STATUS_BADGE[c.status] || STATUS_BADGE.pending_activation;
						return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "p-4 flex flex-wrap items-center justify-between gap-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "font-bold text-sm flex items-center gap-2",
								children: [c.name, /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
									variant: badge.variant,
									children: badge.label
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-muted-foreground mt-0.5",
								children: [
									"Plano: ",
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: c.plan_name }),
									" • Usuários: ",
									c.members_count,
									" • Vendas: ",
									c.sales_count,
									" • Versão: ",
									c.app_version,
									(c.owner_name || c.owner_phone || c.owner_document) && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-muted-foreground mt-0.5",
										children: [
											"Responsável: ",
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: c.owner_name || "Não informado" }),
											c.owner_document ? ` • Doc: ${c.owner_document}` : "",
											c.owner_phone ? ` • Tel: ${c.owner_phone}` : ""
										]
									})
								]
							})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "flex items-center gap-2",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
									size: "sm",
									variant: "outline",
									onClick: () => openManageCompany(c),
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Eye, { className: "h-3.5 w-3.5 mr-1.5" }), "Gerenciar / Auditar"]
								})
							})]
						}, c.id);
					})
				]
			}),
			tab === "plans" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-4 text-xs",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-xl border bg-card p-4 space-y-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "font-bold text-sm",
							children: "Criar / Editar Plano Comercial (Sincronizado com Site e Assinaturas)"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid gap-3 sm:grid-cols-5",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block mb-1 text-muted-foreground",
									children: "Código"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: planCode,
									onChange: (e) => setPlanCode(e.target.value),
									placeholder: "ex: pro",
									className: "h-9 text-xs"
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block mb-1 text-muted-foreground",
									children: "Nome do Plano"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: planName,
									onChange: (e) => setPlanName(e.target.value),
									placeholder: "ex: NexaPDV Pro",
									className: "h-9 text-xs"
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block mb-1 text-muted-foreground",
									children: "Mensalidade (R$)"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									type: "number",
									step: "0.01",
									value: planPrice,
									onChange: (e) => setPlanPrice(e.target.value),
									className: "h-9 text-xs"
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block mb-1 text-muted-foreground",
									children: "Implantação (R$)"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									type: "number",
									step: "0.01",
									value: planSetupFee,
									onChange: (e) => setPlanSetupFee(e.target.value),
									className: "h-9 text-xs"
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block mb-1 text-muted-foreground",
									children: "Selo (ex: Principal oferta)"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: planBadge,
									onChange: (e) => setPlanBadge(e.target.value),
									placeholder: "Opcional",
									className: "h-9 text-xs"
								})] })
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid gap-3 sm:grid-cols-4",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block mb-1 text-muted-foreground",
									children: "Texto Implantação"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: planSetupLabel,
									onChange: (e) => setPlanSetupLabel(e.target.value),
									placeholder: "Implantação: R$ 700,00",
									className: "h-9 text-xs"
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block mb-1 text-muted-foreground",
									children: "Sufixo Preço"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: planPriceSuffix,
									onChange: (e) => setPlanPriceSuffix(e.target.value),
									placeholder: "/mês",
									className: "h-9 text-xs"
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block mb-1 text-muted-foreground",
									children: "Máx. Caixas"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									type: "number",
									value: planRegisters,
									onChange: (e) => setPlanRegisters(e.target.value),
									className: "h-9 text-xs"
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block mb-1 text-muted-foreground",
									children: "Máx. Usuários"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									type: "number",
									value: planUsers,
									onChange: (e) => setPlanUsers(e.target.value),
									className: "h-9 text-xs"
								})] })
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
							className: "block mb-1 text-muted-foreground",
							children: "Frase Ideal Para (rodapé do card)"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							value: planIdealFor,
							onChange: (e) => setPlanIdealFor(e.target.value),
							placeholder: "Ideal para estabelecimentos...",
							className: "h-9 text-xs"
						})] }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
							className: "block mb-1 text-muted-foreground",
							children: "Funcionalidades do Plano (1 item por linha)"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
							rows: 6,
							value: planFeaturesText,
							onChange: (e) => setPlanFeaturesText(e.target.value),
							placeholder: "1 terminal de caixa\nFrente de caixa completa\nCadastro de produtos...",
							className: "w-full rounded-md border bg-background p-2.5 text-xs font-mono"
						})] }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center justify-between pt-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
								className: "flex items-center gap-2 cursor-pointer",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
									type: "checkbox",
									checked: planFiscal,
									onChange: (e) => setPlanFiscal(e.target.checked)
								}), "Inclui Módulo Fiscal (NFC-e / NF-e)"]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								size: "sm",
								disabled: actionBusy,
								onClick: handleSavePlanForm,
								children: "Salvar Plano e Sincronizar"
							})]
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "rounded-xl border bg-card divide-y",
					children: plans.map((p) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "p-4 flex flex-wrap items-center justify-between gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "font-bold text-sm flex items-center gap-2",
							children: [
								p.name,
								" (",
								p.code,
								")",
								p.badge_label && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
									variant: "secondary",
									children: p.badge_label
								})
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "text-muted-foreground",
							children: [
								"R$ ",
								Number(p.monthly_price).toFixed(2).replace(".", ","),
								p.price_suffix || "/mês",
								" •",
								" ",
								p.setup_fee_label || `Implantação: R$ ${Number(p.setup_fee || 0).toFixed(2).replace(".", ",")}`,
								" •",
								" ",
								Array.isArray(p.features) ? `${p.features.length} funções` : "",
								" • Fiscal: ",
								p.fiscal_included ? "Sim" : "Não"
							]
						})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							size: "sm",
							variant: "outline",
							onClick: () => {
								setPlanCode(p.code);
								setPlanName(p.name);
								setPlanPrice(String(p.monthly_price));
								setPlanSetupFee(String(p.setup_fee ?? 0));
								setPlanSetupLabel(p.setup_fee_label || `Implantação: R$ ${Number(p.setup_fee || 0).toFixed(2).replace(".", ",")}`);
								setPlanPriceSuffix(p.price_suffix || "/mês");
								setPlanBadge(p.badge_label || "");
								setPlanIdealFor(p.ideal_for || "");
								setPlanFeaturesText(Array.isArray(p.features) ? p.features.join("\n") : "");
								setPlanRegisters(String(p.max_registers));
								setPlanUsers(String(p.max_users));
								setPlanFiscal(p.fiscal_included);
							},
							children: "Editar"
						})]
					}, p.id))
				})]
			}),
			tab === "billing" && currentBilling && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-4 text-xs",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-xl border bg-card p-5 space-y-4",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "font-bold text-sm",
							children: "Pagamentos PIX Aguardando Aprovação"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-muted-foreground",
							children: "Confira o recebimento no seu banco antes de liberar o plano da empresa."
						})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
							variant: "outline",
							children: [pendingInvoices.length, " pendente(s)"]
						})]
					}), pendingInvoices.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "text-muted-foreground py-2",
						children: "Nenhum pagamento pendente no momento."
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "divide-y rounded-lg border",
						children: pendingInvoices.map((inv) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "p-3.5 flex flex-wrap items-center justify-between gap-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-0.5",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "font-bold text-sm",
									children: [
										inv.companies?.name || inv.company_id,
										" — Plano",
										" ",
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "uppercase",
											children: inv.plan_code
										})
									]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "text-muted-foreground",
									children: [
										"Valor:",
										" ",
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("strong", {
											className: "text-emerald-500",
											children: ["R$ ", Number(inv.final_amount).toFixed(2).replace(".", ",")]
										}),
										" ",
										"• Método: ",
										inv.payment_method.toUpperCase(),
										" • Gerado em:",
										" ",
										new Date(inv.created_at).toLocaleString("pt-BR")
									]
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								size: "sm",
								disabled: actionBusy,
								onClick: () => handleApproveInvoice(inv.id),
								children: actionBusy ? "Liberando..." : "Confirmar Recebimento e Liberar"
							})]
						}, inv.id))
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-xl border bg-card p-5 space-y-4",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "font-bold text-sm",
							children: "Conta de Recebimento do NexaPDV (PIX & Gateway)"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid gap-3 sm:grid-cols-2",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block mb-1 font-medium",
									children: "Nome do Titular / Empresa Recebedora"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: currentBilling.receiver_name,
									onChange: (e) => setBillingDraft({
										...currentBilling,
										receiver_name: e.target.value
									}),
									placeholder: "Ex: NEXAPDV TECNOLOGIA LTDA",
									className: "h-9 text-xs"
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block mb-1 font-medium",
									children: "Cidade do Recebedor (sem acentos)"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: currentBilling.receiver_city,
									onChange: (e) => setBillingDraft({
										...currentBilling,
										receiver_city: e.target.value
									}),
									placeholder: "Ex: SAO PAULO",
									className: "h-9 text-xs"
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block mb-1 font-medium",
									children: "Banco / Instituição"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: currentBilling.bank_name,
									onChange: (e) => setBillingDraft({
										...currentBilling,
										bank_name: e.target.value
									}),
									placeholder: "Ex: Nubank, Inter, Itaú, Mercado Pago...",
									className: "h-9 text-xs"
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block mb-1 font-medium",
									children: "Tipo da Chave PIX"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
									className: "w-full rounded-md border bg-background px-2.5 py-2 text-xs",
									value: currentBilling.pix_key_type,
									onChange: (e) => setBillingDraft({
										...currentBilling,
										pix_key_type: e.target.value
									}),
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "cnpj",
											children: "CNPJ"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "cpf",
											children: "CPF"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "email",
											children: "E-mail"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "phone",
											children: "Celular (+55...)"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "random",
											children: "Chave Aleatória (EVP)"
										})
									]
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block mb-1 font-medium",
									children: "Chave PIX Oficial"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: currentBilling.pix_key,
									onChange: (e) => setBillingDraft({
										...currentBilling,
										pix_key: e.target.value
									}),
									placeholder: "Cole sua chave PIX aqui...",
									className: "h-9 text-xs"
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "block mb-1 font-medium",
									children: "WhatsApp de Suporte / Comprovantes"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: currentBilling.support_whatsapp,
									onChange: (e) => setBillingDraft({
										...currentBilling,
										support_whatsapp: e.target.value
									}),
									placeholder: "Ex: 5511999999999",
									className: "h-9 text-xs"
								})] })
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							size: "sm",
							disabled: actionBusy,
							onClick: handleSaveBilling,
							children: "Salvar Dados Bancários & PIX"
						})
					]
				})]
			}),
			tab === "tickets" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-4 text-xs",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-xl border bg-card p-4 flex items-center justify-between",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "font-bold text-sm",
						children: "Central de Atendimento ao Cliente (SuperAdmin)"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "text-muted-foreground",
						children: "Visualize de qual estabelecimento veio cada chamado e envie sua resposta oficial."
					})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
						variant: "outline",
						children: [allTickets.filter((t) => t.status !== "resolvido").length, " em aberto"]
					})]
				}), allTickets.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "rounded-xl border bg-card p-6 text-center text-muted-foreground",
					children: "Nenhum chamado aberto pelos clientes até o momento."
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "space-y-3",
					children: allTickets.map((t) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border bg-card p-4 space-y-3",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "flex flex-wrap items-start justify-between gap-2",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex flex-wrap items-center gap-2",
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
													variant: "outline",
													className: "border-emerald-500/40 text-emerald-500",
													children: t.companies?.name || `Empresa ${t.company_id?.slice(0, 8)}`
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
													variant: "secondary",
													children: t.category
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
													variant: t.status === "resolvido" ? "default" : "destructive",
													children: t.status
												})
											]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
											className: "font-bold text-sm pt-1",
											children: t.subject
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "text-[11px] text-muted-foreground",
											children: [
												"Enviado por: ",
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: t.user_email }),
												" •",
												" ",
												new Date(t.created_at).toLocaleString("pt-BR")
											]
										})
									]
								})
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "rounded-lg bg-muted/40 border p-3 text-xs leading-relaxed",
								children: t.description
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-2 pt-1",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "block font-medium text-muted-foreground",
										children: "Resposta do Suporte NexaPDV (visível para o cliente)"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("textarea", {
										rows: 2,
										value: replyDrafts[t.id] ?? t.admin_reply ?? "",
										onChange: (e) => setReplyDrafts((prev) => ({
											...prev,
											[t.id]: e.target.value
										})),
										placeholder: "Escreva a solução ou orientação para o estabelecimento...",
										className: "w-full rounded-md border bg-background p-2.5 text-xs"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex flex-wrap gap-2",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
											size: "sm",
											disabled: actionBusy,
											onClick: () => handleReplyTicket(t.id, "resolvido"),
											children: "Enviar Resposta & Marcar Resolvido"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
											size: "sm",
											variant: "outline",
											disabled: actionBusy,
											onClick: () => handleReplyTicket(t.id, "em_andamento"),
											children: "Salvar como Em Andamento"
										})]
									})
								]
							})
						]
					}, t.id))
				})]
			}),
			tab === "announcements" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-4 text-xs",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-xl border bg-card p-4 space-y-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "font-bold text-sm",
							children: "Enviar Comunicado aos Clientes"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid gap-3 sm:grid-cols-3",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: annTitle,
									onChange: (e) => setAnnTitle(e.target.value),
									placeholder: "Título do comunicado...",
									className: "h-9 text-xs"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
									className: "rounded-md border bg-background px-2.5 py-2 text-xs",
									value: annSeverity,
									onChange: (e) => setAnnSeverity(e.target.value),
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "info",
											children: "Informativo (Atualização)"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "warning",
											children: "Aviso Importante"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "critical",
											children: "Urgente / Manutenção"
										})
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
									className: "rounded-md border bg-background px-2.5 py-2 text-xs",
									value: annTargetCompanyId,
									onChange: (e) => setAnnTargetCompanyId(e.target.value),
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "",
										children: "Todas as empresas (Global)"
									}), companies.map((c) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: c.id,
										children: c.name
									}, c.id))]
								})
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							value: annMessage,
							onChange: (e) => setAnnMessage(e.target.value),
							placeholder: "Mensagem detalhada para aparecer no painel do cliente...",
							className: "h-9 text-xs"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							size: "sm",
							disabled: actionBusy,
							onClick: handlePublishAnnouncement,
							children: "Publicar Comunicado"
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "rounded-xl border bg-card divide-y",
					children: announcements.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "p-4 text-muted-foreground",
						children: "Nenhum comunicado publicado."
					}) : announcements.map((a) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "p-4 flex items-center justify-between gap-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "font-bold flex items-center gap-2",
							children: [a.title, /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
								variant: a.active ? "default" : "secondary",
								children: a.active ? "Ativo" : "Encerrado"
							})]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-muted-foreground mt-0.5",
							children: a.message
						})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							size: "sm",
							variant: "outline",
							onClick: async () => {
								await toggleAnnouncementActive(a.id, !a.active);
								qc.invalidateQueries({ queryKey: ["superadmin-overview"] });
							},
							children: a.active ? "Desativar" : "Reativar"
						})]
					}, a.id))
				})]
			}),
			tab === "monitoring" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "rounded-xl border bg-card divide-y text-xs",
				children: logs.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "p-6 text-center text-muted-foreground",
					children: [
						"Nenhum erro registrado pelos terminais até o momento. Versão atual do sistema: ",
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: "v2.3.0" }),
						"."
					]
				}) : logs.map((l) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "p-4 flex flex-wrap items-center justify-between gap-3",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "font-bold flex items-center gap-2",
							children: [
								l.title,
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
									variant: l.resolved ? "secondary" : "destructive",
									children: l.resolved ? "Resolvido" : l.log_type.toUpperCase()
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "font-mono text-muted-foreground",
									children: l.app_version
								})
							]
						}),
						l.details && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-muted-foreground mt-1",
							children: l.details
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-[11px] text-muted-foreground mt-0.5",
							children: new Date(l.created_at).toLocaleString("pt-BR")
						})
					] }), !l.resolved && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						size: "sm",
						variant: "outline",
						onClick: async () => {
							await resolveSystemLog(l.id);
							toast.success("Ocorrência marcada como resolvida.");
							qc.invalidateQueries({ queryKey: ["superadmin-overview"] });
						},
						children: "Marcar Resolvido"
					})]
				}, l.id))
			}),
			tab === "audit" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "rounded-xl border bg-card divide-y text-xs",
				children: audits.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "p-6 text-center text-muted-foreground",
					children: "Nenhuma ação administrativa registrada ainda."
				}) : audits.map((au) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "p-4 space-y-1",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center justify-between gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "font-bold",
							children: [
								au.action,
								" — ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "text-primary",
									children: au.admin_email
								})
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-[11px] text-muted-foreground",
							children: new Date(au.created_at).toLocaleString("pt-BR")
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "text-muted-foreground",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: "Justificativa:" }),
							" ",
							au.justification
						]
					})]
				}, au.id))
			})
		]
	});
}
//#endregion
export { SuperAdminPage as component };
