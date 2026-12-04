import { r as __toESM } from "../_runtime.mjs";
import { n as getCurrentCompanyId, r as supabase } from "./client-DFD_BGiH.mjs";
import { a as objectType, i as numberType, n as booleanType, o as stringType, r as enumType, t as arrayType } from "../_libs/zod.mjs";
import { i as errMsg, n as brl, o as roundMoney, r as dateTime } from "./format-DnxzoqY8.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { t as Input } from "./input-DUWl3pXP.mjs";
import { t as Label } from "./label-CCzcfsNp.mjs";
import { b as Link } from "../_libs/@tanstack/react-router+[...].mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { C as Star, Ct as Gift, D as Shield, F as Scale, H as Printer, I as Save, Jt as CircleCheck, K as Play, Kt as CirclePlay, L as RotateCcw, Nt as Eye, P as ScanBarcode, Rt as CreditCard, Tt as Flame, Ut as Clock, V as QrCode, W as Plus, _ as Trash2, c as Users, gt as Keyboard, it as Minimize2, jt as FileCheckCorner, lt as Maximize2, mt as Layers, o as Wallet, pn as Banknote, qt as CirclePause, rt as Minus, w as Sparkles } from "../_libs/lucide-react.mjs";
import { n as openSessionQuery, r as productsQuery } from "./data-pyQ4P1RT.mjs";
import { i as useQueryClient, n as useQuery } from "../_libs/tanstack__react-query.mjs";
import { t as usePermissions } from "./usePermissions-f2j8XPXu.mjs";
import { t as Badge } from "./badge-D38b0D5K.mjs";
import { a as DialogHeader, i as DialogFooter, n as DialogContent, o as DialogTitle, t as Dialog } from "./dialog-BPffzP9G.mjs";
import { n as checkoutSaleV2 } from "./payments.service-CKQ-Y_98.mjs";
import { a as issueFiscalFromSale, c as printFiscalDanfe, r as getFiscalSettings } from "./fiscal.service-WKqS6GJB.mjs";
import { a as saveReceiptSettings, i as registerReceiptPrint, n as allocateReceiptNumber, r as fetchReceiptSettings, t as DEFAULT_RECEIPT_SETTINGS } from "./receipt.repository-DDZuFJQ5.mjs";
import { i as listSystemPrinters, n as executeReceiptPrint, r as isElectronPrintAvailable, t as ReceiptPreviewModal } from "./ReceiptPreviewModal-DreXmRiV.mjs";
import { o as fetchAllProductBarcodes, s as fetchAllProductVariants } from "./catalog.repository-DiQ4ZDwj.mjs";
import { t as enqueueOfflineSale } from "./offline-sync.service-mQz-5Onf.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/pdv-6rX1ZewJ.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var METHOD_CARDS = [
	{
		id: "dinheiro",
		label: "Dinheiro",
		shortcut: "F1",
		icon: Banknote
	},
	{
		id: "pix",
		label: "PIX",
		shortcut: "F2",
		icon: QrCode
	},
	{
		id: "debito",
		label: "Débito",
		shortcut: "F3",
		icon: CreditCard
	},
	{
		id: "credito",
		label: "Crédito",
		shortcut: "F4",
		icon: CreditCard
	},
	{
		id: "vale_presente",
		label: "Vale-Presente",
		shortcut: "F5",
		icon: Gift
	},
	{
		id: "credito_cliente",
		label: "Crédito Cliente",
		shortcut: "F6",
		icon: Wallet
	}
];
function PaymentModal({ open, onOpenChange, subtotal, discount, busy, customerName, onCustomerNameChange, customerAddress, onCustomerAddressChange, customerPhone, onCustomerPhoneChange, onConfirm }) {
	const [surchargeStr, setSurchargeStr] = (0, import_react.useState)("");
	const [deliveryStr, setDeliveryStr] = (0, import_react.useState)("");
	const [serviceTip10, setServiceTip10] = (0, import_react.useState)(false);
	const [splitPeople, setSplitPeople] = (0, import_react.useState)(1);
	const [allowPartial, setAllowPartial] = (0, import_react.useState)(false);
	const [selectedMethod, setSelectedMethod] = (0, import_react.useState)("dinheiro");
	const [amountInput, setAmountInput] = (0, import_react.useState)("");
	const [payments, setPayments] = (0, import_react.useState)([]);
	const { hasPlanPro, hasPlanBusiness } = usePermissions();
	const availableMethods = (0, import_react.useMemo)(() => {
		return METHOD_CARDS.filter((card) => {
			if (card.id === "vale_presente") return hasPlanPro;
			if (card.id === "credito_cliente") return hasPlanBusiness;
			return true;
		});
	}, [hasPlanPro, hasPlanBusiness]);
	const surcharge = (0, import_react.useMemo)(() => Math.max(0, Number(surchargeStr.replace(",", ".")) || 0), [surchargeStr]);
	const deliveryFee = (0, import_react.useMemo)(() => Math.max(0, Number(deliveryStr.replace(",", ".")) || 0), [deliveryStr]);
	const baseAfterDiscount = Math.max(0, subtotal - discount);
	const serviceFee = (0, import_react.useMemo)(() => serviceTip10 ? Number((baseAfterDiscount * .1).toFixed(2)) : 0, [serviceTip10, baseAfterDiscount]);
	const grandTotal = (0, import_react.useMemo)(() => Number((baseAfterDiscount + surcharge + deliveryFee + serviceFee).toFixed(2)), [
		baseAfterDiscount,
		surcharge,
		deliveryFee,
		serviceFee
	]);
	const totalPaid = (0, import_react.useMemo)(() => Number(payments.reduce((acc, p) => acc + p.amount, 0).toFixed(2)), [payments]);
	const remaining = (0, import_react.useMemo)(() => Math.max(0, Number((grandTotal - totalPaid).toFixed(2))), [grandTotal, totalPaid]);
	(0, import_react.useMemo)(() => {
		if (totalPaid <= grandTotal) return 0;
		const cashPaid = payments.filter((p) => p.method === "dinheiro").reduce((acc, p) => acc + p.amount, 0);
		if (cashPaid <= 0) return 0;
		return Number(Math.min(cashPaid, totalPaid - grandTotal).toFixed(2));
	}, [
		payments,
		totalPaid,
		grandTotal
	]);
	const perPerson = (0, import_react.useMemo)(() => splitPeople > 1 ? Number((grandTotal / splitPeople).toFixed(2)) : grandTotal, [grandTotal, splitPeople]);
	(0, import_react.useEffect)(() => {
		if (!open) return;
		setSurchargeStr("");
		setDeliveryStr("");
		setServiceTip10(false);
		setSplitPeople(1);
		setAllowPartial(false);
		setSelectedMethod("dinheiro");
		setPayments([]);
		setAmountInput(baseAfterDiscount.toFixed(2).replace(".", ","));
	}, [open, baseAfterDiscount]);
	(0, import_react.useEffect)(() => {
		if (!open) return;
		if (remaining > 0) setAmountInput(remaining.toFixed(2).replace(".", ","));
		else setAmountInput("");
	}, [remaining, open]);
	(0, import_react.useEffect)(() => {
		if (!open) return;
		const onKey = (e) => {
			const card = availableMethods.find((c) => c.shortcut === e.key);
			if (card) {
				e.preventDefault();
				setSelectedMethod(card.id);
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [open, availableMethods]);
	function handleAddPayment() {
		const val = Math.max(0, Number(amountInput.replace(",", ".")) || 0);
		if (val <= 0) return;
		setPayments((prev) => {
			if (prev.find((p) => p.method === selectedMethod)) return prev.map((p) => p.method === selectedMethod ? {
				...p,
				amount: Number((p.amount + val).toFixed(2))
			} : p);
			return [...prev, {
				method: selectedMethod,
				amount: Number(val.toFixed(2))
			}];
		});
	}
	function handleRemovePayment(idx) {
		setPayments((prev) => prev.filter((_, i) => i !== idx));
	}
	function handleConfirm() {
		let finalPayments = [...payments];
		if (finalPayments.length === 0) {
			const val = Math.max(0, Number(amountInput.replace(",", ".")) || 0);
			if (val > 0) finalPayments = [{
				method: selectedMethod,
				amount: Number(val.toFixed(2))
			}];
		}
		const paidSum = Number(finalPayments.reduce((acc, p) => acc + p.amount, 0).toFixed(2));
		const rem = Math.max(0, Number((grandTotal - paidSum).toFixed(2)));
		const cashSum = finalPayments.filter((p) => p.method === "dinheiro").reduce((acc, p) => acc + p.amount, 0);
		const calcChange = paidSum > grandTotal && cashSum > 0 ? Number(Math.min(cashSum, paidSum - grandTotal).toFixed(2)) : 0;
		if (!allowPartial && paidSum + .009 < grandTotal) return;
		onConfirm({
			payments: finalPayments,
			surcharge,
			deliveryFee,
			serviceFee,
			splitPeople,
			allowPartial,
			grandTotal,
			totalPaid: paidSum,
			change: calcChange,
			remaining: rem
		});
	}
	const typedAmount = Math.max(0, Number(amountInput.replace(",", ".")) || 0);
	const effectivePaid = payments.length > 0 ? totalPaid : typedAmount;
	const effectiveRemaining = Math.max(0, Number((grandTotal - effectivePaid).toFixed(2)));
	const effectiveCash = payments.length > 0 ? payments.filter((p) => p.method === "dinheiro").reduce((acc, p) => acc + p.amount, 0) : selectedMethod === "dinheiro" ? typedAmount : 0;
	const effectiveChange = effectivePaid > grandTotal && effectiveCash > 0 ? Number(Math.min(effectiveCash, effectivePaid - grandTotal).toFixed(2)) : 0;
	const canFinish = !busy && grandTotal >= 0 && (allowPartial ? effectivePaid > 0 || grandTotal === 0 : effectivePaid + .009 >= grandTotal);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
		open,
		onOpenChange,
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
			className: "max-w-2xl max-h-[92vh] overflow-y-auto",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogTitle, {
					className: "text-xl font-bold uppercase tracking-wide",
					children: "Fechamento & Pagamentos"
				}) }),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-4",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid grid-cols-2 gap-3 rounded-xl border bg-muted/30 p-3.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-[11px] font-semibold uppercase text-muted-foreground",
								children: "Total da Venda"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "font-display text-3xl font-bold text-primary",
								children: brl(grandTotal)
							})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-right",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-[11px] font-semibold uppercase text-muted-foreground",
									children: effectiveChange > 0 ? "Troco" : "Saldo Restante"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: `font-display text-3xl font-bold ${effectiveChange > 0 ? "text-emerald-400" : effectiveRemaining > 0 ? "text-destructive" : "text-emerald-400"}`,
									children: effectiveChange > 0 ? brl(effectiveChange) : brl(effectiveRemaining)
								})]
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid grid-cols-2 gap-2.5 sm:grid-cols-3",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
										className: "text-xs text-muted-foreground",
										children: "Acréscimo (R$)"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										inputMode: "decimal",
										value: surchargeStr,
										onChange: (e) => setSurchargeStr(e.target.value),
										placeholder: "0,00",
										className: "h-9 text-right font-mono"
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
										className: "text-xs text-muted-foreground",
										children: "Taxa Entrega (R$)"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										inputMode: "decimal",
										value: deliveryStr,
										onChange: (e) => setDeliveryStr(e.target.value),
										placeholder: "0,00",
										className: "h-9 text-right font-mono"
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "col-span-2 sm:col-span-1 space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
										className: "text-xs text-muted-foreground",
										children: "Taxa Serviço"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "grid grid-cols-2 gap-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
											type: "button",
											size: "sm",
											variant: !serviceTip10 ? "default" : "outline",
											onClick: () => setServiceTip10(false),
											className: "h-9 text-xs font-semibold",
											children: "Isento"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
											type: "button",
											size: "sm",
											variant: serviceTip10 ? "default" : "outline",
											onClick: () => setServiceTip10(true),
											className: "h-9 text-xs font-semibold",
											children: "10%"
										})]
									})]
								})
							]
						}),
						hasPlanPro && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/20 px-3 py-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center gap-2 text-xs text-muted-foreground",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Users, { className: "h-4 w-4 text-primary" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Dividir conta por:" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "flex gap-1",
										children: [
											1,
											2,
											3,
											4
										].map((n) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
											type: "button",
											onClick: () => setSplitPeople(n),
											className: `h-7 w-7 rounded text-xs font-bold transition ${splitPeople === n ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"}`,
											children: [n, "x"]
										}, n))
									})
								]
							}), splitPeople > 1 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
								className: "text-xs font-bold text-primary",
								children: [
									splitPeople,
									"x de ",
									brl(perPerson),
									" / pessoa"
								]
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
								className: "text-xs uppercase text-muted-foreground",
								children: "Adicionar Forma de Pagamento"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "grid grid-cols-2 gap-2.5 sm:grid-cols-3",
								children: availableMethods.map((card) => {
									const Icon = card.icon;
									const active = selectedMethod === card.id;
									return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
										type: "button",
										onClick: () => setSelectedMethod(card.id),
										className: `flex flex-col items-center justify-center gap-1.5 rounded-xl border py-3.5 px-2 transition cursor-pointer ${active ? "border-primary bg-primary text-primary-foreground shadow-md" : "border-border bg-muted/40 text-foreground hover:border-primary/60 hover:bg-muted/70"}`,
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Icon, { className: `h-5 w-5 ${active ? "text-primary-foreground" : "text-muted-foreground"}` }),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "text-sm font-bold leading-tight",
												children: card.label
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: `text-[11px] font-mono ${active ? "text-primary-foreground/80" : "text-muted-foreground"}`,
												children: card.shortcut
											})
										]
									}, card.id);
								})
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-1.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
								className: "text-xs text-muted-foreground",
								children: "Valor desta forma (R$)"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									inputMode: "decimal",
									value: amountInput,
									onChange: (e) => setAmountInput(e.target.value),
									onKeyDown: (e) => {
										if (e.key === "Enter") {
											e.preventDefault();
											handleAddPayment();
										}
									},
									placeholder: "0,00",
									className: "h-11 text-lg font-mono font-bold"
								}), hasPlanPro && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
									type: "button",
									variant: "secondary",
									onClick: handleAddPayment,
									className: "h-11 px-4",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "h-4 w-4 mr-1" }), " Adicionar"]
								})]
							})]
						}),
						payments.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-1.5 rounded-xl border bg-muted/20 p-2.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "text-[11px] font-semibold uppercase text-muted-foreground",
								children: [
									"Pagamentos Lançados (",
									payments.length,
									")"
								]
							}), payments.map((p, idx) => {
								const meta = METHOD_CARDS.find((c) => c.id === p.method);
								const Icon = meta?.icon || Banknote;
								return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center justify-between rounded-lg bg-background/80 px-3 py-2 text-sm",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex items-center gap-2 font-medium",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Icon, { className: "h-4 w-4 text-primary" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: meta?.label || p.method })]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex items-center gap-2",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "font-mono font-bold text-primary",
											children: brl(p.amount)
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											onClick: () => handleRemovePayment(idx),
											className: "text-destructive hover:opacity-80",
											title: "Remover forma de pagamento",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, { className: "h-4 w-4" })
										})]
									})]
								}, `${p.method}-${idx}`);
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid gap-2 sm:grid-cols-3",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: customerName,
									onChange: (e) => onCustomerNameChange(e.target.value),
									placeholder: "Nome do cliente (opcional)",
									className: "h-9 text-xs"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: customerPhone,
									onChange: (e) => onCustomerPhoneChange(e.target.value),
									placeholder: "Telefone / WhatsApp",
									className: "h-9 text-xs"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: customerAddress,
									onChange: (e) => onCustomerAddressChange(e.target.value),
									placeholder: "Endereço entrega",
									className: "h-9 text-xs"
								})
							]
						}),
						hasPlanBusiness && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
							className: "flex items-center justify-between gap-3 rounded-xl border bg-muted/20 p-3 cursor-pointer",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs font-semibold",
								children: "Permitir pagamento parcial (saldo pendente)"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-[11px] text-muted-foreground",
								children: "Permite concluir a venda registrando o saldo restante em aberto para o cliente."
							})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								type: "checkbox",
								checked: allowPartial,
								onChange: (e) => setAllowPartial(e.target.checked),
								className: "h-4 w-4 accent-primary"
							})]
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, {
					className: "gap-2 pt-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						type: "button",
						variant: "outline",
						onClick: () => onOpenChange(false),
						children: "Cancelar (Esc)"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						type: "button",
						disabled: !canFinish,
						onClick: handleConfirm,
						className: "font-bold",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "h-4 w-4 mr-1.5" }), busy ? "Confirmando..." : "Confirmar Venda"]
					})]
				})
			]
		})
	});
}
function WeightPromptModal({ product, onClose, onConfirm }) {
	const [weightStr, setWeightStr] = (0, import_react.useState)("1");
	if (!product) return null;
	const qty = Math.max(0, Number(weightStr.replace(",", ".")) || 0);
	const total = Number((qty * Number(product.price)).toFixed(2));
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
		open: Boolean(product),
		onOpenChange: (o) => {
			if (!o) onClose();
		},
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
			className: "max-w-sm",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogTitle, {
					className: "flex items-center gap-2 uppercase",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Scale, { className: "h-5 w-5 text-primary" }),
						"Informar Peso / Fração (",
						product.unit || "KG",
						")"
					]
				}) }),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-sm font-semibold",
							children: product.name
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "text-xs text-muted-foreground",
							children: [
								"Preço base: ",
								brl(product.price),
								" / ",
								product.unit || "KG",
								" · Disponível: ",
								product.stock,
								" ",
								product.unit || "KG"
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							autoFocus: true,
							inputMode: "decimal",
							value: weightStr,
							onChange: (e) => setWeightStr(e.target.value),
							onKeyDown: (e) => {
								if (e.key === "Enter" && qty > 0) {
									e.preventDefault();
									onConfirm(product, qty);
								}
							},
							placeholder: "Ex: 0,450",
							className: "h-12 text-xl font-mono text-right"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex justify-between rounded-lg bg-muted/40 p-3 font-bold",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Valor Calculado" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-primary font-mono",
								children: brl(total)
							})]
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
					type: "button",
					variant: "outline",
					onClick: onClose,
					children: "Cancelar"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
					type: "button",
					disabled: qty <= 0 || qty > Number(product.stock),
					onClick: () => onConfirm(product, qty),
					children: "Adicionar ao Carrinho"
				})] })
			]
		})
	});
}
function VariantSelectorModal({ product, variants, onClose, onSelect }) {
	if (!product) return null;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
		open: Boolean(product),
		onOpenChange: (o) => {
			if (!o) onClose();
		},
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
			className: "max-w-md",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogTitle, {
				className: "flex items-center gap-2 uppercase",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Layers, { className: "h-5 w-5 text-primary" }),
					"Escolher Variação — ",
					product.name
				]
			}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "space-y-2 max-h-72 overflow-y-auto",
				children: variants.map((v) => {
					const finalPrice = v.price != null ? Number(v.price) : Number(product.price);
					return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						disabled: Number(v.stock) <= 0,
						onClick: () => onSelect(product, v),
						className: "flex w-full items-center justify-between rounded-lg border p-3 text-left hover:border-primary disabled:opacity-40",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "font-semibold",
							children: v.name
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "text-xs text-muted-foreground",
							children: [
								v.sku ? `SKU: ${v.sku} · ` : "",
								"Estoque: ",
								v.stock
							]
						})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							className: "font-mono font-bold text-primary",
							children: brl(finalPrice)
						})]
					}, v.id);
				})
			})]
		})
	});
}
function ReceiptSettingsModal({ open, onOpenChange, onOpenSamplePreview }) {
	const qc = useQueryClient();
	const { data: savedSettings } = useQuery({
		queryKey: ["receipt-settings"],
		queryFn: fetchReceiptSettings,
		enabled: open
	});
	const [form, setForm] = (0, import_react.useState)(DEFAULT_RECEIPT_SETTINGS);
	const [printers, setPrinters] = (0, import_react.useState)([]);
	const [saving, setSaving] = (0, import_react.useState)(false);
	const hasDesktopBridge = isElectronPrintAvailable();
	(0, import_react.useEffect)(() => {
		if (!open) return;
		if (savedSettings) {
			const { company_id: _omit, ...rest } = savedSettings;
			setForm({
				...DEFAULT_RECEIPT_SETTINGS,
				...rest
			});
		}
		listSystemPrinters().then(setPrinters);
	}, [open, savedSettings]);
	function updateField(key, value) {
		setForm((prev) => ({
			...prev,
			[key]: value
		}));
	}
	async function handleSave() {
		setSaving(true);
		try {
			await saveReceiptSettings({
				...form,
				store_name: form.store_name.trim() || "SUA EMPRESA",
				footer_message: form.footer_message.trim() || "Obrigado e volte sempre!",
				next_receipt_number: Math.max(1, Math.floor(Number(form.next_receipt_number) || 1))
			});
			await qc.invalidateQueries({ queryKey: ["receipt-settings"] });
			toast.success("Configurações do estabelecimento e da impressora salvas!");
			onOpenChange(false);
		} catch (e) {
			toast.error(errMsg(e));
		} finally {
			setSaving(false);
		}
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
		open,
		onOpenChange,
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
			className: "max-w-xl max-h-[92vh] overflow-y-auto",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center justify-between gap-2 pr-6",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogTitle, {
						className: "uppercase flex items-center gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Printer, { className: "h-5 w-5 text-primary" }), "Dados do Cupom & Impressora"]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
						variant: "outline",
						className: "text-[11px]",
						children: "Por Estabelecimento"
					})]
				}) }),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-4",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-3 rounded-xl border bg-muted/20 p-3.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs font-bold uppercase text-muted-foreground",
								children: "Cabeçalho do Estabelecimento"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid gap-3 sm:grid-cols-2",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1 sm:col-span-2",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Nome do Estabelecimento *"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											value: form.store_name,
											onChange: (e) => updateField("store_name", e.target.value),
											placeholder: "Ex: BAR DO NALDO"
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Telefone de Contato"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											value: form.phone || "",
											onChange: (e) => updateField("phone", e.target.value),
											placeholder: "Ex: (11) 4181-8377"
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Chave PIX do Estabelecimento"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											value: form.pix_key || "",
											onChange: (e) => updateField("pix_key", e.target.value),
											placeholder: "Ex: 11985809651 ou CNPJ/E-mail"
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1 sm:col-span-2",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Nome da Rua e Número"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											value: form.address || "",
											onChange: (e) => updateField("address", e.target.value),
											placeholder: "Ex: RUA FLORA RICA, 63"
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Cidade do Estabelecimento"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											value: form.city || "",
											onChange: (e) => updateField("city", e.target.value),
											placeholder: "Ex: ARISTON / CARAPICUIBA"
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "CNPJ (opcional)"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											value: form.cnpj || "",
											onChange: (e) => updateField("cnpj", e.target.value),
											placeholder: "00.000.000/0001-00"
										})]
									})
								]
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-2.5 rounded-xl border bg-muted/20 p-3.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-xs font-bold uppercase text-muted-foreground",
									children: "Modelo / Largura da Bobina Térmica"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
									className: "bg-primary/20 text-primary border-primary/30 text-[10px]",
									children: "Padrão POS-58mm"
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid grid-cols-2 gap-2.5",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									onClick: () => updateField("paper_width", "58mm"),
									className: `flex flex-col items-start rounded-xl border p-3 text-left transition cursor-pointer ${form.paper_width === "58mm" ? "border-primary bg-primary/15 text-foreground" : "border-border bg-background/50 text-muted-foreground hover:border-primary/50"}`,
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex items-center gap-1.5 font-bold text-sm text-foreground",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "58 mm (POS-58)" }), form.paper_width === "58mm" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "h-4 w-4 text-primary" })]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-[11px] text-muted-foreground mt-0.5",
										children: "Mini impressoras térmicas USB/Bluetooth (48mm útil)"
									})]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									onClick: () => updateField("paper_width", "80mm"),
									className: `flex flex-col items-start rounded-xl border p-3 text-left transition cursor-pointer ${form.paper_width === "80mm" ? "border-primary bg-primary/15 text-foreground" : "border-border bg-background/50 text-muted-foreground hover:border-primary/50"}`,
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex items-center gap-1.5 font-bold text-sm text-foreground",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "80 mm (Padrão)" }), form.paper_width === "80mm" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "h-4 w-4 text-primary" })]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-[11px] text-muted-foreground mt-0.5",
										children: "Impressoras térmicas de balcão largas (72mm útil)"
									})]
								})]
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-3 rounded-xl border bg-muted/20 p-3.5",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "grid gap-3 sm:grid-cols-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Mensagem de Rodapé"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											value: form.footer_message,
											onChange: (e) => updateField("footer_message", e.target.value),
											placeholder: "Obrigado e volte sempre!"
										})]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Próximo Nº de Cupom"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											type: "number",
											min: 1,
											value: form.next_receipt_number,
											onChange: (e) => updateField("next_receipt_number", Math.max(1, Number(e.target.value) || 1))
										})]
									})]
								}),
								hasDesktopBridge && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
										className: "text-xs",
										children: "Impressora Térmica do Sistema (Desktop)"
									}), printers.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
										value: form.printer_name || "",
										onChange: (e) => updateField("printer_name", e.target.value),
										className: "h-9 w-full rounded-md border bg-background px-3 text-sm",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "",
											children: "Impressora Padrão do Windows"
										}), printers.map((p) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: p,
											children: p
										}, p))]
									}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										value: form.printer_name || "",
										onChange: (e) => updateField("printer_name", e.target.value),
										placeholder: "Ex: POS-58"
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex flex-wrap gap-4 pt-1 text-xs",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
											className: "flex items-center gap-2 cursor-pointer",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
												type: "checkbox",
												checked: form.auto_print_on_sale,
												onChange: (e) => updateField("auto_print_on_sale", e.target.checked),
												className: "accent-primary"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Imprimir automaticamente ao finalizar venda" })]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
											className: "flex items-center gap-2 cursor-pointer",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
												type: "checkbox",
												checked: form.show_barcode,
												onChange: (e) => updateField("show_barcode", e.target.checked),
												className: "accent-primary"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Exibir código de barras no rodapé" })]
										}),
										hasDesktopBridge && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
											className: "flex items-center gap-2 cursor-pointer",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
												type: "checkbox",
												checked: form.silent_print,
												onChange: (e) => updateField("silent_print", e.target.checked),
												className: "accent-primary"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
												className: "inline-flex items-center gap-1",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sparkles, { className: "h-3 w-3 text-primary" }), " Impressão direta silenciosa"]
											})]
										})
									]
								})
							]
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, {
					className: "flex-wrap gap-2 sm:justify-between pt-2",
					children: [onOpenSamplePreview && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						type: "button",
						variant: "outline",
						onClick: () => {
							onOpenChange(false);
							onOpenSamplePreview({
								company_id: savedSettings?.company_id || "",
								...form
							});
						},
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Eye, { className: "h-4 w-4 mr-1.5" }), "Testar Visual do Cupom"]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							type: "button",
							variant: "ghost",
							onClick: () => onOpenChange(false),
							children: "Cancelar"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "button",
							disabled: saving,
							onClick: handleSave,
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Save, { className: "h-4 w-4 mr-1.5" }), saving ? "Salvando..." : "Salvar Configurações"]
						})]
					})]
				})
			]
		})
	});
}
var DEFAULT_PDV_SHORTCUTS = {
	pay_dinheiro: "F1",
	pay_pix: "F2",
	pay_debito: "F3",
	pay_credito: "F4",
	focus_search: "F5",
	focus_discount: "F6",
	suspend_sale: "F7",
	resume_sale: "F8",
	finalize_sale: "F9",
	identify_customer: "F10",
	close_modal: "Escape"
};
var SHORTCUT_LABELS = {
	pay_dinheiro: "Dinheiro",
	pay_pix: "Pix",
	pay_debito: "Débito",
	pay_credito: "Crédito",
	focus_search: "Buscar produto",
	focus_discount: "Aplicar desconto",
	suspend_sale: "Suspender venda",
	resume_sale: "Recuperar venda",
	finalize_sale: "Finalizar venda",
	identify_customer: "Identificar cliente",
	close_modal: "Fechar janela atual"
};
var CART_KEY = "nexapdv.pdv.active_cart.v1";
var SUSPENDED_KEY = "nexapdv.pdv.suspended_sales.v1";
var SHORTCUTS_KEY = "nexapdv.pdv.shortcuts.v1";
function readJson(key, fallback) {
	try {
		const raw = localStorage.getItem(key);
		return raw ? JSON.parse(raw) : fallback;
	} catch {
		return fallback;
	}
}
function usePdvWorkspace() {
	const [cart, setCart] = (0, import_react.useState)(() => readJson(CART_KEY, []));
	const [suspendedSales, setSuspendedSales] = (0, import_react.useState)(() => readJson(SUSPENDED_KEY, []));
	const [shortcuts, setShortcuts] = (0, import_react.useState)(() => ({
		...DEFAULT_PDV_SHORTCUTS,
		...readJson(SHORTCUTS_KEY, {})
	}));
	(0, import_react.useEffect)(() => {
		try {
			localStorage.setItem(CART_KEY, JSON.stringify(cart));
		} catch {}
	}, [cart]);
	(0, import_react.useEffect)(() => {
		try {
			localStorage.setItem(SUSPENDED_KEY, JSON.stringify(suspendedSales));
		} catch {}
	}, [suspendedSales]);
	(0, import_react.useEffect)(() => {
		try {
			localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(shortcuts));
		} catch {}
	}, [shortcuts]);
	return {
		cart,
		setCart,
		suspendedSales,
		suspendCurrentSale: (0, import_react.useCallback)((params) => {
			if (cart.length === 0) return false;
			const item = {
				id: crypto.randomUUID(),
				label: params.label?.trim() || params.customerName.trim() || `Comanda #${suspendedSales.length + 1}`,
				createdAt: (/* @__PURE__ */ new Date()).toISOString(),
				cart: [...cart],
				discount: params.discount,
				customerName: params.customerName,
				customerAddress: params.customerAddress,
				customerPhone: params.customerPhone
			};
			setSuspendedSales((prev) => [item, ...prev]);
			setCart([]);
			return true;
		}, [cart, suspendedSales.length]),
		resumeSuspendedSale: (0, import_react.useCallback)((id) => {
			const target = suspendedSales.find((s) => s.id === id) ?? null;
			if (!target) return null;
			setSuspendedSales((prev) => prev.filter((s) => s.id !== id));
			setCart(target.cart);
			return target;
		}, [suspendedSales]),
		deleteSuspendedSale: (0, import_react.useCallback)((id) => {
			setSuspendedSales((prev) => prev.filter((s) => s.id !== id));
		}, []),
		shortcuts,
		updateShortcut: (0, import_react.useCallback)((action, key) => {
			setShortcuts((prev) => ({
				...prev,
				[action]: key
			}));
		}, []),
		resetShortcuts: (0, import_react.useCallback)(() => {
			setShortcuts({ ...DEFAULT_PDV_SHORTCUTS });
		}, [])
	};
}
function SuspendedSalesModal({ open, sales, hasActiveCart, onClose, onOpenChange, onResume, onDelete }) {
	function handleClose() {
		onClose?.();
		onOpenChange?.(false);
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
		open,
		onOpenChange: (next) => {
			if (!next) handleClose();
		},
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
			className: "max-w-lg max-h-[85vh] overflow-y-auto",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogTitle, {
					className: "text-2xl uppercase flex items-center gap-2",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Clock, { className: "h-5 w-5 text-primary" }),
						" Vendas Suspensas (",
						sales.length,
						")"
					]
				}) }),
				hasActiveCart && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "rounded-md border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-300",
					children: "Atenção: Ao recuperar uma venda suspensa, o carrinho atual será substituído (suspenda o carrinho atual antes se quiser guardá-lo)."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "space-y-2.5",
					children: sales.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "py-8 text-center text-sm text-muted-foreground",
						children: "Nenhuma venda suspensa no momento."
					}) : sales.map((s) => {
						const total = s.cart.reduce((acc, item) => acc + item.price * item.qty, 0);
						return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "min-w-0 flex-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "font-bold truncate",
									children: s.label
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "text-xs text-muted-foreground",
									children: [
										dateTime(s.createdAt),
										" · ",
										s.cart.reduce((a, b) => a + b.qty, 0),
										" item(ns) ·",
										" ",
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
											className: "font-semibold text-primary",
											children: brl(total)
										})
									]
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center gap-1.5",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
									size: "sm",
									onClick: () => onResume(s.id),
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Play, { className: "h-3.5 w-3.5 mr-1" }), " Retomar"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									size: "icon",
									variant: "ghost",
									title: "Excluir",
									onClick: () => onDelete(s.id),
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, { className: "h-4 w-4 text-destructive" })
								})]
							})]
						}, s.id);
					})
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogFooter, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
					type: "button",
					variant: "outline",
					onClick: handleClose,
					children: "Fechar"
				}) })
			]
		})
	});
}
function ShortcutsModal({ open, shortcuts, onClose, onOpenChange, onUpdate, onReset }) {
	const [capturing, setCapturing] = (0, import_react.useState)(null);
	const actions = Object.keys(SHORTCUT_LABELS);
	function handleClose() {
		setCapturing(null);
		onClose?.();
		onOpenChange?.(false);
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
		open,
		onOpenChange: (next) => {
			if (!next) handleClose();
		},
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
			className: "max-w-md max-h-[85vh] overflow-y-auto",
			onKeyDown: (e) => {
				if (!capturing) return;
				e.preventDefault();
				e.stopPropagation();
				onUpdate(capturing, e.key);
				setCapturing(null);
			},
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogTitle, {
					className: "text-2xl uppercase flex items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Keyboard, { className: "h-5 w-5 text-primary" }), " Central de Atalhos"]
				}) }),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-xs text-muted-foreground",
					children: "Clique no botão da tecla ao lado de qualquer função e pressione a nova tecla desejada no teclado."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "divide-y rounded-lg border bg-muted/20",
					children: actions.map((action) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between px-3 py-2 text-sm",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: SHORTCUT_LABELS[action] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							type: "button",
							size: "sm",
							variant: capturing === action ? "default" : "outline",
							className: "font-mono min-w-[92px]",
							onClick: () => setCapturing(capturing === action ? null : action),
							children: capturing === action ? "Pressione..." : shortcuts[action] === "Escape" ? "Esc" : shortcuts[action]
						})]
					}, action))
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, {
					className: "flex-row justify-between sm:justify-between",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						type: "button",
						variant: "ghost",
						size: "sm",
						onClick: onReset,
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RotateCcw, { className: "h-3.5 w-3.5 mr-1.5" }), " Restaurar Padrões"]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						type: "button",
						onClick: handleClose,
						children: "Concluir"
					})]
				})
			]
		})
	});
}
var paymentMethodSchema = enumType([
	"dinheiro",
	"pix",
	"debito",
	"credito"
], { errorMap: () => ({ message: "Forma de pagamento inválida." }) });
objectType({
	items: arrayType(objectType({
		product_id: stringType().uuid("Produto inválido."),
		quantity: numberType().int().positive("Quantidade deve ser maior que zero.")
	})).min(1, "O carrinho está vazio."),
	payment: paymentMethodSchema,
	amountPaid: numberType().min(0, "Valor recebido inválido."),
	discount: numberType().min(0, "Desconto não pode ser negativo."),
	total: numberType().min(0, "Total inválido."),
	customerName: stringType().max(120).optional().default(""),
	customerAddress: stringType().max(200).optional().default(""),
	customerPhone: stringType().max(40).optional().default("")
}).refine((data) => data.payment !== "dinheiro" || data.amountPaid >= data.total, {
	message: "Valor recebido em dinheiro é menor que o total da venda.",
	path: ["amountPaid"]
});
objectType({
	saleId: stringType().uuid("Venda inválida."),
	mode: enumType(["integral", "parcial"]),
	reason: stringType().trim().min(3, "Informe o motivo do cancelamento/estorno (mínimo 3 caracteres)."),
	managerPin: stringType().trim().regex(/^\d{4,8}$/, "Digite um PIN numérico válido do gerente (4 a 8 dígitos)."),
	returnToStock: booleanType(),
	items: arrayType(objectType({
		sale_item_id: stringType().uuid(),
		quantity: numberType().int().positive()
	})).nullable()
}).refine((data) => data.mode === "integral" || data.items !== null && data.items.length > 0, {
	message: "Selecione pelo menos 1 item para o estorno parcial.",
	path: ["items"]
});
objectType({
	newPin: stringType().trim().regex(/^\d{4,8}$/, "O PIN do gerente deve ter entre 4 e 8 números."),
	email: stringType().trim().email("Informe um e-mail válido."),
	password: stringType().min(6, "Informe sua senha de acesso.")
});
function parseCurrencyInput(raw) {
	const normalized = Number(String(raw || "").replace(",", "."));
	return Number.isFinite(normalized) ? roundMoney(normalized) : 0;
}
function calculateCartTotals(cart, rawDiscount, method, rawPaid) {
	const subtotal = roundMoney(cart.reduce((acc, item) => acc + item.price * item.qty, 0));
	const parsedDiscount = parseCurrencyInput(rawDiscount);
	const discount = roundMoney(Math.min(Math.max(parsedDiscount, 0), subtotal));
	const total = roundMoney(subtotal - discount);
	const amountPaid = method === "dinheiro" ? parseCurrencyInput(rawPaid) : total;
	return {
		subtotal,
		discount,
		total,
		amountPaid,
		change: roundMoney(Math.max(amountPaid - total, 0))
	};
}
function addProductToCart(cart, product) {
	const existing = cart.find((item) => item.id === product.id);
	const nextQty = (existing?.qty ?? 0) + 1;
	if (nextQty > product.stock) throw new Error(`Estoque insuficiente: ${product.name} (${product.stock} un)`);
	if (existing) return cart.map((item) => item.id === product.id ? {
		...item,
		qty: nextQty
	} : item);
	return [...cart, {
		id: product.id,
		name: product.name,
		price: Number(product.price),
		qty: 1,
		stock: product.stock
	}];
}
function updateCartItemQty(cart, productId, nextQty) {
	return cart.flatMap((item) => {
		if (item.id !== productId) return [item];
		if (nextQty <= 0) return [];
		if (nextQty > item.stock) throw new Error(`Estoque insuficiente (${item.stock} un disponíveis)`);
		return [{
			...item,
			qty: nextQty
		}];
	});
}
function PDVPage() {
	const qc = useQueryClient();
	const { permissions, canSell, discountMode, maxDiscountPercent, hasPlanPro, hasPlanBusiness, fiscalIncluded, isLoading: loadingPerms } = usePermissions();
	const { data: products = [] } = useQuery(productsQuery);
	const { data: session, isLoading } = useQuery(openSessionQuery);
	const { data: extraBarcodes = [] } = useQuery({
		queryKey: ["product-barcodes"],
		queryFn: fetchAllProductBarcodes
	});
	const { data: allVariants = [] } = useQuery({
		queryKey: ["product-variants"],
		queryFn: fetchAllProductVariants
	});
	const { data: receiptSettingsData } = useQuery({
		queryKey: ["receipt-settings"],
		queryFn: fetchReceiptSettings
	});
	const receiptSettings = receiptSettingsData || {
		company_id: "",
		...DEFAULT_RECEIPT_SETTINGS
	};
	const { data: topSelling = [] } = useQuery({
		queryKey: ["top-selling-products"],
		queryFn: async () => {
			const { data, error } = await supabase.rpc("get_top_selling_products", { _limit: 12 });
			if (error) return [];
			return data || [];
		}
	});
	const { cart, setCart, suspendedSales, suspendCurrentSale, resumeSuspendedSale, deleteSuspendedSale, shortcuts, updateShortcut, resetShortcuts } = usePdvWorkspace();
	const [code, setCode] = (0, import_react.useState)("");
	const [selectedFilter, setSelectedFilter] = (0, import_react.useState)("all");
	const [editingQtyId, setEditingQtyId] = (0, import_react.useState)(null);
	const [editingQtyValue, setEditingQtyValue] = (0, import_react.useState)("");
	const [isFullscreen, setIsFullscreen] = (0, import_react.useState)(false);
	const [emitNfceOnSale, setEmitNfceOnSale] = (0, import_react.useState)(() => {
		try {
			return localStorage.getItem("nexapdv:emit-nfce-on-sale") === "true";
		} catch {
			return false;
		}
	});
	const [payOpen, setPayOpen] = (0, import_react.useState)(false);
	const [suspendedOpen, setSuspendedOpen] = (0, import_react.useState)(false);
	const [shortcutsOpen, setShortcutsOpen] = (0, import_react.useState)(false);
	const [receiptSettingsOpen, setReceiptSettingsOpen] = (0, import_react.useState)(false);
	const [weightProduct, setWeightProduct] = (0, import_react.useState)(null);
	const [variantProduct, setVariantProduct] = (0, import_react.useState)(null);
	const [activeReceipt, setActiveReceipt] = (0, import_react.useState)(null);
	const [previewOpen, setPreviewOpen] = (0, import_react.useState)(false);
	const [previewSettingsOverride, setPreviewSettingsOverride] = (0, import_react.useState)(null);
	const [lastPrintError, setLastPrintError] = (0, import_react.useState)(null);
	const [method, setMethod] = (0, import_react.useState)("dinheiro");
	const [paid, setPaid] = (0, import_react.useState)("");
	const [discount, setDiscount] = (0, import_react.useState)("");
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [customerName, setCustomerName] = (0, import_react.useState)("");
	const [customerAddress, setCustomerAddress] = (0, import_react.useState)("");
	const [customerPhone, setCustomerPhone] = (0, import_react.useState)("");
	const [idempotencyKey, setIdempotencyKey] = (0, import_react.useState)("");
	const scanRef = (0, import_react.useRef)(null);
	const discountRef = (0, import_react.useRef)(null);
	const submittingRef = (0, import_react.useRef)(false);
	const typedProducts = products;
	const active = (0, import_react.useMemo)(() => typedProducts.filter((p) => p.active), [typedProducts]);
	const categories = (0, import_react.useMemo)(() => {
		const set = /* @__PURE__ */ new Set();
		active.forEach((p) => {
			if (p.category) set.add(p.category);
		});
		return Array.from(set);
	}, [active]);
	const topIds = (0, import_react.useMemo)(() => new Set(topSelling.map((t) => t.product_id)), [topSelling]);
	const displayedProducts = (0, import_react.useMemo)(() => {
		const term = code.trim().toLowerCase();
		return active.filter((p) => {
			const hasExtraEan = extraBarcodes.some((b) => b.product_id === p.id && b.barcode.toLowerCase().includes(term));
			if (!(!term || p.name.toLowerCase().includes(term) || p.sku?.toLowerCase().includes(term) || p.barcode?.toLowerCase().includes(term) || p.category?.toLowerCase().includes(term) || hasExtraEan)) return false;
			if (selectedFilter === "favorites") return Boolean(p.is_favorite);
			if (selectedFilter === "top") return topIds.has(p.id);
			if (selectedFilter !== "all") return p.category === selectedFilter;
			return true;
		});
	}, [
		active,
		code,
		selectedFilter,
		topIds,
		extraBarcodes
	]);
	const matches = code.trim() && !/^\d+$/.test(code.trim()) ? active.filter((p) => p.name.toLowerCase().includes(code.toLowerCase()) || p.sku?.toLowerCase().includes(code.toLowerCase())).slice(0, 6) : [];
	const { subtotal, discount: disc, total } = (0, import_react.useMemo)(() => calculateCartTotals(cart, discountMode === "none" ? "0" : discount, method, paid), [
		cart,
		discount,
		discountMode,
		method,
		paid
	]);
	const maxAllowedDiscountReais = (0, import_react.useMemo)(() => {
		if (discountMode === "unlimited") return subtotal;
		if (discountMode === "none") return 0;
		return Number((subtotal * maxDiscountPercent / 100).toFixed(2));
	}, [
		subtotal,
		discountMode,
		maxDiscountPercent
	]);
	const exceedsDiscountLimit = disc > maxAllowedDiscountReais + .009;
	(0, import_react.useEffect)(() => {
		const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
		document.addEventListener("fullscreenchange", onFsChange);
		return () => document.removeEventListener("fullscreenchange", onFsChange);
	}, []);
	async function toggleFullscreen() {
		try {
			if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
			else await document.exitFullscreen();
		} catch {
			toast.error("Seu navegador bloqueou o modo tela cheia.");
		}
	}
	async function handleToggleFavorite(e, productId) {
		e.stopPropagation();
		try {
			await supabase.rpc("toggle_product_favorite", { _product_id: productId });
			qc.invalidateQueries({ queryKey: ["products"] });
		} catch (err) {
			toast.error(errMsg(err));
		}
	}
	function handleAddProduct(p) {
		if (allVariants.filter((v) => v.product_id === p.id).length > 0) {
			setVariantProduct(p);
			setCode("");
			return;
		}
		if (p.is_weighted) {
			setWeightProduct(p);
			setCode("");
			return;
		}
		try {
			setCart((c) => addProductToCart(c, p));
			setCode("");
			scanRef.current?.focus();
		} catch (e) {
			toast.error(errMsg(e));
		}
	}
	function handleConfirmWeighted(p, qty) {
		setCart((prev) => {
			if (prev.find((i) => i.id === p.id)) return prev.map((i) => i.id === p.id ? {
				...i,
				qty: Number((i.qty + qty).toFixed(3))
			} : i);
			return [...prev, {
				id: p.id,
				name: `${p.name} (${qty}${p.unit || "KG"})`,
				price: Number(p.price),
				qty,
				stock: Number(p.stock)
			}];
		});
		setWeightProduct(null);
		scanRef.current?.focus();
	}
	function handleSelectVariant(p, v) {
		const unitPrice = v.price != null ? Number(v.price) : Number(p.price);
		setCart((prev) => {
			if (prev.find((i) => i.id === p.id)) return prev.map((i) => i.id === p.id ? {
				...i,
				qty: i.qty + 1
			} : i);
			return [...prev, {
				id: p.id,
				name: `${p.name} — ${v.name}`,
				price: unitPrice,
				qty: 1,
				stock: Number(v.stock)
			}];
		});
		setVariantProduct(null);
		scanRef.current?.focus();
	}
	function handleScan(e) {
		e.preventDefault();
		const v = code.trim();
		if (!v) return;
		const variantMatch = allVariants.find((vr) => vr.barcode === v || vr.sku?.toLowerCase() === v.toLowerCase());
		if (variantMatch) {
			const parentProd = active.find((p) => p.id === variantMatch.product_id);
			if (parentProd) {
				handleSelectVariant(parentProd, variantMatch);
				setCode("");
				return;
			}
		}
		const extraEanMatch = extraBarcodes.find((eb) => eb.barcode === v);
		const found = active.find((x) => x.barcode === v || x.sku?.toLowerCase() === v.toLowerCase()) ?? (extraEanMatch ? active.find((x) => x.id === extraEanMatch.product_id) : void 0) ?? (matches.length === 1 ? matches[0] : void 0);
		if (found) handleAddProduct(found);
		else toast.error("Produto não encontrado");
	}
	function handleQtyChange(id, delta) {
		try {
			setCart((c) => updateCartItemQty(c, id, delta));
		} catch (e) {
			toast.error(errMsg(e));
		}
	}
	function commitManualQty(id, maxStock) {
		const parsed = Math.max(0, Number(editingQtyValue.replace(",", ".")) || 0);
		setEditingQtyId(null);
		if (parsed === 0) {
			setCart((c) => c.filter((x) => x.id !== id));
			return;
		}
		if (parsed > maxStock) {
			toast.error("Estoque insuficiente");
			return;
		}
		setCart((c) => c.map((x) => x.id === id ? {
			...x,
			qty: parsed
		} : x));
	}
	function handleSuspendSale() {
		if (!cart.length) return toast.error("O carrinho está vazio.");
		suspendCurrentSale({
			discount,
			customerName,
			customerPhone,
			customerAddress
		});
		setCart([]);
		setDiscount("");
		setCustomerName("");
		setCustomerPhone("");
		setCustomerAddress("");
		toast.success("Venda pausada com sucesso!");
	}
	function handleResumeSale(id) {
		const restored = resumeSuspendedSale(id);
		if (!restored) return;
		setCart(restored.cart);
		setDiscount(restored.discount);
		setCustomerName(restored.customerName);
		setCustomerPhone(restored.customerPhone);
		setCustomerAddress(restored.customerAddress);
		setSuspendedOpen(false);
		toast.success("Venda retomada no caixa!");
	}
	function openPaymentModal() {
		if (!canSell) return toast.error("Seu cargo não tem permissão para finalizar vendas.");
		if (!session) return toast.error("Abra o caixa antes de vender");
		if (!cart.length) return toast.error("Carrinho vazio");
		if (exceedsDiscountLimit) return toast.error(discountMode === "none" ? "Seu cargo não permite conceder descontos." : `Desconto excede o limite de ${maxDiscountPercent}% (${brl(maxAllowedDiscountReais)}).`);
		setIdempotencyKey(`sale-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
		setMethod("dinheiro");
		setPaid("");
		setPayOpen(true);
	}
	(0, import_react.useEffect)(() => {
		const onKey = (e) => {
			if (payOpen || suspendedOpen || shortcutsOpen || receiptSettingsOpen || previewOpen || weightProduct || variantProduct) return;
			if (e.key === shortcuts.focus_search) {
				e.preventDefault();
				scanRef.current?.focus();
			} else if (e.key === shortcuts.finish_sale || e.key === shortcuts.open_payment) {
				e.preventDefault();
				openPaymentModal();
			} else if (e.key === shortcuts.focus_discount) {
				e.preventDefault();
				if (discountMode !== "none") discountRef.current?.focus();
			} else if (e.key === shortcuts.suspend_sale) {
				e.preventDefault();
				if (hasPlanPro) handleSuspendSale();
				else toast.info("Vendas em espera estão disponíveis a partir do Plano Pro.");
			} else if (e.key === shortcuts.view_suspended || e.key === shortcuts.open_suspended) {
				e.preventDefault();
				if (hasPlanPro) setSuspendedOpen(true);
				else toast.info("Vendas em espera estão disponíveis a partir do Plano Pro.");
			} else if (e.key === shortcuts.clear_sale && cart.length && !e.ctrlKey) {
				if (e.target?.tagName === "INPUT") return;
				e.preventDefault();
				setCart([]);
			}
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, [
		cart,
		session,
		payOpen,
		suspendedOpen,
		shortcutsOpen,
		receiptSettingsOpen,
		previewOpen,
		weightProduct,
		variantProduct,
		shortcuts,
		exceedsDiscountLimit,
		discountMode,
		canSell
	]);
	async function handleConfirmAdvancedPayment(payload) {
		if (busy || submittingRef.current) return;
		if (!canSell) return void toast.error("Seu cargo não tem permissão para realizar vendas.");
		if (!session || !cart.length) return;
		if (exceedsDiscountLimit) return void toast.error("Desconto acima do permitido para seu cargo.");
		submittingRef.current = true;
		setBusy(true);
		try {
			const key = idempotencyKey || `sale-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
			const primaryPaymentLabel = payload.payments.length > 1 ? "multiplo" : payload.payments[0]?.method || "dinheiro";
			let saleId = "";
			let saleNumber = Math.floor(Date.now() / 1e3) % 1e5;
			let isOfflineSale = false;
			const saveSaleLocally = async () => {
				saleId = `offline-${(await enqueueOfflineSale({
					client_operation_id: crypto.randomUUID(),
					total: payload.grandTotal,
					discount: disc,
					surcharge: payload.surcharge,
					delivery_fee: payload.deliveryFee,
					service_fee: payload.serviceFee,
					payment_method: primaryPaymentLabel,
					payments: payload.payments,
					customer_name: customerName || null,
					notes: [
						customerName ? `Cliente: ${customerName}` : "",
						customerPhone ? `Tel: ${customerPhone}` : "",
						customerAddress ? `End: ${customerAddress}` : ""
					].filter(Boolean).join(" | "),
					items: cart.map((c) => ({
						product_id: c.id,
						name: c.name,
						quantity: c.qty,
						unit_price: c.price,
						subtotal: Number((c.qty * c.price).toFixed(2))
					}))
				})).clientOperationId}`;
				isOfflineSale = true;
			};
			if (!navigator.onLine) await saveSaleLocally();
			else try {
				const res = await checkoutSaleV2({
					items: cart.map((c) => ({
						id: c.id,
						qty: c.qty,
						price: c.price
					})),
					payments: payload.payments,
					discount: disc,
					surcharge: payload.surcharge,
					delivery_fee: payload.deliveryFee,
					service_fee: payload.serviceFee,
					split_people: payload.splitPeople,
					allow_partial: payload.allowPartial,
					idempotency_key: key,
					customer_name: customerName,
					customer_address: customerAddress,
					customer_phone: customerPhone
				});
				saleId = res.sale_id;
				saleNumber = Number(res.number || 1);
			} catch (netErr) {
				const msg = String(netErr?.message || "").toLowerCase();
				if (!navigator.onLine || msg.includes("failed to fetch") || msg.includes("network")) await saveSaleLocally();
				else throw netErr;
			}
			let permanentReceiptNum = saleNumber;
			if (!isOfflineSale && saleId) try {
				permanentReceiptNum = await allocateReceiptNumber(saleId);
			} catch {}
			const receiptPayload = {
				saleId,
				receiptNumber: permanentReceiptNum,
				createdAt: (/* @__PURE__ */ new Date()).toISOString(),
				items: cart.map((c) => ({
					name: c.name,
					qty: c.qty,
					price: c.price
				})),
				subtotal,
				discount: disc,
				surcharge: payload.surcharge,
				deliveryFee: payload.deliveryFee,
				serviceFee: payload.serviceFee,
				total: payload.grandTotal,
				method: primaryPaymentLabel,
				amountPaid: payload.totalPaid,
				change: payload.change,
				customerName,
				customerAddress,
				customerPhone,
				operatorName: permissions?.full_name || permissions?.email || void 0,
				isSecondCopy: false,
				copyNumber: 1
			};
			setPayOpen(false);
			setCart([]);
			setDiscount("");
			setPaid("");
			setCustomerName("");
			setCustomerAddress("");
			setCustomerPhone("");
			setIdempotencyKey("");
			if (!isOfflineSale) {
				qc.invalidateQueries({ queryKey: ["products"] });
				qc.invalidateQueries({ queryKey: ["sales"] });
				qc.invalidateQueries({ queryKey: ["session-summary"] });
				qc.invalidateQueries({ queryKey: ["top-selling-products"] });
				qc.invalidateQueries({ queryKey: ["receipt-settings"] });
			}
			let nfcePrinted = false;
			if (!isOfflineSale && emitNfceOnSale && hasPlanBusiness && fiscalIncluded && saleId) try {
				const companyId = await getCurrentCompanyId();
				if (companyId) {
					const fSettings = await getFiscalSettings(companyId);
					if (fSettings.fiscal_enabled) {
						const fiscalDoc = await issueFiscalFromSale({
							companyId,
							saleId,
							docModel: "65"
						});
						qc.invalidateQueries({ queryKey: ["fiscal-documents"] });
						toast.success(`NFC-e #${fiscalDoc.doc_number} autorizada!`);
						await printFiscalDanfe(fiscalDoc, fSettings);
						nfcePrinted = true;
					} else toast.warning("Venda salva, mas o Módulo Fiscal está desativado nas configurações.");
				}
			} catch (fErr) {
				toast.warning(`Venda salva, mas falha ao emitir NFC-e: ${errMsg(fErr)}`);
			}
			toast.success(isOfflineSale ? `Venda #${permanentReceiptNum} salva no modo OFFLINE! Será sincronizada quando a internet voltar.` : payload.remaining > .009 ? `Venda #${permanentReceiptNum} confirmada com saldo pendente de ${brl(payload.remaining)}!` : `Venda #${permanentReceiptNum} confirmada!`);
			setActiveReceipt(receiptPayload);
			setPreviewSettingsOverride(null);
			setLastPrintError(null);
			if (!nfcePrinted) if (receiptSettings.auto_print_on_sale) try {
				if (!isOfflineSale && saleId) await registerReceiptPrint(saleId);
				const printRes = await executeReceiptPrint(receiptPayload, receiptSettings);
				if (!printRes.ok) {
					setLastPrintError(printRes.error || "Erro na impressora.");
					setPreviewOpen(true);
					toast.warning("Venda salva, mas houve falha na impressão. Use o painel para reimprimir.");
				}
			} catch {
				setLastPrintError("Impressora indisponível no momento.");
				setPreviewOpen(true);
			}
			else setPreviewOpen(true);
		} catch (e) {
			toast.error(errMsg(e));
		} finally {
			submittingRef.current = false;
			setBusy(false);
		}
	}
	if (isLoading || loadingPerms) return null;
	if (!canSell) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "flex h-full flex-col items-center justify-center gap-3 text-center p-6",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Shield, { className: "h-12 w-12 text-destructive" }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
				className: "text-3xl font-bold uppercase",
				children: "Acesso Restrito ao PDV"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "text-muted-foreground max-w-md",
				children: [
					"Seu cargo atual (",
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						className: "font-semibold text-foreground",
						children: permissions?.role_name || "Restrito"
					}),
					") não possui permissão para operar o Frente de Caixa."
				]
			})
		]
	});
	if (!session) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "flex h-full flex-col items-center justify-center gap-4 text-center",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
				className: "text-3xl font-bold uppercase",
				children: "Caixa Fechado"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-muted-foreground",
				children: "Você precisa abrir o caixa antes de registrar vendas."
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
				asChild: true,
				size: "lg",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
					to: "/caixa",
					children: "Ir para Controle de Caixa"
				})
			})
		]
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "grid h-[calc(100vh-4rem)] gap-4 lg:grid-cols-[1fr_430px]",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col gap-3 overflow-hidden",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card px-3 py-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-1.5 flex-wrap",
							children: [hasPlanPro && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								type: "button",
								size: "sm",
								variant: "outline",
								onClick: handleSuspendSale,
								className: "h-8 text-xs",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CirclePause, { className: "h-3.5 w-3.5 mr-1 text-amber-400" }),
									"Pausar (",
									shortcuts.suspend_sale,
									")"
								]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								type: "button",
								size: "sm",
								variant: "outline",
								onClick: () => setSuspendedOpen(true),
								className: "h-8 text-xs",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CirclePlay, { className: "h-3.5 w-3.5 mr-1 text-emerald-400" }),
									"Em Espera (",
									suspendedSales.length,
									")"
								]
							})] }), activeReceipt && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								type: "button",
								size: "sm",
								variant: "secondary",
								onClick: () => setPreviewOpen(true),
								className: "h-8 text-xs",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Printer, { className: "h-3.5 w-3.5 mr-1 text-primary" }),
									"Último Cupom (#",
									String(activeReceipt.receiptNumber).padStart(6, "0"),
									")"
								]
							})]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-1.5",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
									type: "button",
									size: "sm",
									variant: "ghost",
									onClick: () => setReceiptSettingsOpen(true),
									className: "h-8 text-xs",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Printer, { className: "h-3.5 w-3.5 mr-1" }), "Cupom / Impressora"]
								}),
								hasPlanBusiness && fiscalIncluded && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
									type: "button",
									size: "sm",
									variant: emitNfceOnSale ? "default" : "ghost",
									onClick: () => setEmitNfceOnSale((prev) => {
										const next = !prev;
										try {
											localStorage.setItem("nexapdv:emit-nfce-on-sale", String(next));
										} catch {}
										return next;
									}),
									className: "h-8 text-xs",
									title: "Alternar emissão opcional de NFC-e ao finalizar a venda",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileCheckCorner, { className: "h-3.5 w-3.5 mr-1" }),
										"NFC-e: ",
										emitNfceOnSale ? "ON" : "OFF"
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
									type: "button",
									size: "sm",
									variant: "ghost",
									onClick: () => setShortcutsOpen(true),
									className: "h-8 text-xs",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Keyboard, { className: "h-3.5 w-3.5 mr-1" }), "Atalhos"]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
									type: "button",
									size: "sm",
									variant: "ghost",
									onClick: toggleFullscreen,
									className: "h-8 text-xs",
									children: [isFullscreen ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Minimize2, { className: "h-3.5 w-3.5 mr-1" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Maximize2, { className: "h-3.5 w-3.5 mr-1" }), isFullscreen ? "Sair Tela Cheia" : "Tela Cheia"]
								})
							]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
						onSubmit: handleScan,
						className: "relative",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ScanBarcode, { className: "absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								ref: scanRef,
								autoFocus: true,
								value: code,
								onChange: (e) => setCode(e.target.value),
								placeholder: `Código de barras, SKU ou nome (${shortcuts.focus_search})`,
								className: "h-14 pl-11 text-lg"
							}),
							matches.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "absolute z-20 mt-1 w-full rounded-lg border bg-popover p-1 shadow-xl",
								children: matches.map((m) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
									type: "button",
									onClick: () => handleAddProduct(m),
									className: "flex w-full items-center justify-between rounded-md px-3 py-2 text-left hover:bg-accent",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
										m.name,
										" ",
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "text-xs text-muted-foreground",
											children: [
												"(",
												m.stock,
												" ",
												m.unit || "UN",
												")"
											]
										})
									] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "font-semibold text-primary",
										children: brl(m.price)
									})]
								}, m.id))
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-1.5 overflow-x-auto pb-1 shrink-0",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								size: "sm",
								variant: selectedFilter === "all" ? "default" : "outline",
								onClick: () => setSelectedFilter("all"),
								className: "h-8 text-xs shrink-0",
								children: [
									"Todos (",
									active.length,
									")"
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								size: "sm",
								variant: selectedFilter === "favorites" ? "default" : "outline",
								onClick: () => setSelectedFilter("favorites"),
								className: "h-8 text-xs shrink-0",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Star, { className: "h-3.5 w-3.5 mr-1 text-amber-400" }), "Favoritos"]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								size: "sm",
								variant: selectedFilter === "top" ? "default" : "outline",
								onClick: () => setSelectedFilter("top"),
								className: "h-8 text-xs shrink-0",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Flame, { className: "h-3.5 w-3.5 mr-1 text-orange-400" }), "Mais Vendidos"]
							}),
							categories.map((cat) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								size: "sm",
								variant: selectedFilter === cat ? "default" : "outline",
								onClick: () => setSelectedFilter(cat),
								className: "h-8 text-xs shrink-0",
								children: cat
							}, cat))
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "grid flex-1 grid-cols-2 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-3 xl:grid-cols-4 content-start",
						children: displayedProducts.map((p) => {
							const varCount = allVariants.filter((v) => v.product_id === p.id).length;
							return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								role: "button",
								tabIndex: 0,
								onClick: () => p.stock > 0 && handleAddProduct(p),
								onKeyDown: (e) => {
									if (e.key === "Enter" && p.stock > 0) handleAddProduct(p);
								},
								className: `relative flex flex-col justify-between rounded-xl border bg-card p-3.5 text-left transition cursor-pointer ${p.stock <= 0 ? "opacity-40 pointer-events-none" : "hover:border-primary"}`,
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex items-start justify-between gap-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex flex-wrap gap-1",
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
													variant: "secondary",
													className: "text-[10px]",
													children: p.category
												}),
												p.is_weighted && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
													variant: "outline",
													className: "text-[10px] px-1",
													children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Scale, { className: "h-2.5 w-2.5 mr-0.5" }), p.unit || "KG"]
												}),
												varCount > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
													variant: "outline",
													className: "text-[10px] px-1",
													children: [varCount, " var."]
												})
											]
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
											type: "button",
											onClick: (e) => handleToggleFavorite(e, p.id),
											title: p.is_favorite ? "Remover dos favoritos" : "Marcar como favorito",
											className: "p-1 rounded hover:bg-muted transition-colors",
											children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Star, { className: `h-4 w-4 ${p.is_favorite ? "fill-amber-400 text-amber-400" : "text-muted-foreground"}` })
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "my-2 line-clamp-2 font-semibold leading-tight",
										children: p.name
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex items-baseline justify-between",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "font-display text-lg font-bold text-primary",
											children: [brl(p.price), p.is_weighted ? `/${p.unit || "KG"}` : ""]
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
											className: "text-xs text-muted-foreground",
											children: ["Est: ", p.stock]
										})]
									})
								]
							}, p.id);
						})
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-col rounded-xl border bg-card p-4 overflow-hidden",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between border-b pb-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-xl font-bold uppercase",
							children: "Cupom Atual"
						}), cart.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							variant: "ghost",
							size: "sm",
							onClick: () => setCart([]),
							children: [
								"Limpar (",
								shortcuts.clear_sale || "ESC",
								")"
							]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex-1 space-y-2 overflow-y-auto py-3",
						children: [!cart.length && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "py-12 text-center text-sm text-muted-foreground",
							children: "Bipe ou clique em um produto"
						}), cart.map((c) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2 rounded-lg bg-muted/40 p-2.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "min-w-0 flex-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "truncate text-sm font-medium",
									children: c.name
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "text-xs text-muted-foreground",
									children: [brl(c.price), " un."]
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center gap-1",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
										size: "icon",
										variant: "outline",
										className: "h-7 w-7",
										onClick: () => handleQtyChange(c.id, -1),
										children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Minus, { className: "h-3 w-3" })
									}),
									editingQtyId === c.id ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										autoFocus: true,
										inputMode: "decimal",
										value: editingQtyValue,
										onChange: (e) => setEditingQtyValue(e.target.value),
										onBlur: () => commitManualQty(c.id, c.stock),
										onKeyDown: (e) => {
											if (e.key === "Enter") commitManualQty(c.id, c.stock);
											if (e.key === "Escape") setEditingQtyId(null);
										},
										className: "h-7 w-14 text-center text-xs px-1 font-bold"
									}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
										type: "button",
										title: "Clique para digitar a quantidade",
										onClick: () => {
											setEditingQtyId(c.id);
											setEditingQtyValue(String(c.qty));
										},
										className: "w-10 text-center text-sm font-bold hover:text-primary hover:underline cursor-pointer",
										children: c.qty
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
										size: "icon",
										variant: "outline",
										className: "h-7 w-7",
										onClick: () => handleQtyChange(c.id, 1),
										children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "h-3 w-3" })
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
										size: "icon",
										variant: "ghost",
										className: "h-7 w-7 text-destructive",
										onClick: () => setCart((x) => x.filter((i) => i.id !== c.id)),
										children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, { className: "h-3.5 w-3.5" })
									})
								]
							})]
						}, c.id))]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "space-y-2.5 border-t pt-3",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex justify-between text-sm",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "text-muted-foreground",
									children: "Subtotal"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: brl(subtotal) })]
							}),
							discountMode !== "none" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center justify-between gap-2 text-sm",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: "text-muted-foreground",
										children: [
											"Desconto R$ (",
											shortcuts.focus_discount,
											")",
											discountMode === "limited" && ` · Máx ${maxDiscountPercent}%`
										]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										ref: discountRef,
										inputMode: "decimal",
										value: discount,
										onChange: (e) => setDiscount(e.target.value),
										placeholder: "0,00",
										className: `h-8 w-28 text-right ${exceedsDiscountLimit ? "border-destructive text-destructive" : ""}`
									})]
								}), exceedsDiscountLimit && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
									className: "text-[11px] text-destructive text-right",
									children: [
										"Limite do seu cargo: ",
										brl(maxAllowedDiscountReais),
										" (",
										maxDiscountPercent,
										"%)"
									]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex justify-between text-2xl font-bold",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Total" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "font-display text-primary",
									children: brl(total)
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								size: "lg",
								className: "h-14 w-full text-lg font-bold",
								disabled: !cart.length || exceedsDiscountLimit,
								onClick: openPaymentModal,
								children: [
									"Finalizar (",
									shortcuts.finish_sale || "F12",
									")"
								]
							})
						]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(PaymentModal, {
				open: payOpen,
				onOpenChange: setPayOpen,
				subtotal,
				discount: disc,
				busy,
				customerName,
				onCustomerNameChange: setCustomerName,
				customerAddress,
				onCustomerAddressChange: setCustomerAddress,
				customerPhone,
				onCustomerPhoneChange: setCustomerPhone,
				onConfirm: handleConfirmAdvancedPayment
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(SuspendedSalesModal, {
				open: suspendedOpen,
				onOpenChange: setSuspendedOpen,
				sales: suspendedSales,
				onResume: handleResumeSale,
				onDelete: deleteSuspendedSale
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShortcutsModal, {
				open: shortcutsOpen,
				onOpenChange: setShortcutsOpen,
				shortcuts,
				onUpdate: updateShortcut,
				onReset: resetShortcuts
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(WeightPromptModal, {
				product: weightProduct,
				onClose: () => setWeightProduct(null),
				onConfirm: handleConfirmWeighted
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(VariantSelectorModal, {
				product: variantProduct,
				variants: variantProduct ? allVariants.filter((v) => v.product_id === variantProduct.id) : [],
				onClose: () => setVariantProduct(null),
				onSelect: handleSelectVariant
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ReceiptSettingsModal, {
				open: receiptSettingsOpen,
				onOpenChange: setReceiptSettingsOpen,
				onOpenSamplePreview: (draftSettings) => {
					setPreviewSettingsOverride(draftSettings);
					setActiveReceipt({
						receiptNumber: draftSettings.next_receipt_number || 1,
						createdAt: (/* @__PURE__ */ new Date()).toISOString(),
						items: [{
							name: "Produto A",
							qty: 2,
							price: 6
						}, {
							name: "Produto B",
							qty: 1,
							price: 8
						}],
						subtotal: 20,
						total: 20,
						method: "pix"
					});
					setPreviewOpen(true);
				}
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ReceiptPreviewModal, {
				open: previewOpen,
				onOpenChange: setPreviewOpen,
				data: activeReceipt,
				settings: previewSettingsOverride || receiptSettings,
				printError: lastPrintError,
				onPrinted: (newCopyCount) => {
					setLastPrintError(null);
					if (activeReceipt) setActiveReceipt({
						...activeReceipt,
						copyNumber: newCopyCount,
						isSecondCopy: newCopyCount > 1
					});
				}
			})
		]
	});
}
//#endregion
export { PDVPage as component };
