import { r as __toESM } from "../_runtime.mjs";
import { n as getCurrentCompanyId, r as supabase } from "./client-DFD_BGiH.mjs";
import { i as errMsg, n as brl, r as dateTime } from "./format-DnxzoqY8.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { t as Input } from "./input-DUWl3pXP.mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { $ as PackageCheck, F as Scale, Jt as CircleCheck, L as RotateCcw, W as Plus, Y as PenLine, _ as Trash2, ln as Building2, o as Wallet, p as Truck, w as Sparkles } from "../_libs/lucide-react.mjs";
import { i as useQueryClient, n as useQuery } from "../_libs/tanstack__react-query.mjs";
import { t as usePermissions } from "./usePermissions-f2j8XPXu.mjs";
import { t as Badge } from "./badge-D38b0D5K.mjs";
import { a as DialogHeader, i as DialogFooter, n as DialogContent, o as DialogTitle, t as Dialog } from "./dialog-BPffzP9G.mjs";
import { n as PageLoadingSkeleton, t as PageErrorState } from "./PageFeedback-CnFJH5BT.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/compras-CEys_6vj.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
async function listSuppliers() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { data, error } = await supabase.from("suppliers").select("*").eq("company_id", companyId).order("name", { ascending: true });
	if (error) throw error;
	return data || [];
}
async function upsertSupplier(payload) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const clean = {
		company_id: companyId,
		name: payload.name.trim(),
		trade_name: payload.trade_name?.trim() || null,
		cnpj: payload.cnpj?.trim() || null,
		phone: payload.phone?.trim() || null,
		email: payload.email?.trim() || null,
		contact_name: payload.contact_name?.trim() || null,
		category: payload.category?.trim() || null,
		payment_terms: payload.payment_terms?.trim() || null,
		notes: payload.notes?.trim() || null,
		active: payload.active ?? true
	};
	if (payload.id) {
		const { error } = await supabase.from("suppliers").update(clean).eq("id", payload.id).eq("company_id", companyId);
		if (error) throw error;
		return;
	}
	const { error } = await supabase.from("suppliers").insert(clean);
	if (error) throw error;
}
async function listPurchaseOrders() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const [ordersRes, itemsRes] = await Promise.all([supabase.from("purchase_orders").select("*").eq("company_id", companyId).order("created_at", { ascending: false }), supabase.from("purchase_order_items").select("*").eq("company_id", companyId)]);
	if (ordersRes.error) throw ordersRes.error;
	const itemsByOrder = /* @__PURE__ */ new Map();
	for (const it of itemsRes.data || []) {
		const arr = itemsByOrder.get(it.purchase_order_id) || [];
		arr.push({
			...it,
			quantity: Number(it.quantity || 0),
			received_quantity: Number(it.received_quantity || 0),
			returned_quantity: Number(it.returned_quantity || 0),
			unit_cost: Number(it.unit_cost || 0)
		});
		itemsByOrder.set(it.purchase_order_id, arr);
	}
	return (ordersRes.data || []).map((o) => ({
		...o,
		total_amount: Number(o.total_amount || 0),
		items: itemsByOrder.get(o.id) || []
	}));
}
async function createPurchaseOrder(params) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	if (!params.items.length) throw new Error("Adicione pelo menos 1 produto ao pedido.");
	const total = params.items.reduce((acc, it) => acc + it.quantity * it.unit_cost, 0);
	const { data: order, error: ordErr } = await supabase.from("purchase_orders").insert({
		company_id: companyId,
		supplier_id: params.supplier_id || null,
		supplier_name: params.supplier_name.trim(),
		status: "ordered",
		invoice_number: params.invoice_number?.trim() || null,
		invoice_key: params.invoice_key?.trim() || null,
		total_amount: total,
		due_date: params.due_date || null,
		notes: params.notes?.trim() || null
	}).select().single();
	if (ordErr) throw ordErr;
	const rows = params.items.map((it) => ({
		company_id: companyId,
		purchase_order_id: order.id,
		product_id: it.product_id,
		product_name: it.product_name,
		quantity: Number(it.quantity),
		unit_cost: Number(it.unit_cost)
	}));
	const { error: itErr } = await supabase.from("purchase_order_items").insert(rows);
	if (itErr) throw itErr;
}
async function receivePurchaseOrder(params) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	if (params.order.status === "received") throw new Error("Este pedido já foi recebido.");
	const items = params.order.items || [];
	for (const item of items) {
		const { data: prod } = await supabase.from("products").select("id, stock, cost").eq("id", item.product_id).eq("company_id", companyId).single();
		if (prod) {
			const oldStock = Math.max(0, Number(prod.stock || 0));
			const oldCost = Math.max(0, Number(prod.cost || 0));
			const inQty = Number(item.quantity || 0);
			const inCost = Number(item.unit_cost || 0);
			const newStock = oldStock + inQty;
			const avgCost = newStock > 0 ? Number(((oldStock * oldCost + inQty * inCost) / newStock).toFixed(2)) : inCost;
			await supabase.from("products").update({
				stock: newStock,
				cost: avgCost
			}).eq("id", prod.id).eq("company_id", companyId);
			await supabase.from("stock_movements").insert({
				company_id: companyId,
				product_id: prod.id,
				kind: "in",
				quantity: inQty,
				reason: `Compra #${params.order.order_number} - ${params.order.supplier_name}${params.invoice_number ? ` (NF ${params.invoice_number})` : ""}`
			});
		}
		await supabase.from("purchase_order_items").update({ received_quantity: item.quantity }).eq("id", item.id).eq("company_id", companyId);
	}
	const finalDueDate = params.due_date || params.order.due_date || null;
	const finalInvoice = params.invoice_number?.trim() || params.order.invoice_number || null;
	const { error: upErr } = await supabase.from("purchase_orders").update({
		status: "received",
		invoice_number: finalInvoice,
		invoice_key: params.invoice_key?.trim() || params.order.invoice_key || null,
		due_date: finalDueDate,
		received_at: (/* @__PURE__ */ new Date()).toISOString()
	}).eq("id", params.order.id).eq("company_id", companyId);
	if (upErr) throw upErr;
	if (params.createPayable && params.order.total_amount > 0) await supabase.from("supplier_payables").insert({
		company_id: companyId,
		purchase_order_id: params.order.id,
		supplier_name: params.order.supplier_name,
		document_number: finalInvoice || `PC-${params.order.order_number}`,
		description: `Pedido de Compra #${params.order.order_number} (${params.order.supplier_name})`,
		amount: params.order.total_amount,
		due_date: finalDueDate,
		paid: false
	});
}
async function registerPurchaseReturn(params) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const qty = Number(params.returnQty || 0);
	const maxReturnable = Number(params.item.received_quantity || params.item.quantity) - Number(params.item.returned_quantity || 0);
	if (qty <= 0 || qty > maxReturnable) throw new Error(`Quantidade inválida para devolução (máximo disponível: ${maxReturnable}).`);
	const { data: prod } = await supabase.from("products").select("id, stock").eq("id", params.item.product_id).eq("company_id", companyId).single();
	if (prod) {
		const nextStock = Math.max(0, Number(prod.stock || 0) - qty);
		await supabase.from("products").update({ stock: nextStock }).eq("id", prod.id).eq("company_id", companyId);
		await supabase.from("stock_movements").insert({
			company_id: companyId,
			product_id: prod.id,
			kind: "out",
			quantity: qty,
			reason: `Devolução Compra #${params.order.order_number} (${params.order.supplier_name}): ${params.reason}`
		});
	}
	await supabase.from("purchase_order_items").update({ returned_quantity: Number(params.item.returned_quantity || 0) + qty }).eq("id", params.item.id).eq("company_id", companyId);
	const returnCredit = qty * Number(params.item.unit_cost || 0);
	if (returnCredit > 0) {
		const { data: openPayables } = await supabase.from("supplier_payables").select("id, amount").eq("company_id", companyId).eq("purchase_order_id", params.order.id).eq("paid", false).limit(1);
		if (openPayables && openPayables.length > 0) {
			const p = openPayables[0];
			const nextAmt = Math.max(0, Number(p.amount || 0) - returnCredit);
			await supabase.from("supplier_payables").update({
				amount: nextAmt,
				paid: nextAmt === 0
			}).eq("id", p.id);
		}
	}
}
async function listSupplierPayables() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { data, error } = await supabase.from("supplier_payables").select("*").eq("company_id", companyId).order("due_date", {
		ascending: true,
		nullsFirst: false
	});
	if (error) throw error;
	return (data || []).map((p) => ({
		...p,
		amount: Number(p.amount || 0)
	}));
}
async function markPayableAsPaid(id) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { error } = await supabase.from("supplier_payables").update({
		paid: true,
		paid_at: (/* @__PURE__ */ new Date()).toISOString()
	}).eq("id", id).eq("company_id", companyId);
	if (error) throw error;
}
async function fetchCostComparisonAndSuggestions() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const thirtyDaysAgo = /* @__PURE__ */ new Date();
	thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
	const [prodsRes, poItemsRes, ordersRes, salesRes] = await Promise.all([
		supabase.from("products").select("id, name, category, stock, min_stock, cost, active").eq("company_id", companyId).eq("active", true),
		supabase.from("purchase_order_items").select("*").eq("company_id", companyId),
		supabase.from("purchase_orders").select("id, supplier_name, created_at").eq("company_id", companyId),
		supabase.from("sales").select("sale_items(product_id, quantity)").eq("company_id", companyId).eq("status", "completed").gte("created_at", thirtyDaysAgo.toISOString())
	]);
	const orderSupplierMap = /* @__PURE__ */ new Map();
	(ordersRes.data || []).forEach((o) => orderSupplierMap.set(o.id, o.supplier_name));
	const prodMap = /* @__PURE__ */ new Map();
	(prodsRes.data || []).forEach((p) => prodMap.set(p.id, {
		name: p.name,
		category: p.category || "Geral",
		stock: Number(p.stock || 0),
		min_stock: Number(p.min_stock || 0),
		cost: Number(p.cost || 0)
	}));
	const costAgg = /* @__PURE__ */ new Map();
	for (const it of poItemsRes.data || []) {
		const cost = Number(it.unit_cost || 0);
		if (cost <= 0) continue;
		const sup = orderSupplierMap.get(it.purchase_order_id) || "Fornecedor";
		const cur = costAgg.get(it.product_id);
		if (!cur) costAgg.set(it.product_id, {
			min: cost,
			max: cost,
			last: cost,
			bestSupplier: sup,
			count: 1
		});
		else {
			if (cost < cur.min) {
				cur.min = cost;
				cur.bestSupplier = sup;
			}
			if (cost > cur.max) cur.max = cost;
			cur.last = cost;
			cur.count += 1;
		}
	}
	const comparisons = [];
	costAgg.forEach((stats, prodId) => {
		const p = prodMap.get(prodId);
		if (!p) return;
		comparisons.push({
			product_id: prodId,
			product_name: p.name,
			current_avg_cost: p.cost,
			min_cost: stats.min,
			max_cost: stats.max,
			last_cost: stats.last,
			best_supplier: stats.bestSupplier,
			purchases_count: stats.count
		});
	});
	const sold30d = /* @__PURE__ */ new Map();
	for (const s of salesRes.data || []) {
		const items = Array.isArray(s.sale_items) ? s.sale_items : [];
		for (const it of items) sold30d.set(it.product_id, (sold30d.get(it.product_id) || 0) + Number(it.quantity || 0));
	}
	const suggestions = [];
	prodMap.forEach((p, prodId) => {
		const sold = sold30d.get(prodId) || 0;
		const targetStock = Math.max(p.min_stock * 2, Math.ceil(sold * .5));
		if (p.stock <= p.min_stock || p.stock < targetStock) {
			const stats = costAgg.get(prodId);
			suggestions.push({
				product_id: prodId,
				name: p.name,
				category: p.category,
				current_stock: p.stock,
				min_stock: p.min_stock,
				sold_last_30d: sold,
				suggested_qty: Math.max(1, targetStock - p.stock),
				last_cost: p.cost,
				best_supplier: stats?.bestSupplier || null,
				best_cost: stats?.min || null
			});
		}
	});
	suggestions.sort((a, b) => a.current_stock - b.current_stock);
	return {
		comparisons,
		suggestions
	};
}
function PurchaseOrderModal({ open, onClose, suppliers, initialItems = [], initialSupplierName = "" }) {
	const qc = useQueryClient();
	const [supplierId, setSupplierId] = (0, import_react.useState)("");
	const [supplierName, setSupplierName] = (0, import_react.useState)("");
	const [invoiceNumber, setInvoiceNumber] = (0, import_react.useState)("");
	const [invoiceKey, setInvoiceKey] = (0, import_react.useState)("");
	const [dueDate, setDueDate] = (0, import_react.useState)("");
	const [notes, setNotes] = (0, import_react.useState)("");
	const [items, setItems] = (0, import_react.useState)([]);
	const [selectedProductId, setSelectedProductId] = (0, import_react.useState)("");
	const [itemQty, setItemQty] = (0, import_react.useState)("1");
	const [itemCost, setItemCost] = (0, import_react.useState)("");
	const [saving, setSaving] = (0, import_react.useState)(false);
	const { data: products = [] } = useQuery({
		queryKey: ["purchasing-products"],
		queryFn: async () => {
			const companyId = await getCurrentCompanyId();
			if (!companyId) return [];
			const { data } = await supabase.from("products").select("id, name, cost").eq("company_id", companyId).eq("active", true).order("name", { ascending: true });
			return data || [];
		},
		enabled: open
	});
	(0, import_react.useEffect)(() => {
		if (open) {
			setItems(initialItems);
			setSupplierName(initialSupplierName);
			setSupplierId("");
			setInvoiceNumber("");
			setInvoiceKey("");
			setDueDate("");
			setNotes("");
		}
	}, [
		open,
		initialItems,
		initialSupplierName
	]);
	function handleSelectSupplier(id) {
		setSupplierId(id);
		const found = suppliers.find((s) => s.id === id);
		if (found) setSupplierName(found.name);
	}
	function handleAddItem() {
		const prod = products.find((p) => p.id === selectedProductId);
		if (!prod) return void toast.error("Selecione um produto.");
		const q = Number(itemQty.replace(",", "."));
		const c = Number((itemCost || String(prod.cost || 0)).replace(",", "."));
		if (!q || q <= 0) return void toast.error("Informe uma quantidade válida.");
		setItems((prev) => {
			const idx = prev.findIndex((i) => i.product_id === prod.id);
			const current = idx >= 0 ? prev[idx] : void 0;
			if (current) {
				const copy = [...prev];
				copy[idx] = {
					...current,
					quantity: current.quantity + q,
					unit_cost: c
				};
				return copy;
			}
			return [...prev, {
				product_id: prod.id,
				product_name: prod.name,
				quantity: q,
				unit_cost: c
			}];
		});
		setSelectedProductId("");
		setItemQty("1");
		setItemCost("");
	}
	const totalOrder = items.reduce((acc, i) => acc + i.quantity * i.unit_cost, 0);
	async function handleSubmit(e) {
		e.preventDefault();
		if (!supplierName.trim()) return void toast.error("Selecione ou digite o nome do fornecedor.");
		if (!items.length) return void toast.error("Adicione pelo menos 1 produto ao pedido.");
		setSaving(true);
		try {
			await createPurchaseOrder({
				supplier_id: supplierId || null,
				supplier_name: supplierName,
				invoice_number: invoiceNumber,
				invoice_key: invoiceKey,
				due_date: dueDate || null,
				notes,
				items
			});
			toast.success("Pedido de compra registrado com sucesso!");
			qc.invalidateQueries({ queryKey: ["purchase-orders"] });
			onClose();
		} catch (err) {
			toast.error(errMsg(err));
		} finally {
			setSaving(false);
		}
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
		open,
		onOpenChange: (o) => !saving && !o && onClose(),
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
			className: "max-w-3xl max-h-[90vh] overflow-y-auto",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogTitle, { children: "Novo Pedido de Compra / Documento de Entrada" }) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
				onSubmit: handleSubmit,
				className: "space-y-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "grid grid-cols-1 gap-3 sm:grid-cols-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
								className: "text-xs font-medium",
								children: "Fornecedor Cadastrado"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
								value: supplierId,
								onChange: (e) => handleSelectSupplier(e.target.value),
								className: "h-9 w-full rounded-md border bg-background px-2.5 text-xs",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
									value: "",
									children: "-- Selecione ou digite ao lado --"
								}), suppliers.filter((s) => s.active).map((s) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("option", {
									value: s.id,
									children: [
										s.name,
										" ",
										s.cnpj ? `(${s.cnpj})` : ""
									]
								}, s.id))]
							})] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
								className: "text-xs font-medium",
								children: "Nome do Fornecedor *"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								value: supplierName,
								onChange: (e) => setSupplierName(e.target.value),
								placeholder: "Ex: Distribuidora Central Ltda",
								required: true,
								className: "h-9 text-xs"
							})] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
								className: "text-xs font-medium",
								children: "Nº Nota Fiscal / Documento"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								value: invoiceNumber,
								onChange: (e) => setInvoiceNumber(e.target.value),
								placeholder: "Ex: NF-e 004512",
								className: "h-9 text-xs"
							})] }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
								className: "text-xs font-medium",
								children: "Vencimento do Boleto / Fatura"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								type: "date",
								value: dueDate,
								onChange: (e) => setDueDate(e.target.value),
								className: "h-9 text-xs"
							})] })
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
						className: "text-xs font-medium",
						children: "Chave de Acesso NF-e / Observações"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
						value: invoiceKey,
						onChange: (e) => setInvoiceKey(e.target.value),
						placeholder: "Chave de 44 dígitos ou observações da compra (opcional)",
						className: "h-9 text-xs"
					})] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border bg-muted/30 p-3 space-y-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-xs font-bold uppercase text-muted-foreground",
							children: "Adicionar Mercadoria"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid grid-cols-1 gap-2 sm:grid-cols-12",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
									value: selectedProductId,
									onChange: (e) => {
										const id = e.target.value;
										setSelectedProductId(id);
										const found = products.find((p) => p.id === id);
										if (found) setItemCost(String(found.cost || ""));
									},
									className: "h-9 rounded-md border bg-background px-2.5 text-xs sm:col-span-6",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "",
										children: "-- Selecione o produto --"
									}), products.map((p) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("option", {
										value: p.id,
										children: [
											p.name,
											" (Custo atual: ",
											brl(p.cost || 0),
											")"
										]
									}, p.id))]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: itemQty,
									onChange: (e) => setItemQty(e.target.value),
									placeholder: "Qtd.",
									className: "h-9 text-xs sm:col-span-2"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: itemCost,
									onChange: (e) => setItemCost(e.target.value),
									placeholder: "Custo Unit. R$",
									className: "h-9 text-xs sm:col-span-2"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
									type: "button",
									size: "sm",
									onClick: handleAddItem,
									className: "h-9 sm:col-span-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "h-4 w-4 mr-1" }), "Incluir"]
								})
							]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "rounded-xl border overflow-hidden",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
							className: "w-full text-xs",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
								className: "border-b bg-muted/40 uppercase text-muted-foreground",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "px-3 py-2 text-left",
										children: "Produto"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "px-3 py-2 text-right",
										children: "Qtd."
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "px-3 py-2 text-right",
										children: "Custo Unit."
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "px-3 py-2 text-right",
										children: "Subtotal"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { className: "px-3 py-2 text-right" })
								] })
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
								className: "divide-y",
								children: items.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									colSpan: 5,
									className: "px-3 py-6 text-center text-muted-foreground",
									children: "Nenhum item adicionado ao pedido."
								}) }) : items.map((it, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-3 py-2 font-medium",
										children: it.product_name
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-3 py-2 text-right",
										children: it.quantity
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-3 py-2 text-right",
										children: brl(it.unit_cost)
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-3 py-2 text-right font-bold",
										children: brl(it.quantity * it.unit_cost)
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-3 py-2 text-right",
										children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											onClick: () => setItems(items.filter((_, i) => i !== idx)),
											className: "text-destructive hover:opacity-80 cursor-pointer",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, { className: "h-4 w-4" })
										})
									})
								] }, it.product_id))
							})]
						})
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between rounded-xl bg-primary/10 px-4 py-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-xs font-bold uppercase",
							children: "Total do Pedido de Compra"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "text-lg font-extrabold text-primary",
							children: brl(totalOrder)
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						type: "button",
						variant: "outline",
						onClick: onClose,
						children: "Cancelar"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						type: "submit",
						disabled: saving,
						children: saving ? "Salvando..." : "Salvar Pedido de Compra"
					})] })
				]
			})]
		})
	});
}
function ReceivePurchaseModal({ order, onClose }) {
	const qc = useQueryClient();
	const [invoiceNumber, setInvoiceNumber] = (0, import_react.useState)(order?.invoice_number || "");
	const [invoiceKey, setInvoiceKey] = (0, import_react.useState)(order?.invoice_key || "");
	const [dueDate, setDueDate] = (0, import_react.useState)(order?.due_date || "");
	const [createPayable, setCreatePayable] = (0, import_react.useState)(true);
	const [processing, setProcessing] = (0, import_react.useState)(false);
	const [returnItem, setReturnItem] = (0, import_react.useState)(null);
	const [returnQty, setReturnQty] = (0, import_react.useState)("1");
	const [returnReason, setReturnReason] = (0, import_react.useState)("Produto avariado / divergência na entrega");
	if (!order) return null;
	async function handleConfirmReceive() {
		setProcessing(true);
		try {
			await receivePurchaseOrder({
				order,
				invoice_number: invoiceNumber || order.invoice_number || "",
				invoice_key: invoiceKey || order.invoice_key || "",
				due_date: dueDate || order.due_date || null,
				createPayable
			});
			toast.success("Mercadorias recebidas! Estoque e Custo Médio atualizados automaticamente.");
			qc.invalidateQueries({ queryKey: ["purchase-orders"] });
			qc.invalidateQueries({ queryKey: ["supplier-payables"] });
			qc.invalidateQueries({ queryKey: ["purchasing-analytics"] });
			qc.invalidateQueries({ queryKey: ["products"] });
			onClose();
		} catch (err) {
			toast.error(errMsg(err));
		} finally {
			setProcessing(false);
		}
	}
	async function handleConfirmReturn(e) {
		e.preventDefault();
		if (!returnItem) return;
		setProcessing(true);
		try {
			await registerPurchaseReturn({
				order,
				item: returnItem,
				returnQty: Number(returnQty.replace(",", ".")),
				reason: returnReason
			});
			toast.success("Devolução registrada! Estoque e Conta a Pagar ajustados.");
			setReturnItem(null);
			qc.invalidateQueries({ queryKey: ["purchase-orders"] });
			qc.invalidateQueries({ queryKey: ["supplier-payables"] });
			qc.invalidateQueries({ queryKey: ["products"] });
			onClose();
		} catch (err) {
			toast.error(errMsg(err));
		} finally {
			setProcessing(false);
		}
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
		open: Boolean(order),
		onOpenChange: (o) => !processing && !o && onClose(),
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
			className: "max-w-3xl max-h-[90vh] overflow-y-auto",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogTitle, {
				className: "flex items-center gap-2",
				children: [
					"Pedido #",
					order.order_number,
					" — ",
					order.supplier_name,
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
						variant: order.status === "received" ? "default" : "secondary",
						children: order.status === "received" ? "Recebido no Estoque" : "Aguardando Recebimento"
					})
				]
			}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "rounded-xl border overflow-hidden",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
							className: "w-full text-xs",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
								className: "border-b bg-muted/40 uppercase text-muted-foreground",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "px-3 py-2 text-left",
										children: "Produto"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "px-3 py-2 text-right",
										children: "Pedido"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "px-3 py-2 text-right",
										children: "Devolvido"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "px-3 py-2 text-right",
										children: "Custo Unit."
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "px-3 py-2 text-right",
										children: "Total"
									}),
									order.status === "received" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "px-3 py-2 text-right",
										children: "Devolução"
									})
								] })
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
								className: "divide-y",
								children: (order.items || []).map((it) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-3 py-2 font-medium",
										children: it.product_name
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-3 py-2 text-right",
										children: it.quantity
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-3 py-2 text-right text-rose-500",
										children: it.returned_quantity || 0
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-3 py-2 text-right",
										children: brl(it.unit_cost)
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-3 py-2 text-right font-bold",
										children: brl(it.quantity * it.unit_cost)
									}),
									order.status === "received" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-3 py-2 text-right",
										children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
											type: "button",
											variant: "outline",
											size: "sm",
											className: "h-7 text-[11px]",
											onClick: () => {
												setReturnItem(it);
												setReturnQty("1");
											},
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RotateCcw, { className: "h-3 w-3 mr-1" }), "Devolver"]
										})
									})
								] }, it.id))
							})]
						})
					}),
					returnItem && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
						onSubmit: handleConfirmReturn,
						className: "rounded-xl border border-rose-500/40 bg-rose-500/5 p-3.5 space-y-2.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "text-xs font-bold text-rose-500",
							children: ["Registrar Devolução ao Fornecedor: ", returnItem.product_name]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid grid-cols-1 gap-2 sm:grid-cols-4",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: returnQty,
									onChange: (e) => setReturnQty(e.target.value),
									placeholder: "Qtd. devolver",
									className: "h-9 text-xs"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: returnReason,
									onChange: (e) => setReturnReason(e.target.value),
									placeholder: "Motivo da devolução",
									className: "h-9 text-xs sm:col-span-2"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									type: "submit",
									variant: "destructive",
									size: "sm",
									disabled: processing,
									className: "h-9",
									children: "Confirmar Devolução"
								})
							]
						})]
					}),
					order.status !== "received" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border bg-muted/30 p-4 space-y-3",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs font-bold uppercase text-primary",
								children: "Conferência de Documento de Entrada & Estoque"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-1 gap-2.5 sm:grid-cols-3",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "text-[11px] text-muted-foreground",
										children: "Nº Nota Fiscal / Recibo"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										value: invoiceNumber,
										onChange: (e) => setInvoiceNumber(e.target.value),
										placeholder: order.invoice_number || "Ex: NF 12345",
										className: "h-9 text-xs"
									})] }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "text-[11px] text-muted-foreground",
										children: "Vencimento Fatura"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										type: "date",
										value: dueDate,
										onChange: (e) => setDueDate(e.target.value),
										className: "h-9 text-xs"
									})] }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "text-[11px] text-muted-foreground",
										children: "Chave NF-e (opcional)"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										value: invoiceKey,
										onChange: (e) => setInvoiceKey(e.target.value),
										placeholder: "44 dígitos",
										className: "h-9 text-xs"
									})] })
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
								className: "flex items-center gap-2 text-xs cursor-pointer",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
										type: "checkbox",
										checked: createPayable,
										onChange: (e) => setCreatePayable(e.target.checked)
									}),
									"Lançar automaticamente ",
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: brl(order.total_amount) }),
									" em ",
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: "Contas a Pagar" }),
									"."
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								type: "button",
								disabled: processing,
								onClick: handleConfirmReceive,
								className: "w-full font-bold",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PackageCheck, { className: "h-4 w-4 mr-1.5" }), processing ? "Processando Entrada..." : "Confirmar Recebimento (Dar Entrada no Estoque & Atualizar Custo Médio)"]
							})
						]
					})
				]
			})]
		})
	});
}
var EMPTY_SUPPLIER = {
	id: "",
	name: "",
	trade_name: "",
	cnpj: "",
	phone: "",
	email: "",
	contact_name: "",
	category: "",
	payment_terms: "",
	notes: "",
	active: true
};
function PurchasingPage() {
	const qc = useQueryClient();
	const { canManageProducts, canMoveStock, canViewCosts, canConfigureCompany, isLoading: loadingPerms } = usePermissions();
	const [tab, setTab] = (0, import_react.useState)("pedidos");
	const [poModalOpen, setPoModalOpen] = (0, import_react.useState)(false);
	const [draftItems, setDraftItems] = (0, import_react.useState)([]);
	const [draftSupplier, setDraftSupplier] = (0, import_react.useState)("");
	const [selectedOrder, setSelectedOrder] = (0, import_react.useState)(null);
	const [supModalOpen, setSupModalOpen] = (0, import_react.useState)(false);
	const [supForm, setSupForm] = (0, import_react.useState)(EMPTY_SUPPLIER);
	const [savingSup, setSavingSup] = (0, import_react.useState)(false);
	const canAccess = canManageProducts || canMoveStock || canViewCosts || canConfigureCompany;
	const { data: suppliers = [], isLoading: l1 } = useQuery({
		queryKey: ["suppliers"],
		queryFn: listSuppliers,
		enabled: canAccess
	});
	const { data: orders = [], isLoading: l2, isError, error, refetch } = useQuery({
		queryKey: ["purchase-orders"],
		queryFn: listPurchaseOrders,
		enabled: canAccess
	});
	const { data: payables = [], isLoading: l3 } = useQuery({
		queryKey: ["supplier-payables"],
		queryFn: listSupplierPayables,
		enabled: canAccess
	});
	const { data: analytics } = useQuery({
		queryKey: ["purchasing-analytics"],
		queryFn: fetchCostComparisonAndSuggestions,
		enabled: canAccess
	});
	const openPayablesTotal = (0, import_react.useMemo)(() => payables.filter((p) => !p.paid).reduce((a, p) => a + Number(p.amount || 0), 0), [payables]);
	const pendingOrdersCount = (0, import_react.useMemo)(() => orders.filter((o) => o.status === "ordered" || o.status === "draft").length, [orders]);
	function openNewOrder(items = [], supName = "") {
		setDraftItems(items);
		setDraftSupplier(supName);
		setPoModalOpen(true);
	}
	function openEditSupplier(s) {
		setSupForm({
			id: s.id,
			name: s.name,
			trade_name: s.trade_name || "",
			cnpj: s.cnpj || "",
			phone: s.phone || "",
			email: s.email || "",
			contact_name: s.contact_name || "",
			category: s.category || "",
			payment_terms: s.payment_terms || "",
			notes: s.notes || "",
			active: s.active
		});
		setSupModalOpen(true);
	}
	async function handleSaveSupplier(e) {
		e.preventDefault();
		if (!supForm.name.trim()) return void toast.error("Informe o nome/razão social do fornecedor.");
		setSavingSup(true);
		try {
			await upsertSupplier({
				id: supForm.id || void 0,
				name: supForm.name,
				trade_name: supForm.trade_name,
				cnpj: supForm.cnpj,
				phone: supForm.phone,
				email: supForm.email,
				contact_name: supForm.contact_name,
				category: supForm.category,
				payment_terms: supForm.payment_terms,
				notes: supForm.notes,
				active: supForm.active
			});
			toast.success(supForm.id ? "Fornecedor atualizado!" : "Fornecedor cadastrado!");
			setSupModalOpen(false);
			qc.invalidateQueries({ queryKey: ["suppliers"] });
		} catch (err) {
			toast.error(errMsg(err));
		} finally {
			setSavingSup(false);
		}
	}
	async function handlePayPayable(id) {
		try {
			await markPayableAsPaid(id);
			toast.success("Conta marcada como paga!");
			qc.invalidateQueries({ queryKey: ["supplier-payables"] });
		} catch (err) {
			toast.error(errMsg(err));
		}
	}
	if (loadingPerms || l1 || l2 || l3) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageLoadingSkeleton, {
		rows: 5,
		cards: 4
	});
	if (isError) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageErrorState, {
		title: "Erro ao carregar Compras",
		message: errMsg(error),
		onRetry: () => refetch()
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "mx-auto max-w-7xl space-y-5 nexa-animate-in",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "text-2xl font-bold tracking-tight sm:text-3xl",
					children: "Fornecedores & Compras"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-xs text-muted-foreground sm:text-sm",
					children: "Pedidos de compra, recebimento com entrada no estoque, custo médio ponderado, contas a pagar e reposição"
				})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						type: "button",
						variant: "outline",
						onClick: () => {
							setSupForm(EMPTY_SUPPLIER);
							setSupModalOpen(true);
						},
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Building2, { className: "h-4 w-4 mr-1.5" }), "Novo Fornecedor"]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						type: "button",
						onClick: () => openNewOrder(),
						className: "font-semibold",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "h-4 w-4 mr-1.5" }), "Novo Pedido de Compra"]
					})]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-xs text-muted-foreground",
							children: "Fornecedores Ativos"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "mt-1 text-2xl font-bold",
							children: suppliers.filter((s) => s.active).length
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center justify-between text-xs text-muted-foreground",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Aguardando Recebimento" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Truck, { className: "h-4 w-4 text-amber-500" })]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "mt-1 text-2xl font-bold text-amber-500",
							children: pendingOrdersCount
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center justify-between text-xs text-muted-foreground",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Contas a Pagar (Aberto)" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Wallet, { className: "h-4 w-4 text-rose-500" })]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "mt-1 text-2xl font-bold text-rose-500",
							children: brl(openPayablesTotal)
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center justify-between text-xs text-muted-foreground",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Itens p/ Reposição" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sparkles, { className: "h-4 w-4 text-primary" })]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "mt-1 text-2xl font-bold text-primary",
							children: analytics?.suggestions.length || 0
						})]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "inline-flex flex-wrap rounded-xl border bg-card p-1 gap-1",
				children: [
					{
						id: "pedidos",
						label: "Pedidos & Recebimentos"
					},
					{
						id: "reposicao",
						label: "Sugestões de Reposição"
					},
					{
						id: "custos",
						label: "Comparação & Custo Médio"
					},
					{
						id: "pagar",
						label: "Contas a Pagar"
					},
					{
						id: "fornecedores",
						label: "Fornecedores"
					}
				].map((t) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					onClick: () => setTab(t.id),
					className: `rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${tab === t.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`,
					children: t.label
				}, t.id))
			}),
			tab === "pedidos" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "rounded-2xl border bg-card overflow-hidden",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "overflow-x-auto",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
						className: "w-full text-sm",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
							className: "border-b bg-muted/40 text-xs uppercase text-muted-foreground",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Pedido"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Fornecedor"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Doc. Entrada / NF"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Data"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Total"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Status"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-right",
									children: "Conferência / Ações"
								})
							] })
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
							className: "divide-y",
							children: orders.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
								colSpan: 7,
								className: "px-4 py-10 text-center text-sm text-muted-foreground",
								children: [
									"Nenhum pedido de compra registrado. Clique em",
									" ",
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: "Novo Pedido de Compra" }),
									"."
								]
							}) }) : orders.map((o) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
								className: "hover:bg-muted/25",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
										className: "px-4 py-3 font-mono font-bold",
										children: ["#", o.order_number]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-4 py-3 font-medium",
										children: o.supplier_name
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-4 py-3 text-xs",
										children: o.invoice_number || "—"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-4 py-3 text-xs",
										children: dateTime(o.created_at)
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-4 py-3 font-bold text-primary",
										children: brl(o.total_amount)
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-4 py-3",
										children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
											variant: o.status === "received" ? "default" : "secondary",
											children: o.status === "received" ? "Recebido" : "Pedido Aberto"
										})
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-4 py-3 text-right",
										children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
											type: "button",
											size: "sm",
											variant: o.status === "received" ? "outline" : "default",
											className: "h-8 text-xs",
											onClick: () => setSelectedOrder(o),
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PackageCheck, { className: "h-3.5 w-3.5 mr-1" }), o.status === "received" ? "Detalhes / Devolução" : "Receber Mercadoria"]
										})
									})
								]
							}, o.id))
						})]
					})
				})
			}),
			tab === "reposicao" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "rounded-2xl border bg-card overflow-hidden",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "overflow-x-auto",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
						className: "w-full text-sm",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
							className: "border-b bg-muted/40 text-xs uppercase text-muted-foreground",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Produto"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-right",
									children: "Estoque Atual"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-right",
									children: "Mínimo"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-right",
									children: "Saída (30d)"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-right",
									children: "Sugestão Compra"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Melhor Fornecedor"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-right",
									children: "Ação"
								})
							] })
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
							className: "divide-y",
							children: !(analytics?.suggestions || []).length ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								colSpan: 7,
								className: "px-4 py-10 text-center text-sm text-muted-foreground",
								children: "Estoque saudável! Nenhum produto abaixo do ponto de reposição."
							}) }) : (analytics?.suggestions || []).map((s) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 font-semibold",
									children: s.name
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 text-right font-bold text-rose-500",
									children: s.current_stock
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 text-right text-xs",
									children: s.min_stock
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 text-right text-xs",
									children: s.sold_last_30d
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
									className: "px-4 py-3 text-right font-bold text-primary",
									children: ["+", s.suggested_qty]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 text-xs",
									children: s.best_supplier ? `${s.best_supplier} (${brl(s.best_cost || s.last_cost)})` : "—"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 text-right",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
										size: "sm",
										className: "h-8 text-xs",
										onClick: () => openNewOrder([{
											product_id: s.product_id,
											product_name: s.name,
											quantity: s.suggested_qty,
											unit_cost: s.best_cost || s.last_cost
										}], s.best_supplier || ""),
										children: "Gerar Pedido"
									})
								})
							] }, s.product_id))
						})]
					})
				})
			}),
			tab === "custos" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border bg-card overflow-hidden",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "p-4 border-b flex items-center gap-2 text-sm font-bold",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Scale, { className: "h-4 w-4 text-primary" }), "Comparativo de Custos por Fornecedor & Custo Médio Ponderado Atual"]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "overflow-x-auto",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
						className: "w-full text-sm",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
							className: "border-b bg-muted/40 text-xs uppercase text-muted-foreground",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Produto"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-right",
									children: "Custo Médio Atual"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-right",
									children: "Menor Custo"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-right",
									children: "Maior Custo"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-right",
									children: "Último Custo"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Fornecedor + Econômico"
								})
							] })
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
							className: "divide-y",
							children: !(analytics?.comparisons || []).length ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								colSpan: 6,
								className: "px-4 py-10 text-center text-sm text-muted-foreground",
								children: "Registre pedidos de compra para comparar custos entre fornecedores."
							}) }) : (analytics?.comparisons || []).map((c) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 font-semibold",
									children: c.product_name
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 text-right font-bold text-primary",
									children: brl(c.current_avg_cost)
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 text-right text-emerald-500 font-semibold",
									children: brl(c.min_cost)
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 text-right text-rose-500",
									children: brl(c.max_cost)
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 text-right",
									children: brl(c.last_cost)
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 text-xs font-medium",
									children: c.best_supplier
								})
							] }, c.product_id))
						})]
					})
				})]
			}),
			tab === "pagar" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "rounded-2xl border bg-card overflow-hidden",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "overflow-x-auto",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
						className: "w-full text-sm",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
							className: "border-b bg-muted/40 text-xs uppercase text-muted-foreground",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Fornecedor"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Documento / Ref."
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Vencimento"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-right",
									children: "Valor"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Situação"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-right",
									children: "Baixa"
								})
							] })
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
							className: "divide-y",
							children: payables.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								colSpan: 6,
								className: "px-4 py-10 text-center text-sm text-muted-foreground",
								children: "Nenhuma conta a pagar lançada."
							}) }) : payables.map((p) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 font-semibold",
									children: p.supplier_name
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 text-xs",
									children: p.document_number || p.description || "—"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 text-xs",
									children: p.due_date ? p.due_date.split("-").reverse().join("/") : "À vista"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 text-right font-bold",
									children: brl(p.amount)
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
										variant: p.paid ? "secondary" : "destructive",
										children: p.paid ? "Pago" : "Em Aberto"
									})
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 text-right",
									children: !p.paid && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
										size: "sm",
										variant: "outline",
										className: "h-8 text-xs",
										onClick: () => handlePayPayable(p.id),
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "h-3.5 w-3.5 mr-1 text-emerald-500" }), "Dar Baixa"]
									})
								})
							] }, p.id))
						})]
					})
				})
			}),
			tab === "fornecedores" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "rounded-2xl border bg-card overflow-hidden",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "overflow-x-auto",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
						className: "w-full text-sm",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
							className: "border-b bg-muted/40 text-xs uppercase text-muted-foreground",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Fornecedor"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "CNPJ"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Contato / Telefone"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Condição Pagto."
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-right",
									children: "Ações"
								})
							] })
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
							className: "divide-y",
							children: suppliers.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
								colSpan: 5,
								className: "px-4 py-10 text-center text-sm text-muted-foreground",
								children: [
									"Nenhum fornecedor cadastrado. Clique em ",
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: "Novo Fornecedor" }),
									"."
								]
							}) }) : suppliers.map((s) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
									className: "px-4 py-3",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "font-semibold",
										children: s.name
									}), s.category && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-xs text-muted-foreground",
										children: s.category
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 text-xs",
									children: s.cnpj || "—"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
									className: "px-4 py-3 text-xs",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { children: s.phone || "—" }), s.contact_name && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-muted-foreground",
										children: ["Vendedor: ", s.contact_name]
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 text-xs",
									children: s.payment_terms || "—"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "px-4 py-3 text-right",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
										variant: "ghost",
										size: "sm",
										onClick: () => openEditSupplier(s),
										children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PenLine, { className: "h-3.5 w-3.5" })
									})
								})
							] }, s.id))
						})]
					})
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
				open: supModalOpen,
				onOpenChange: (o) => !savingSup && setSupModalOpen(o),
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
					className: "max-w-xl",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogTitle, { children: supForm.id ? "Editar Fornecedor" : "Cadastrar Fornecedor" }) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
						onSubmit: handleSaveSupplier,
						className: "space-y-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid grid-cols-1 gap-3 sm:grid-cols-2",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "text-xs font-medium",
									children: "Razão Social / Nome *"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: supForm.name,
									onChange: (e) => setSupForm({
										...supForm,
										name: e.target.value
									}),
									required: true
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "text-xs font-medium",
									children: "Nome Fantasia"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: supForm.trade_name,
									onChange: (e) => setSupForm({
										...supForm,
										trade_name: e.target.value
									})
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "text-xs font-medium",
									children: "CNPJ / CPF"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: supForm.cnpj,
									onChange: (e) => setSupForm({
										...supForm,
										cnpj: e.target.value
									})
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "text-xs font-medium",
									children: "Telefone / WhatsApp"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: supForm.phone,
									onChange: (e) => setSupForm({
										...supForm,
										phone: e.target.value
									})
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "text-xs font-medium",
									children: "Vendedor / Contato"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: supForm.contact_name,
									onChange: (e) => setSupForm({
										...supForm,
										contact_name: e.target.value
									})
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "text-xs font-medium",
									children: "Prazo / Condição de Pagamento"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: supForm.payment_terms,
									onChange: (e) => setSupForm({
										...supForm,
										payment_terms: e.target.value
									}),
									placeholder: "Ex: 28/56 dias, PIX na entrega"
								})] })
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							type: "button",
							variant: "outline",
							onClick: () => setSupModalOpen(false),
							children: "Cancelar"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							type: "submit",
							disabled: savingSup,
							children: savingSup ? "Salvando..." : "Salvar Fornecedor"
						})] })]
					})]
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PurchaseOrderModal, {
				open: poModalOpen,
				onClose: () => setPoModalOpen(false),
				suppliers,
				initialItems: draftItems,
				initialSupplierName: draftSupplier
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ReceivePurchaseModal, {
				order: selectedOrder,
				onClose: () => setSelectedOrder(null)
			})
		]
	});
}
//#endregion
export { PurchasingPage as component };
