import { r as __toESM } from "../_runtime.mjs";
import { n as getCurrentCompanyId, r as supabase } from "./client-DFD_BGiH.mjs";
import { i as errMsg, n as brl } from "./format-DnxzoqY8.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { t as Input } from "./input-DUWl3pXP.mjs";
import { t as Label } from "./label-CCzcfsNp.mjs";
import { n as getSegmentDefinition } from "./business-segments-BZthBkrh.mjs";
import { x as useNavigate } from "../_libs/@tanstack/react-router+[...].mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { $ as PackageCheck, Jt as CircleCheck, W as Plus, dn as Bike, rn as ChefHat, z as RefreshCw } from "../_libs/lucide-react.mjs";
import { t as Badge } from "./badge-D38b0D5K.mjs";
import { a as DialogHeader, i as DialogFooter, n as DialogContent, o as DialogTitle, r as DialogDescription, t as Dialog } from "./dialog-BPffzP9G.mjs";
import { a as CardTitle, c as SelectItem, i as CardHeader, l as SelectTrigger, n as CardContent, o as Select, r as CardDescription, s as SelectContent, t as Card, u as SelectValue } from "./select-zet38k2C.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/operacao-q23yT6Ty.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
async function getCompanySegmentConfig() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) {
		const def = getSegmentDefinition("general_retail");
		return {
			business_segment: def.id,
			enabled_modules: def.defaultModules
		};
	}
	const { data } = await supabase.from("companies").select("business_segment, enabled_modules").eq("id", companyId).maybeSingle();
	const def = getSegmentDefinition(data?.business_segment);
	const rawModules = data?.enabled_modules;
	const enabledModules = Array.isArray(rawModules) && rawModules.length > 0 ? rawModules : def.defaultModules;
	return {
		business_segment: def.id,
		enabled_modules: enabledModules
	};
}
async function listSegmentOrders() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { data, error } = await supabase.from("segment_orders").select("*").eq("company_id", companyId).order("created_at", { ascending: false });
	if (error) throw error;
	return (data || []).map((item) => ({
		...item,
		total_amount: Number(item.total_amount || 0)
	}));
}
async function createSegmentOrder(params) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { error } = await supabase.from("segment_orders").insert({
		company_id: companyId,
		segment: params.segment,
		order_type: params.order_type,
		reference_label: params.reference_label.trim(),
		customer_name: params.customer_name?.trim() || null,
		customer_phone: params.customer_phone?.trim() || null,
		delivery_address: params.delivery_address?.trim() || null,
		delivery_mode: params.delivery_mode,
		size_or_variant: params.size_or_variant?.trim() || null,
		items_summary: params.items_summary.trim(),
		total_amount: Number(params.total_amount || 0),
		status: "pending",
		notes: params.notes?.trim() || null
	});
	if (error) throw error;
}
async function updateSegmentOrderStatus(id, status) {
	const { error } = await supabase.from("segment_orders").update({
		status,
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	}).eq("id", id);
	if (error) throw error;
}
var STATUS_LABELS = {
	pending: "Aguardando / Aberto",
	preparing: "Em Preparo / Produção",
	ready: "Pronto",
	out_for_delivery: "Saiu p/ Entrega",
	completed: "Concluído / Entregue",
	cancelled: "Cancelado"
};
function SegmentOperationPage() {
	const navigate = useNavigate();
	const [loading, setLoading] = (0, import_react.useState)(true);
	const [segmentId, setSegmentId] = (0, import_react.useState)("meal_prep");
	const [orders, setOrders] = (0, import_react.useState)([]);
	const [statusFilter, setStatusFilter] = (0, import_react.useState)("active");
	const [modalOpen, setModalOpen] = (0, import_react.useState)(false);
	const [referenceLabel, setReferenceLabel] = (0, import_react.useState)("");
	const [customerName, setCustomerName] = (0, import_react.useState)("");
	const [customerPhone, setCustomerPhone] = (0, import_react.useState)("");
	const [deliveryAddress, setDeliveryAddress] = (0, import_react.useState)("");
	const [deliveryMode, setDeliveryMode] = (0, import_react.useState)("pickup");
	const [sizeOrVariant, setSizeOrVariant] = (0, import_react.useState)("M");
	const [itemsSummary, setItemsSummary] = (0, import_react.useState)("");
	const [totalAmount, setTotalAmount] = (0, import_react.useState)("");
	const [notes, setNotes] = (0, import_react.useState)("");
	const segmentDef = (0, import_react.useMemo)(() => getSegmentDefinition(segmentId), [segmentId]);
	const isMarmita = segmentDef.id === "meal_prep";
	const isBar = segmentDef.id === "bars_cellars";
	const isBakery = segmentDef.id === "bakeries";
	async function loadAll() {
		try {
			setLoading(true);
			const [cfg, list] = await Promise.all([getCompanySegmentConfig(), listSegmentOrders()]);
			if (!cfg.enabled_modules.includes("segment_ops") || !getSegmentDefinition(cfg.business_segment).operationNavTitle) {
				toast.error("Este módulo não faz parte do segmento contratado pela sua empresa.");
				navigate({ to: "/pdv" });
				return;
			}
			setSegmentId(cfg.business_segment);
			setOrders(list);
			if (cfg.business_segment === "bars_cellars") setDeliveryMode("table");
			else if (cfg.business_segment === "meal_prep") setDeliveryMode("delivery");
		} catch (e) {
			toast.error(errMsg(e));
		} finally {
			setLoading(false);
		}
	}
	(0, import_react.useEffect)(() => {
		loadAll();
	}, []);
	const stats = (0, import_react.useMemo)(() => {
		const active = orders.filter((o) => !["completed", "cancelled"].includes(o.status));
		const preparing = orders.filter((o) => o.status === "preparing").length;
		const delivery = active.filter((o) => o.delivery_mode === "delivery").length;
		const activeTotal = active.reduce((acc, o) => acc + o.total_amount, 0);
		return {
			activeCount: active.length,
			preparing,
			delivery,
			activeTotal
		};
	}, [orders]);
	const filteredOrders = (0, import_react.useMemo)(() => {
		return orders.filter((o) => {
			if (statusFilter === "active") return !["completed", "cancelled"].includes(o.status);
			if (statusFilter === "completed") return o.status === "completed";
			return true;
		});
	}, [orders, statusFilter]);
	async function handleCreateOrder(e) {
		e.preventDefault();
		if (!referenceLabel.trim() || !itemsSummary.trim()) {
			toast.error("Informe a identificação e os itens do pedido.");
			return;
		}
		try {
			await createSegmentOrder({
				segment: segmentDef.id,
				order_type: segmentDef.operationOrderType || "marmita",
				reference_label: referenceLabel,
				customer_name: customerName,
				customer_phone: customerPhone,
				delivery_address: deliveryAddress,
				delivery_mode: deliveryMode,
				size_or_variant: isMarmita ? sizeOrVariant : void 0,
				items_summary: itemsSummary,
				total_amount: Number(totalAmount.replace(",", ".")) || 0,
				notes
			});
			toast.success("Registro criado com sucesso!");
			setModalOpen(false);
			setReferenceLabel("");
			setCustomerName("");
			setCustomerPhone("");
			setDeliveryAddress("");
			setItemsSummary("");
			setTotalAmount("");
			setNotes("");
			await loadAll();
		} catch (err) {
			toast.error(errMsg(err));
		}
	}
	async function handleAdvanceStatus(id, nextStatus) {
		try {
			await updateSegmentOrderStatus(id, nextStatus);
			toast.success(`Status atualizado: ${STATUS_LABELS[nextStatus]}`);
			await loadAll();
		} catch (err) {
			toast.error(errMsg(err));
		}
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-6",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "text-3xl font-bold uppercase tracking-tight",
						children: segmentDef.operationNavTitle || "Operação Especializada"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
						variant: "outline",
						children: segmentDef.label
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-sm text-muted-foreground",
					children: segmentDef.description
				})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						variant: "outline",
						size: "sm",
						onClick: loadAll,
						disabled: loading,
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RefreshCw, { className: `mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}` }), "Atualizar"]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						size: "sm",
						onClick: () => setModalOpen(true),
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "mr-2 h-4 w-4" }), isMarmita ? "Novo Pedido de Marmita" : isBar ? "Abrir Mesa / Comanda" : isBakery ? "Nova Ordem de Produção" : "Novo Pedido"]
					})]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Card, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardHeader, {
						className: "pb-2",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardTitle, {
							className: "text-xs uppercase text-muted-foreground",
							children: "Em Andamento"
						})
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardContent, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "text-2xl font-bold",
						children: stats.activeCount
					}) })] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Card, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardHeader, {
						className: "pb-2",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardTitle, {
							className: "text-xs uppercase text-muted-foreground",
							children: "Em Preparo / Produção"
						})
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardContent, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "text-2xl font-bold text-amber-500",
						children: stats.preparing
					}) })] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Card, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardHeader, {
						className: "pb-2",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardTitle, {
							className: "text-xs uppercase text-muted-foreground",
							children: "Para Entrega"
						})
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardContent, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "text-2xl font-bold text-blue-500",
						children: stats.delivery
					}) })] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Card, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardHeader, {
						className: "pb-2",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardTitle, {
							className: "text-xs uppercase text-muted-foreground",
							children: "Valor em Aberto"
						})
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardContent, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "text-2xl font-bold text-emerald-500",
						children: brl(stats.activeTotal)
					}) })] })
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex gap-2",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						size: "sm",
						variant: statusFilter === "active" ? "default" : "outline",
						onClick: () => setStatusFilter("active"),
						children: [
							"Em Andamento (",
							stats.activeCount,
							")"
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						size: "sm",
						variant: statusFilter === "completed" ? "default" : "outline",
						onClick: () => setStatusFilter("completed"),
						children: "Concluídos"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						size: "sm",
						variant: statusFilter === "all" ? "default" : "outline",
						onClick: () => setStatusFilter("all"),
						children: "Todos"
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "grid gap-4 md:grid-cols-2 xl:grid-cols-3",
				children: filteredOrders.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Card, {
					className: "md:col-span-2 xl:col-span-3",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardContent, {
						className: "py-10 text-center text-muted-foreground",
						children: "Nenhum registro encontrado neste filtro."
					})
				}) : filteredOrders.map((order) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Card, {
					className: "flex flex-col justify-between",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardHeader, {
						className: "pb-2",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-start justify-between gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CardTitle, {
								className: "text-base",
								children: order.reference_label
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(CardDescription, { children: [order.customer_name || "Cliente não informado", order.customer_phone ? ` · ${order.customer_phone}` : ""] })] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
								variant: order.status === "completed" ? "secondary" : "default",
								children: STATUS_LABELS[order.status]
							})]
						})
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(CardContent, {
						className: "space-y-3 text-sm",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex flex-wrap gap-1.5",
								children: [order.size_or_variant && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
									variant: "outline",
									children: ["Tamanho: ", order.size_or_variant]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
									variant: "outline",
									children: order.delivery_mode === "delivery" ? "Entrega" : order.delivery_mode === "table" ? "Mesa / Local" : "Retirada"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "rounded-md bg-muted/50 p-2.5 text-xs whitespace-pre-line",
								children: order.items_summary
							}),
							order.delivery_address && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-xs text-muted-foreground",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: "Endereço:" }),
									" ",
									order.delivery_address
								]
							}),
							order.notes && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-xs text-amber-500",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: "Obs:" }),
									" ",
									order.notes
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between pt-2 border-t",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "font-bold text-base text-emerald-500",
									children: brl(order.total_amount)
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex flex-wrap gap-1.5",
									children: [
										order.status === "pending" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
											size: "sm",
											variant: "outline",
											onClick: () => handleAdvanceStatus(order.id, "preparing"),
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ChefHat, { className: "mr-1 h-3.5 w-3.5" }), " Preparar"]
										}),
										order.status === "preparing" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
											size: "sm",
											variant: "outline",
											onClick: () => handleAdvanceStatus(order.id, "ready"),
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PackageCheck, { className: "mr-1 h-3.5 w-3.5" }), " Pronto"]
										}),
										order.status === "ready" && order.delivery_mode === "delivery" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
											size: "sm",
											variant: "outline",
											onClick: () => handleAdvanceStatus(order.id, "out_for_delivery"),
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Bike, { className: "mr-1 h-3.5 w-3.5" }), " Saiu Entrega"]
										}),
										!["completed", "cancelled"].includes(order.status) && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
											size: "sm",
											onClick: () => handleAdvanceStatus(order.id, "completed"),
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "mr-1 h-3.5 w-3.5" }), " Concluir"]
										})
									]
								})]
							})
						]
					})]
				}, order.id))
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
				open: modalOpen,
				onOpenChange: setModalOpen,
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
					className: "max-w-lg",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogHeader, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogTitle, { children: isMarmita ? "Novo Pedido de Marmita" : isBar ? "Nova Comanda / Mesa" : "Novo Lançamento Operacional" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogDescription, { children: "Preencha os dados para acompanhar o preparo e a entrega." })] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
						onSubmit: handleCreateOrder,
						className: "space-y-3",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Identificação *" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								placeholder: segmentDef.operationPlaceholder || "Ex: Pedido #01",
								value: referenceLabel,
								onChange: (e) => setReferenceLabel(e.target.value),
								required: true
							})] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-2 gap-3",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Modalidade" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Select, {
									value: deliveryMode,
									onValueChange: (v) => setDeliveryMode(v),
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectTrigger, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectValue, {}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(SelectContent, { children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
											value: "pickup",
											children: "Retirada no Balcão"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
											value: "delivery",
											children: "Entrega (Delivery)"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
											value: "table",
											children: "Mesa / Consumo Local"
										})
									] })]
								})] }), isMarmita && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Tamanho da Marmita" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Select, {
									value: sizeOrVariant,
									onValueChange: setSizeOrVariant,
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectTrigger, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectValue, {}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(SelectContent, { children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
											value: "P",
											children: "Pequena (P)"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
											value: "M",
											children: "Média (M)"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
											value: "G",
											children: "Grande (G)"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
											value: "Fitness",
											children: "Fitness / Low Carb"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SelectItem, {
											value: "Executiva",
											children: "Executiva"
										})
									] })]
								})] })]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-2 gap-3",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Nome do Cliente" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									placeholder: "Opcional",
									value: customerName,
									onChange: (e) => setCustomerName(e.target.value)
								})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Telefone / WhatsApp" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									placeholder: "(11) 99999-9999",
									value: customerPhone,
									onChange: (e) => setCustomerPhone(e.target.value)
								})] })]
							}),
							deliveryMode === "delivery" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Endereço de Entrega" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								placeholder: "Rua, número, bairro e referência",
								value: deliveryAddress,
								onChange: (e) => setDeliveryAddress(e.target.value)
							})] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Itens / Cardápio / Composição *" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								placeholder: isMarmita ? "Ex: 2x Marmita G (Arroz, feijão, bife acebolado, fritas)" : "Descreva os itens do pedido",
								value: itemsSummary,
								onChange: (e) => setItemsSummary(e.target.value),
								required: true
							})] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-2 gap-3",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Valor Total (R$)" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									inputMode: "decimal",
									placeholder: "0,00",
									value: totalAmount,
									onChange: (e) => setTotalAmount(e.target.value)
								})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Observações" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									placeholder: "Ex: Sem cebola, troco p/ 50",
									value: notes,
									onChange: (e) => setNotes(e.target.value)
								})] })]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								type: "button",
								variant: "outline",
								onClick: () => setModalOpen(false),
								children: "Cancelar"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								type: "submit",
								children: "Salvar Pedido"
							})] })
						]
					})]
				})
			})
		]
	});
}
//#endregion
export { SegmentOperationPage as component };
