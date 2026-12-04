import { r as __toESM } from "../_runtime.mjs";
import { n as getCurrentCompanyId, r as supabase } from "./client-DFD_BGiH.mjs";
import { i as errMsg, n as brl, r as dateTime, t as PAYMENT_LABEL } from "./format-DnxzoqY8.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { t as Input } from "./input-DUWl3pXP.mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { Ct as Gift, Dt as FileSpreadsheet, N as Search, O as ShieldCheck, W as Plus, Y as PenLine, cn as Cake, f as Trophy, l as UserX, o as Wallet, u as UserPlus, ut as MapPin, v as Ticket } from "../_libs/lucide-react.mjs";
import { i as useQueryClient, n as useQuery } from "../_libs/tanstack__react-query.mjs";
import { t as usePermissions } from "./usePermissions-f2j8XPXu.mjs";
import { t as Badge } from "./badge-D38b0D5K.mjs";
import { a as DialogHeader, i as DialogFooter, n as DialogContent, o as DialogTitle, t as Dialog } from "./dialog-BPffzP9G.mjs";
import { n as PageLoadingSkeleton, t as PageErrorState } from "./PageFeedback-CnFJH5BT.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/clientes-DvisbhAE.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
async function listCustomersWithStats() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const [custRes, salesRes] = await Promise.all([supabase.from("customers").select("*").eq("company_id", companyId).order("full_name", { ascending: true }), supabase.from("sales").select("customer_name, customer_phone, total, created_at").eq("company_id", companyId).eq("status", "completed")]);
	if (custRes.error) throw custRes.error;
	const salesByName = /* @__PURE__ */ new Map();
	for (const s of salesRes.data || []) {
		const key = (s.customer_name || "").trim().toLowerCase();
		if (!key) continue;
		const cur = salesByName.get(key) || {
			total: 0,
			count: 0,
			last: null
		};
		cur.total += Number(s.total || 0);
		cur.count += 1;
		if (!cur.last || new Date(s.created_at) > new Date(cur.last)) cur.last = s.created_at;
		salesByName.set(key, cur);
	}
	return (custRes.data || []).map((c) => {
		const stats = salesByName.get(c.full_name.trim().toLowerCase());
		return {
			...c,
			points_balance: Number(c.points_balance || 0),
			cashback_balance: Number(c.cashback_balance || 0),
			credit_limit: Number(c.credit_limit || 0),
			fiado_balance: Number(c.fiado_balance || 0),
			total_spent: stats?.total || 0,
			orders_count: stats?.count || 0,
			last_order_at: stats?.last || null
		};
	});
}
async function upsertCustomer(payload) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const clean = {
		company_id: companyId,
		full_name: payload.full_name.trim(),
		phone: payload.phone?.trim() || null,
		email: payload.email?.trim() || null,
		document: payload.document?.trim() || null,
		birth_date: payload.birth_date || null,
		address: payload.address?.trim() || null,
		neighborhood: payload.neighborhood?.trim() || null,
		city: payload.city?.trim() || null,
		delivery_notes: payload.delivery_notes?.trim() || null,
		preferences: payload.preferences?.trim() || null,
		credit_limit: Number(payload.credit_limit || 0),
		consent_marketing: payload.consent_marketing ?? true,
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	};
	if (payload.id) {
		const { data, error } = await supabase.from("customers").update(clean).eq("id", payload.id).eq("company_id", companyId).select().single();
		if (error) throw error;
		return data;
	}
	const { data, error } = await supabase.from("customers").insert(clean).select().single();
	if (error) throw error;
	return data;
}
async function fetchCustomerHistoryAndLedger(customer) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const [ledgerRes, salesRes] = await Promise.all([supabase.from("customer_ledger").select("*").eq("company_id", companyId).eq("customer_id", customer.id).order("created_at", { ascending: false }), supabase.from("sales").select("id, number, created_at, total, payment_method, status").eq("company_id", companyId).ilike("customer_name", customer.full_name.trim()).order("created_at", { ascending: false }).limit(30)]);
	if (ledgerRes.error) throw ledgerRes.error;
	return {
		ledger: ledgerRes.data || [],
		sales: salesRes.data || []
	};
}
async function addCustomerLedgerEntry(params) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const amt = Number(params.amount || 0);
	const pts = Number(params.points || 0);
	let nextFiado = Number(params.customer.fiado_balance || 0);
	let nextPoints = Number(params.customer.points_balance || 0);
	let nextCashback = Number(params.customer.cashback_balance || 0);
	if (params.kind === "fiado_debit") {
		if (params.customer.credit_limit > 0 && nextFiado + amt > params.customer.credit_limit) throw new Error(`Limite de crédito excedido (Limite: R$ ${params.customer.credit_limit.toFixed(2)}).`);
		nextFiado += amt;
	} else if (params.kind === "fiado_payment") nextFiado = Math.max(0, nextFiado - amt);
	else if (params.kind === "points_earn") nextPoints += pts;
	else if (params.kind === "points_redeem") {
		if (pts > nextPoints) throw new Error("Saldo de pontos insuficiente.");
		nextPoints -= pts;
	} else if (params.kind === "cashback_earn") nextCashback += amt;
	else if (params.kind === "cashback_redeem") {
		if (amt > nextCashback) throw new Error("Saldo de cashback insuficiente.");
		nextCashback -= amt;
	}
	const { error: ledErr } = await supabase.from("customer_ledger").insert({
		company_id: companyId,
		customer_id: params.customer.id,
		kind: params.kind,
		amount: amt,
		points: pts,
		description: params.description.trim() || null,
		due_date: params.due_date || null,
		settled: params.kind === "fiado_payment"
	});
	if (ledErr) throw ledErr;
	const { error: upErr } = await supabase.from("customers").update({
		fiado_balance: nextFiado,
		points_balance: nextPoints,
		cashback_balance: nextCashback,
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	}).eq("id", params.customer.id).eq("company_id", companyId);
	if (upErr) throw upErr;
}
async function listDiscountCoupons() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { data, error } = await supabase.from("discount_coupons").select("*").eq("company_id", companyId).order("created_at", { ascending: false });
	if (error) throw error;
	return data || [];
}
async function createDiscountCoupon(payload) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const codeClean = payload.code.trim().toUpperCase().replace(/\s+/g, "");
	if (!codeClean) throw new Error("Informe o código do cupom.");
	const { error } = await supabase.from("discount_coupons").insert({
		company_id: companyId,
		code: codeClean,
		description: payload.description?.trim() || null,
		discount_type: payload.discount_type,
		discount_value: Number(payload.discount_value || 0),
		min_order_value: Number(payload.min_order_value || 0),
		max_uses: payload.max_uses ? Number(payload.max_uses) : null,
		expires_at: payload.expires_at || null,
		active: true
	});
	if (error) throw error;
}
async function toggleCouponStatus(id, active) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { error } = await supabase.from("discount_coupons").update({ active }).eq("id", id).eq("company_id", companyId);
	if (error) throw error;
}
async function anonymizeCustomerData(customerId) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { error } = await supabase.from("customers").update({
		full_name: `Cliente Anonimizado #${customerId.slice(0, 6)}`,
		phone: null,
		email: null,
		document: null,
		birth_date: null,
		address: null,
		neighborhood: null,
		city: null,
		delivery_notes: null,
		preferences: null,
		consent_marketing: false,
		anonymized_at: (/* @__PURE__ */ new Date()).toISOString(),
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	}).eq("id", customerId).eq("company_id", companyId);
	if (error) throw error;
}
var KIND_LABELS = {
	fiado_debit: {
		label: "Venda Fiado (+ Dívida)",
		color: "text-rose-500"
	},
	fiado_payment: {
		label: "Recebimento Fiado (- Dívida)",
		color: "text-emerald-500"
	},
	points_earn: {
		label: "Crédito de Pontos",
		color: "text-blue-500"
	},
	points_redeem: {
		label: "Resgate de Pontos",
		color: "text-amber-500"
	},
	cashback_earn: {
		label: "Crédito Cashback",
		color: "text-emerald-500"
	},
	cashback_redeem: {
		label: "Uso de Cashback",
		color: "text-amber-500"
	}
};
function CustomerLedgerModal({ customer, onClose }) {
	const qc = useQueryClient();
	const [kind, setKind] = (0, import_react.useState)("fiado_payment");
	const [valueInput, setValueInput] = (0, import_react.useState)("");
	const [dueDate, setDueDate] = (0, import_react.useState)("");
	const [description, setDescription] = (0, import_react.useState)("");
	const [saving, setSaving] = (0, import_react.useState)(false);
	const { data, isLoading, refetch } = useQuery({
		queryKey: ["customer-ledger", customer?.id],
		queryFn: () => fetchCustomerHistoryAndLedger(customer),
		enabled: Boolean(customer)
	});
	if (!customer) return null;
	const isPointsKind = kind === "points_earn" || kind === "points_redeem";
	async function handleAddEntry(e) {
		e.preventDefault();
		const numeric = Number(valueInput.replace(",", "."));
		if (!numeric || numeric <= 0) {
			toast.error("Informe um valor ou quantidade maior que zero.");
			return;
		}
		setSaving(true);
		try {
			await addCustomerLedgerEntry({
				customer,
				kind,
				amount: isPointsKind ? 0 : numeric,
				points: isPointsKind ? Math.round(numeric) : 0,
				description: description || KIND_LABELS[kind].label,
				due_date: kind === "fiado_debit" && dueDate ? dueDate : null
			});
			toast.success("Lançamento registrado no extrato do cliente!");
			setValueInput("");
			setDescription("");
			setDueDate("");
			await refetch();
			qc.invalidateQueries({ queryKey: ["crm-customers"] });
		} catch (err) {
			toast.error(errMsg(err));
		} finally {
			setSaving(false);
		}
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
		open: Boolean(customer),
		onOpenChange: (open) => !open && onClose(),
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
			className: "max-w-3xl max-h-[90vh] overflow-y-auto",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogTitle, {
					className: "text-xl font-bold",
					children: ["Extrato & Histórico — ", customer.full_name]
				}) }),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "grid grid-cols-2 gap-2.5 sm:grid-cols-4",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "rounded-xl border bg-muted/30 p-3",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-[11px] text-muted-foreground",
									children: "Saldo Fiado (A Receber)"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-base font-bold text-rose-500",
									children: brl(customer.fiado_balance)
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "text-[10px] text-muted-foreground",
									children: ["Limite: ", customer.credit_limit > 0 ? brl(customer.credit_limit) : "Sem limite"]
								})
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "rounded-xl border bg-muted/30 p-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-[11px] text-muted-foreground",
								children: "Cashback Disponível"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-base font-bold text-emerald-500",
								children: brl(customer.cashback_balance)
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "rounded-xl border bg-muted/30 p-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-[11px] text-muted-foreground",
								children: "Pontos Fidelidade"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-base font-bold text-blue-500",
								children: [customer.points_balance, " pts"]
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "rounded-xl border bg-muted/30 p-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-[11px] text-muted-foreground",
								children: "Total Comprado"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-base font-bold text-primary",
								children: brl(customer.total_spent || 0)
							})]
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
					onSubmit: handleAddEntry,
					className: "rounded-xl border bg-card p-3.5 space-y-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-xs font-bold uppercase tracking-wider text-muted-foreground",
							children: "Registrar Movimentação (Fiado / Pontos / Cashback)"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid grid-cols-1 gap-2 sm:grid-cols-4",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
									value: kind,
									onChange: (e) => setKind(e.target.value),
									className: "h-9 rounded-md border bg-background px-2.5 text-xs",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "fiado_payment",
											children: "Recebimento Fiado (Baixa)"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "fiado_debit",
											children: "Lançar Fiado (Débito)"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "cashback_earn",
											children: "Creditar Cashback (R$)"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "cashback_redeem",
											children: "Resgatar Cashback (R$)"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "points_earn",
											children: "Creditar Pontos"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "points_redeem",
											children: "Resgatar Pontos"
										})
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: valueInput,
									onChange: (e) => setValueInput(e.target.value),
									placeholder: isPointsKind ? "Qtd. pontos (ex: 50)" : "Valor R$ (ex: 45,00)",
									className: "h-9 text-xs"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: description,
									onChange: (e) => setDescription(e.target.value),
									placeholder: "Observação / Referência...",
									className: "h-9 text-xs"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									type: "submit",
									size: "sm",
									disabled: saving,
									className: "h-9 font-semibold",
									children: saving ? "Salvando..." : "Lançar"
								})
							]
						}),
						kind === "fiado_debit" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-xs text-muted-foreground",
								children: "Vencimento previsto:"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								type: "date",
								value: dueDate,
								onChange: (e) => setDueDate(e.target.value),
								className: "h-8 w-40 text-xs"
							})]
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "grid grid-cols-1 gap-4 md:grid-cols-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border p-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h4", {
							className: "text-xs font-bold uppercase text-muted-foreground mb-2",
							children: "Extrato de Conta & Fidelidade"
						}), isLoading ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-muted-foreground py-4",
							children: "Carregando extrato..."
						}) : !data?.ledger.length ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-muted-foreground py-4",
							children: "Nenhuma movimentação registrada."
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "space-y-2 max-h-60 overflow-y-auto pr-1",
							children: data.ledger.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between border-b pb-2 text-xs",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: `font-semibold ${KIND_LABELS[item.kind]?.color || ""}`,
										children: KIND_LABELS[item.kind]?.label || item.kind
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-muted-foreground",
										children: item.description || "—"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-[10px] text-muted-foreground",
										children: [dateTime(item.created_at), item.due_date ? ` · Venc: ${item.due_date.split("-").reverse().join("/")}` : ""]
									})
								] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "font-bold",
									children: item.points > 0 ? `${item.points} pts` : brl(item.amount)
								})]
							}, item.id))
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border p-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h4", {
							className: "text-xs font-bold uppercase text-muted-foreground mb-2",
							children: "Histórico de Compras no PDV"
						}), isLoading ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-muted-foreground py-4",
							children: "Carregando compras..."
						}) : !data?.sales.length ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-muted-foreground py-4",
							children: "Nenhuma compra vinculada a este nome."
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "space-y-2 max-h-60 overflow-y-auto pr-1",
							children: data.sales.map((s) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between border-b pb-2 text-xs",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "font-semibold",
									children: ["Cupom #", s.number ?? "-"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "text-muted-foreground",
									children: [
										dateTime(s.created_at),
										" ·",
										" ",
										PAYMENT_LABEL[s.payment_method] || s.payment_method
									]
								})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "text-right",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "font-bold text-primary",
										children: brl(s.total)
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
										variant: s.status === "completed" ? "secondary" : "destructive",
										className: "text-[10px]",
										children: s.status === "completed" ? "Concluída" : "Cancelada"
									})]
								})]
							}, s.id))
						})]
					})]
				})
			]
		})
	});
}
function CouponsSection() {
	const qc = useQueryClient();
	const [code, setCode] = (0, import_react.useState)("");
	const [description, setDescription] = (0, import_react.useState)("");
	const [discountType, setDiscountType] = (0, import_react.useState)("percent");
	const [discountValue, setDiscountValue] = (0, import_react.useState)("");
	const [minOrder, setMinOrder] = (0, import_react.useState)("");
	const [expiresAt, setExpiresAt] = (0, import_react.useState)("");
	const [saving, setSaving] = (0, import_react.useState)(false);
	const { data: coupons = [], isLoading } = useQuery({
		queryKey: ["crm-coupons"],
		queryFn: listDiscountCoupons
	});
	async function handleCreate(e) {
		e.preventDefault();
		const val = Number(discountValue.replace(",", "."));
		if (!code.trim() || !val || val <= 0) {
			toast.error("Informe o código e o valor do desconto.");
			return;
		}
		setSaving(true);
		try {
			await createDiscountCoupon({
				code,
				description,
				discount_type: discountType,
				discount_value: val,
				min_order_value: Number(minOrder.replace(",", ".") || 0),
				expires_at: expiresAt || null
			});
			toast.success("Cupom promocional criado!");
			setCode("");
			setDescription("");
			setDiscountValue("");
			setMinOrder("");
			setExpiresAt("");
			qc.invalidateQueries({ queryKey: ["crm-coupons"] });
		} catch (err) {
			toast.error(errMsg(err));
		} finally {
			setSaving(false);
		}
	}
	async function handleToggle(id, currentActive) {
		try {
			await toggleCouponStatus(id, !currentActive);
			toast.success(!currentActive ? "Cupom ativado." : "Cupom pausado.");
			qc.invalidateQueries({ queryKey: ["crm-coupons"] });
		} catch (err) {
			toast.error(errMsg(err));
		}
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-4",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
			onSubmit: handleCreate,
			className: "rounded-2xl border bg-card p-4 space-y-3",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "text-sm font-bold flex items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Ticket, { className: "h-4 w-4 text-primary" }), "Criar Novo Cupom de Desconto"]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "grid grid-cols-1 gap-2.5 sm:grid-cols-6",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							value: code,
							onChange: (e) => setCode(e.target.value.toUpperCase()),
							placeholder: "Código (ex: VIP10)",
							className: "h-9 text-xs font-mono uppercase"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
							value: discountType,
							onChange: (e) => setDiscountType(e.target.value),
							className: "h-9 rounded-md border bg-background px-2.5 text-xs",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
								value: "percent",
								children: "Percentual (%)"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
								value: "fixed",
								children: "Valor Fixo (R$)"
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							value: discountValue,
							onChange: (e) => setDiscountValue(e.target.value),
							placeholder: discountType === "percent" ? "Ex: 10 (%)" : "Ex: 15,00",
							className: "h-9 text-xs"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							value: minOrder,
							onChange: (e) => setMinOrder(e.target.value),
							placeholder: "Pedido mín. R$ (opc.)",
							className: "h-9 text-xs"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							type: "date",
							value: expiresAt,
							onChange: (e) => setExpiresAt(e.target.value),
							title: "Validade (opcional)",
							className: "h-9 text-xs"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "submit",
							size: "sm",
							disabled: saving,
							className: "h-9 font-semibold",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "h-4 w-4 mr-1" }), "Criar Cupom"]
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
					value: description,
					onChange: (e) => setDescription(e.target.value),
					placeholder: "Descrição da campanha (ex: Desconto de aniversário ou primeira compra)",
					className: "h-9 text-xs"
				})
			]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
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
								children: "Código"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "px-4 py-3 text-left",
								children: "Desconto"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "px-4 py-3 text-left",
								children: "Mínimo"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "px-4 py-3 text-left",
								children: "Validade"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "px-4 py-3 text-left",
								children: "Usos"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "px-4 py-3 text-left",
								children: "Status"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "px-4 py-3 text-right",
								children: "Ação"
							})
						] })
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
						className: "divide-y",
						children: isLoading ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
							colSpan: 7,
							className: "px-4 py-8 text-center text-xs text-muted-foreground",
							children: "Carregando cupons..."
						}) }) : coupons.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
							colSpan: 7,
							className: "px-4 py-8 text-center text-xs text-muted-foreground",
							children: "Nenhum cupom cadastrado ainda."
						}) }) : coupons.map((c) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								className: "px-4 py-3 font-mono font-bold text-primary",
								children: c.code
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								className: "px-4 py-3 font-semibold",
								children: c.discount_type === "percent" ? `${c.discount_value}%` : brl(c.discount_value)
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								className: "px-4 py-3 text-xs",
								children: brl(c.min_order_value)
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								className: "px-4 py-3 text-xs",
								children: c.expires_at ? c.expires_at.split("-").reverse().join("/") : "Sem validade"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
								className: "px-4 py-3 text-xs",
								children: [c.used_count, "x"]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								className: "px-4 py-3",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
									variant: c.active ? "default" : "secondary",
									children: c.active ? "Ativo" : "Pausado"
								})
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								className: "px-4 py-3 text-right",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									type: "button",
									variant: "outline",
									size: "sm",
									className: "h-8 text-xs",
									onClick: () => handleToggle(c.id, c.active),
									children: c.active ? "Pausar" : "Ativar"
								})
							})
						] }, c.id))
					})]
				})
			})
		})]
	});
}
var EMPTY_FORM = {
	id: "",
	full_name: "",
	phone: "",
	email: "",
	document: "",
	birth_date: "",
	address: "",
	neighborhood: "",
	city: "",
	delivery_notes: "",
	preferences: "",
	credit_limit: "0",
	consent_marketing: true
};
function CustomersCrmPage() {
	const qc = useQueryClient();
	const { canSell, canViewCosts, canConfigureCompany, closeCashMode, isLoading: loadingPerms } = usePermissions();
	const [tab, setTab] = (0, import_react.useState)("clientes");
	const [search, setSearch] = (0, import_react.useState)("");
	const [formOpen, setFormOpen] = (0, import_react.useState)(false);
	const [form, setForm] = (0, import_react.useState)(EMPTY_FORM);
	const [saving, setSaving] = (0, import_react.useState)(false);
	const [ledgerCustomerId, setLedgerCustomerId] = (0, import_react.useState)(null);
	const { data: customers = [], isLoading, isError, error, refetch } = useQuery({
		queryKey: ["crm-customers"],
		queryFn: listCustomersWithStats,
		enabled: canSell || canViewCosts || canConfigureCompany || closeCashMode !== "none"
	});
	const currentMonth = (/* @__PURE__ */ new Date()).getMonth() + 1;
	const filteredCustomers = (0, import_react.useMemo)(() => {
		const q = search.trim().toLowerCase();
		if (!q) return customers;
		return customers.filter((c) => c.full_name.toLowerCase().includes(q) || (c.phone || "").toLowerCase().includes(q) || (c.address || "").toLowerCase().includes(q) || (c.preferences || "").toLowerCase().includes(q));
	}, [customers, search]);
	const rankedCustomers = (0, import_react.useMemo)(() => [...customers].filter((c) => !c.anonymized_at).sort((a, b) => (b.total_spent || 0) - (a.total_spent || 0)), [customers]);
	const fiadoCustomers = (0, import_react.useMemo)(() => customers.filter((c) => c.fiado_balance > 0 || c.credit_limit > 0).sort((a, b) => b.fiado_balance - a.fiado_balance), [customers]);
	const totalReceivable = (0, import_react.useMemo)(() => customers.reduce((acc, c) => acc + Number(c.fiado_balance || 0), 0), [customers]);
	const totalCashbackLiability = (0, import_react.useMemo)(() => customers.reduce((acc, c) => acc + Number(c.cashback_balance || 0), 0), [customers]);
	const birthdayCount = (0, import_react.useMemo)(() => customers.filter((c) => {
		if (!c.birth_date) return false;
		return Number(c.birth_date.split("-")[1]) === currentMonth;
	}).length, [customers, currentMonth]);
	const activeLedgerCustomer = (0, import_react.useMemo)(() => customers.find((c) => c.id === ledgerCustomerId) || null, [customers, ledgerCustomerId]);
	function openNewCustomer() {
		setForm(EMPTY_FORM);
		setFormOpen(true);
	}
	function openEditCustomer(c) {
		setForm({
			id: c.id,
			full_name: c.full_name,
			phone: c.phone || "",
			email: c.email || "",
			document: c.document || "",
			birth_date: c.birth_date || "",
			address: c.address || "",
			neighborhood: c.neighborhood || "",
			city: c.city || "",
			delivery_notes: c.delivery_notes || "",
			preferences: c.preferences || "",
			credit_limit: String(c.credit_limit || 0),
			consent_marketing: c.consent_marketing
		});
		setFormOpen(true);
	}
	async function handleSaveCustomer(e) {
		e.preventDefault();
		if (!form.full_name.trim()) return void toast.error("Informe o nome completo do cliente.");
		setSaving(true);
		try {
			await upsertCustomer({
				id: form.id || void 0,
				full_name: form.full_name,
				phone: form.phone,
				email: form.email,
				document: form.document,
				birth_date: form.birth_date || null,
				address: form.address,
				neighborhood: form.neighborhood,
				city: form.city,
				delivery_notes: form.delivery_notes,
				preferences: form.preferences,
				credit_limit: Number(form.credit_limit.replace(",", ".") || 0),
				consent_marketing: form.consent_marketing
			});
			toast.success(form.id ? "Cadastro atualizado!" : "Cliente cadastrado com sucesso!");
			setFormOpen(false);
			qc.invalidateQueries({ queryKey: ["crm-customers"] });
		} catch (err) {
			toast.error(errMsg(err));
		} finally {
			setSaving(false);
		}
	}
	async function handleAnonymize(c) {
		if (!window.confirm(`Deseja anonimizar os dados pessoais de "${c.full_name}" (LGPD)? Esta ação não pode ser desfeita.`)) return;
		try {
			await anonymizeCustomerData(c.id);
			toast.success("Dados pessoais anonimizados conforme política de privacidade.");
			qc.invalidateQueries({ queryKey: ["crm-customers"] });
		} catch (err) {
			toast.error(errMsg(err));
		}
	}
	if (loadingPerms || isLoading) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageLoadingSkeleton, {
		rows: 5,
		cards: 4
	});
	if (isError) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PageErrorState, {
		title: "Erro ao carregar CRM",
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
					children: "Clientes, Fidelização & Fiado"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-xs text-muted-foreground sm:text-sm",
					children: "CRM completo com pontos, cashback, cupons, limite de crédito, contas a receber e privacidade LGPD"
				})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
					onClick: openNewCustomer,
					className: "font-semibold",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(UserPlus, { className: "h-4 w-4 mr-1.5" }), "Novo Cliente"]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-xs text-muted-foreground",
							children: "Clientes Cadastrados"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "mt-1 text-2xl font-bold",
							children: customers.length
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center justify-between text-xs text-muted-foreground",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Contas a Receber (Fiado)" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Wallet, { className: "h-4 w-4 text-rose-500" })]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "mt-1 text-2xl font-bold text-rose-500",
							children: brl(totalReceivable)
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center justify-between text-xs text-muted-foreground",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Saldo Cashback Clientes" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Gift, { className: "h-4 w-4 text-emerald-500" })]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "mt-1 text-2xl font-bold text-emerald-500",
							children: brl(totalCashbackLiability)
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-4",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center justify-between text-xs text-muted-foreground",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Aniversariantes do Mês" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Cake, { className: "h-4 w-4 text-amber-500" })]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "mt-1 text-2xl font-bold text-amber-500",
							children: birthdayCount
						})]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center justify-between gap-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "inline-flex flex-wrap rounded-xl border bg-card p-1 gap-1",
					children: [
						{
							id: "clientes",
							label: "Cadastro & Fidelidade"
						},
						{
							id: "fiado",
							label: "Fiado & Contas a Receber"
						},
						{
							id: "ranking",
							label: "Ranking VIP"
						},
						{
							id: "cupons",
							label: "Cupons de Desconto"
						},
						{
							id: "privacidade",
							label: "Privacidade & LGPD"
						}
					].map((t) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: () => setTab(t.id),
						className: `rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${tab === t.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`,
						children: t.label
					}, t.id))
				}), (tab === "clientes" || tab === "fiado" || tab === "privacidade") && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "relative w-full sm:w-72",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Search, { className: "absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
						value: search,
						onChange: (e) => setSearch(e.target.value),
						placeholder: "Buscar nome, telefone, endereço...",
						className: "h-9 pl-9 text-xs"
					})]
				})]
			}),
			tab === "clientes" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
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
									children: "Cliente & Preferências"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Contato & Entrega"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Aniversário"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Pontos / Cashback"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Fiado / Limite"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-right",
									children: "Ações"
								})
							] })
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
							className: "divide-y",
							children: filteredCustomers.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
								colSpan: 6,
								className: "px-4 py-10 text-center text-sm text-muted-foreground",
								children: [
									"Nenhum cliente encontrado. Clique em ",
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: "Novo Cliente" }),
									" para cadastrar."
								]
							}) }) : filteredCustomers.map((c) => {
								const isBirthdayMonth = c.birth_date && Number(c.birth_date.split("-")[1]) === currentMonth;
								return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
									className: "hover:bg-muted/25",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
											className: "px-4 py-3",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "font-semibold flex items-center gap-1.5",
												children: [c.full_name, isBirthdayMonth && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
													variant: "secondary",
													className: "text-[10px] text-amber-500",
													children: "Aniversariante"
												})]
											}), c.preferences && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "text-xs text-muted-foreground",
												children: ["Pref.: ", c.preferences]
											})]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
											className: "px-4 py-3 text-xs",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { children: c.phone || "Sem telefone" }), c.address && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "text-muted-foreground flex items-center gap-1 mt-0.5",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(MapPin, { className: "h-3 w-3 shrink-0" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													className: "truncate max-w-[210px]",
													children: c.address
												})]
											})]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "px-4 py-3 text-xs",
											children: c.birth_date ? c.birth_date.split("-").reverse().join("/") : "—"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
											className: "px-4 py-3 text-xs",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "font-semibold text-blue-500",
												children: [c.points_balance, " pts"]
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
												className: "text-emerald-500 font-semibold",
												children: brl(c.cashback_balance)
											})]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
											className: "px-4 py-3 text-xs",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
												className: `font-bold ${c.fiado_balance > 0 ? "text-rose-500" : "text-muted-foreground"}`,
												children: brl(c.fiado_balance)
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "text-[11px] text-muted-foreground",
												children: ["Limite: ", c.credit_limit > 0 ? brl(c.credit_limit) : "—"]
											})]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
											className: "px-4 py-3 text-right space-x-1.5 whitespace-nowrap",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
												type: "button",
												variant: "outline",
												size: "sm",
												className: "h-8 text-xs",
												onClick: () => setLedgerCustomerId(c.id),
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileSpreadsheet, { className: "h-3.5 w-3.5 mr-1" }), "Extrato"]
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
												type: "button",
												variant: "ghost",
												size: "sm",
												className: "h-8 text-xs",
												onClick: () => openEditCustomer(c),
												children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PenLine, { className: "h-3.5 w-3.5" })
											})]
										})
									]
								}, c.id);
							})
						})]
					})
				})
			}),
			tab === "fiado" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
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
									children: "Cliente"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Telefone"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Limite de Crédito"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Saldo Devedor"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-left",
									children: "Crédito Disponível"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
									className: "px-4 py-3 text-right",
									children: "Recebimento / Extrato"
								})
							] })
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
							className: "divide-y",
							children: fiadoCustomers.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								colSpan: 6,
								className: "px-4 py-10 text-center text-sm text-muted-foreground",
								children: "Nenhuma conta a receber ou limite de crédito configurado."
							}) }) : fiadoCustomers.map((c) => {
								const available = Math.max(0, c.credit_limit - c.fiado_balance);
								return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-4 py-3 font-semibold",
										children: c.full_name
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-4 py-3 text-xs",
										children: c.phone || "—"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-4 py-3 text-xs",
										children: brl(c.credit_limit)
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-4 py-3 font-bold text-rose-500",
										children: brl(c.fiado_balance)
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-4 py-3 text-xs text-emerald-500 font-semibold",
										children: brl(available)
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "px-4 py-3 text-right",
										children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
											size: "sm",
											className: "h-8 text-xs",
											onClick: () => setLedgerCustomerId(c.id),
											children: "Abrir Extrato / Baixar"
										})
									})
								] }, c.id);
							})
						})]
					})
				})
			}),
			tab === "ranking" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border bg-card p-5 space-y-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-2 text-base font-bold",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trophy, { className: "h-5 w-5 text-amber-500" }), "Ranking de Clientes por Volume de Compras"]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "divide-y",
					children: rankedCustomers.slice(0, 25).map((c, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between py-3 text-sm",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
								variant: idx < 3 ? "default" : "secondary",
								className: "font-mono",
								children: ["#", idx + 1]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "font-semibold",
								children: c.full_name
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-xs text-muted-foreground",
								children: [
									c.orders_count || 0,
									" compra(s) · ",
									c.points_balance,
									" pts · Cashback",
									" ",
									brl(c.cashback_balance)
								]
							})] })]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "font-bold text-primary",
							children: brl(c.total_spent || 0)
						})]
					}, c.id))
				})]
			}),
			tab === "cupons" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CouponsSection, {}),
			tab === "privacidade" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border bg-card p-5 space-y-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-start gap-2.5",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { className: "h-5 w-5 text-primary shrink-0 mt-0.5" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
						className: "text-base font-bold",
						children: "Governança de Dados & Conformidade LGPD"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs text-muted-foreground",
						children: "Controle o consentimento promocional e execute o direito ao esquecimento (anonimização definitiva de dados pessoais preservando o histórico fiscal)."
					})] })]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "divide-y border rounded-xl",
					children: filteredCustomers.map((c) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-col gap-2 p-3.5 sm:flex-row sm:items-center sm:justify-between text-xs",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "font-semibold text-sm",
							children: c.full_name
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "text-muted-foreground",
							children: [
								"Marketing/Ofertas:",
								" ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: c.consent_marketing ? "Autorizado" : "Não autorizado" }),
								" ·",
								" ",
								"Status: ",
								c.anonymized_at ? "Anonimizado" : "Cadastro Ativo"
							]
						})] }), !c.anonymized_at && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "button",
							variant: "destructive",
							size: "sm",
							className: "h-8 text-xs",
							onClick: () => handleAnonymize(c),
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(UserX, { className: "h-3.5 w-3.5 mr-1" }), "Anonimizar Dados (LGPD)"]
						})]
					}, c.id))
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
				open: formOpen,
				onOpenChange: (o) => !saving && setFormOpen(o),
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
					className: "max-w-2xl max-h-[90vh] overflow-y-auto",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogTitle, { children: form.id ? "Editar Cliente" : "Novo Cadastro de Cliente" }) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
						onSubmit: handleSaveCustomer,
						className: "space-y-3",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-1 gap-3 sm:grid-cols-2",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "text-xs font-medium",
										children: "Nome Completo *"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										value: form.full_name,
										onChange: (e) => setForm({
											...form,
											full_name: e.target.value
										}),
										required: true
									})] }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "text-xs font-medium",
										children: "Telefone / WhatsApp"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										value: form.phone,
										onChange: (e) => setForm({
											...form,
											phone: e.target.value
										}),
										placeholder: "(11) 99999-9999"
									})] }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "text-xs font-medium",
										children: "E-mail"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										type: "email",
										value: form.email,
										onChange: (e) => setForm({
											...form,
											email: e.target.value
										})
									})] }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "text-xs font-medium",
										children: "Data de Aniversário"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										type: "date",
										value: form.birth_date,
										onChange: (e) => setForm({
											...form,
											birth_date: e.target.value
										})
									})] }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "text-xs font-medium",
										children: "CPF / CNPJ (opcional)"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										value: form.document,
										onChange: (e) => setForm({
											...form,
											document: e.target.value
										})
									})] }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "text-xs font-medium",
										children: "Limite de Crédito Fiado (R$)"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										value: form.credit_limit,
										onChange: (e) => setForm({
											...form,
											credit_limit: e.target.value
										}),
										placeholder: "0,00"
									})] })
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-1 gap-3 sm:grid-cols-3",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "sm:col-span-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "text-xs font-medium",
										children: "Endereço de Entrega"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										value: form.address,
										onChange: (e) => setForm({
											...form,
											address: e.target.value
										}),
										placeholder: "Rua, número, complemento"
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "text-xs font-medium",
									children: "Bairro"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: form.neighborhood,
									onChange: (e) => setForm({
										...form,
										neighborhood: e.target.value
									})
								})] })]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-1 gap-3 sm:grid-cols-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "text-xs font-medium",
									children: "Ponto de Referência / Instruções de Entrega"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: form.delivery_notes,
									onChange: (e) => setForm({
										...form,
										delivery_notes: e.target.value
									})
								})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "text-xs font-medium",
									children: "Preferências de Consumo"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: form.preferences,
									onChange: (e) => setForm({
										...form,
										preferences: e.target.value
									}),
									placeholder: "Ex: Cerveja gelada, sem cebola..."
								})] })]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
								className: "flex items-center gap-2 text-xs cursor-pointer pt-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
									type: "checkbox",
									checked: form.consent_marketing,
									onChange: (e) => setForm({
										...form,
										consent_marketing: e.target.checked
									})
								}), "Cliente autoriza comunicações promocionais, envio de cupons e avisos (LGPD)."]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								type: "button",
								variant: "outline",
								onClick: () => setFormOpen(false),
								children: "Cancelar"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								type: "submit",
								disabled: saving,
								children: saving ? "Salvando..." : "Salvar Cliente"
							})] })
						]
					})]
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CustomerLedgerModal, {
				customer: activeLedgerCustomer,
				onClose: () => setLedgerCustomerId(null)
			})
		]
	});
}
//#endregion
export { CustomersCrmPage as component };
