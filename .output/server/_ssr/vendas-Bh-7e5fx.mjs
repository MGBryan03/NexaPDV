import { r as __toESM } from "../_runtime.mjs";
import { i as supabase, r as getCurrentCompanyId } from "./client-CXoBwr5G.mjs";
import { i as errMsg, n as brl, r as dateTime, t as PAYMENT_LABEL } from "./format-DnxzoqY8.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { t as Input } from "./input-DUWl3pXP.mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { Gt as CircleX, H as Printer, N as Search, Nt as Eye, Ot as FilePlusCorner, jt as FileCheckCorner } from "../_libs/lucide-react.mjs";
import { n as useQuery, r as useQueryClient } from "../_libs/tanstack__react-query.mjs";
import { t as usePermissions } from "./usePermissions-DnnZZPza.mjs";
import { t as Badge } from "./badge-D38b0D5K.mjs";
import { a as DialogHeader, i as DialogFooter, n as DialogContent, o as DialogTitle, t as Dialog } from "./dialog-BPffzP9G.mjs";
import { a as issueFiscalFromSale, c as printFiscalDanfe, o as listFiscalDocuments, r as getFiscalSettings } from "./fiscal.service-C0bHDqA6.mjs";
import { r as fetchReceiptSettings, t as DEFAULT_RECEIPT_SETTINGS } from "./receipt.repository-D1yT2eeB.mjs";
import { t as ReceiptPreviewModal } from "./ReceiptPreviewModal-B-IZbPQE.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/vendas-Bh-7e5fx.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function VendasPage() {
	const qc = useQueryClient();
	const { cancelSaleMode, hasPlanBusiness, fiscalIncluded } = usePermissions();
	const canCancelSales = cancelSaleMode !== "none";
	const { data: sales = [], isLoading } = useQuery({
		queryKey: ["sales"],
		queryFn: async () => {
			const companyId = await getCurrentCompanyId();
			if (!companyId) return [];
			const { data, error } = await supabase.from("sales").select("*, sale_items(*)").eq("company_id", companyId).order("created_at", { ascending: false }).limit(200);
			if (error) throw error;
			return data || [];
		}
	});
	const { data: receiptSettingsData } = useQuery({
		queryKey: ["receipt-settings"],
		queryFn: fetchReceiptSettings
	});
	const receiptSettings = receiptSettingsData || {
		company_id: "",
		...DEFAULT_RECEIPT_SETTINGS
	};
	const [fiscalBusyId, setFiscalBusyId] = (0, import_react.useState)(null);
	const { data: fiscalDocs = [] } = useQuery({
		queryKey: ["fiscal-documents"],
		queryFn: async () => {
			const companyId = await getCurrentCompanyId();
			if (!companyId) return [];
			return listFiscalDocuments(companyId);
		}
	});
	const fiscalBySaleId = (0, import_react.useMemo)(() => {
		const map = /* @__PURE__ */ new Map();
		fiscalDocs.forEach((d) => {
			if (d.sale_id && d.status === "authorized") map.set(d.sale_id, d);
		});
		return map;
	}, [fiscalDocs]);
	async function handleSaleFiscalAction(s) {
		if (!hasPlanBusiness || !fiscalIncluded) return toast.error("Emissão de NFC-e disponível a partir do Plano Business com Módulo Fiscal.");
		setFiscalBusyId(s.id);
		try {
			const companyId = await getCurrentCompanyId();
			if (!companyId) throw new Error("Empresa não identificada.");
			const settings = await getFiscalSettings(companyId);
			if (!settings.fiscal_enabled) return toast.error("Ative o Módulo Fiscal antes de emitir NFC-e.");
			const existing = fiscalBySaleId.get(s.id);
			const doc = existing || await issueFiscalFromSale({
				companyId,
				saleId: s.id,
				docModel: "65"
			});
			qc.invalidateQueries({ queryKey: ["fiscal-documents"] });
			if (!existing) toast.success(`NFC-e #${doc.doc_number} autorizada com sucesso!`);
			await printFiscalDanfe(doc, settings);
		} catch (e) {
			toast.error(errMsg(e));
		} finally {
			setFiscalBusyId(null);
		}
	}
	const [q, setQ] = (0, import_react.useState)("");
	const [status, setStatus] = (0, import_react.useState)("all");
	const [cancelTarget, setCancelTarget] = (0, import_react.useState)(null);
	const [reason, setReason] = (0, import_react.useState)("");
	const [busy, setBusy] = (0, import_react.useState)(false);
	const [previewSale, setPreviewSale] = (0, import_react.useState)(null);
	const [previewOpen, setPreviewOpen] = (0, import_react.useState)(false);
	const filtered = (0, import_react.useMemo)(() => sales.filter((s) => {
		if (status !== "all" && s.status !== status) return false;
		const term = q.trim().toLowerCase();
		if (!term) return true;
		const itemsList = Array.isArray(s.sale_items) ? s.sale_items : [];
		return String(s.number ?? "").includes(term) || String(s.receipt_number ?? "").includes(term) || (s.customer_name || "").toLowerCase().includes(term) || itemsList.some((i) => (i.product_name || "").toLowerCase().includes(term));
	}), [
		sales,
		q,
		status
	]);
	function openSaleReceiptPreview(s) {
		const receiptNum = Number(s.receipt_number || s.number || 1);
		const copyCount = Math.max(1, Number(s.print_count || 1));
		const itemsList = Array.isArray(s.sale_items) ? s.sale_items : [];
		setPreviewSale({
			saleId: s.id,
			receiptNumber: receiptNum,
			createdAt: s.created_at,
			items: itemsList.map((it) => ({
				name: it.product_name || "Produto",
				qty: Number(it.quantity || 1),
				price: Number(it.unit_price || 0)
			})),
			subtotal: Number(s.subtotal || 0),
			discount: Number(s.discount || 0),
			surcharge: Number(s.surcharge || 0),
			deliveryFee: Number(s.delivery_fee || 0),
			serviceFee: Number(s.service_fee || 0),
			total: Number(s.total || 0),
			method: s.payment_method || "dinheiro",
			amountPaid: Number(s.amount_paid || s.total || 0),
			change: Number(s.change_amount || 0),
			customerName: s.customer_name || void 0,
			customerAddress: s.customer_address || void 0,
			customerPhone: s.customer_phone || void 0,
			isSecondCopy: true,
			copyNumber: copyCount + 1
		});
		setPreviewOpen(true);
	}
	async function handleCancel() {
		if (!canCancelSales) return toast.error("Seu cargo não tem permissão para cancelar vendas.");
		if (!cancelTarget) return;
		if (!reason.trim()) return toast.error("Informe o motivo do cancelamento");
		setBusy(true);
		try {
			const { error } = await supabase.rpc("cancel_sale", {
				_sale_id: cancelTarget.id,
				_reason: reason.trim()
			});
			if (error) throw error;
			qc.invalidateQueries({ queryKey: ["sales"] });
			qc.invalidateQueries({ queryKey: ["products"] });
			qc.invalidateQueries({ queryKey: ["session-summary"] });
			toast.success(`Venda #${cancelTarget.number} cancelada e estoque estornado!`);
			setCancelTarget(null);
			setReason("");
		} catch (e) {
			toast.error(errMsg(e));
		} finally {
			setBusy(false);
		}
	}
	if (isLoading) return null;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-4",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center justify-between gap-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "text-3xl font-bold uppercase",
					children: "Histórico de Vendas"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-sm text-muted-foreground",
					children: "Consulte vendas, emita 2ª via identificada, salve PDF ou faça estorno de estoque."
				})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "relative w-64",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Search, { className: "absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							value: q,
							onChange: (e) => setQ(e.target.value),
							placeholder: "Nº venda, cupom, cliente ou item...",
							className: "pl-9"
						})]
					}), [
						"all",
						"completed",
						"cancelled"
					].map((st) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						size: "sm",
						variant: status === st ? "default" : "outline",
						onClick: () => setStatus(st),
						children: st === "all" ? "Todas" : st === "completed" ? "Concluídas" : "Canceladas"
					}, st))]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "overflow-x-auto rounded-xl border bg-card",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
					className: "w-full text-sm",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
						className: "border-b text-left text-muted-foreground",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "p-3",
								children: "Venda / Cupom"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "Data / Hora" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "Cliente / Itens" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "Pagamento" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "text-right",
								children: "Total"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "text-center",
								children: "Status"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "text-right p-3",
								children: "Ações"
							})
						] })
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tbody", { children: [filtered.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
						colSpan: 7,
						className: "p-8 text-center text-muted-foreground",
						children: "Nenhuma venda encontrada."
					}) }), filtered.map((s) => {
						const itemsList = Array.isArray(s.sale_items) ? s.sale_items : [];
						const receiptCode = String(s.receipt_number || s.number || 1).padStart(6, "0");
						const itemsCount = itemsList.reduce((acc, it) => acc + Number(it?.quantity || 0), 0);
						const methodKey = String(s.payment_method || "dinheiro");
						return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
							className: "border-b last:border-0 hover:bg-muted/20",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
									className: "p-3",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "font-bold",
										children: ["Venda #", s.number ?? 1]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-xs font-mono text-muted-foreground",
										children: ["Cupom #", receiptCode]
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "text-xs",
									children: s.created_at ? dateTime(s.created_at) : "—"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "font-medium",
									children: s.customer_name || "Consumidor Final"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "text-xs text-muted-foreground truncate max-w-xs",
									children: [
										itemsCount,
										" ",
										itemsCount === 1 ? "item" : "itens",
										itemsList.length > 0 ? ` · ${itemsList.map((i) => i?.product_name || "Produto").join(", ")}` : ""
									]
								})] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
									variant: "outline",
									children: PAYMENT_LABEL[methodKey] || methodKey
								}) }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "text-right font-mono font-bold text-primary",
									children: brl(Number(s.total || 0))
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "text-center",
									children: s.status === "completed" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
										className: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
										children: "Concluída"
									}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
										variant: "destructive",
										children: "Cancelada"
									})
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "p-3 text-right",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "inline-flex items-center gap-1.5",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
												size: "sm",
												variant: "outline",
												onClick: () => openSaleReceiptPreview(s),
												title: "Pré-visualizar, salvar PDF ou imprimir 2ª via",
												children: [
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Eye, { className: "h-3.5 w-3.5 mr-1" }),
													/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Printer, { className: "h-3.5 w-3.5 mr-1" }),
													"2ª Via / PDF"
												]
											}),
											s.status === "completed" && hasPlanBusiness && fiscalIncluded && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
												size: "sm",
												variant: fiscalBySaleId.has(s.id) ? "secondary" : "outline",
												disabled: fiscalBusyId === s.id,
												onClick: () => handleSaleFiscalAction(s),
												title: fiscalBySaleId.has(s.id) ? "Imprimir DANFE NFC-e já autorizado" : "Emitir NFC-e opcional para esta venda",
												children: fiscalBySaleId.has(s.id) ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileCheckCorner, { className: "h-3.5 w-3.5 mr-1 text-emerald-400" }), "DANFE NFC-e"] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FilePlusCorner, { className: "h-3.5 w-3.5 mr-1 text-amber-400" }), "Emitir NFC-e"] })
											}),
											s.status === "completed" && canCancelSales && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
												size: "sm",
												variant: "ghost",
												className: "text-destructive hover:text-destructive",
												onClick: () => setCancelTarget(s),
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleX, { className: "h-4 w-4 mr-1" }), "Cancelar"]
											})
										]
									})
								})
							]
						}, s.id);
					})] })]
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
				open: Boolean(cancelTarget),
				onOpenChange: (o) => {
					if (!o) setCancelTarget(null);
				},
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
					className: "max-w-md",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogTitle, {
							className: "uppercase",
							children: ["Cancelar Venda #", cancelTarget?.number]
						}) }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-sm text-muted-foreground",
								children: "O estoque dos itens será estornado automaticamente e o valor será abatido do caixa."
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								placeholder: "Motivo obrigatório do cancelamento...",
								value: reason,
								onChange: (e) => setReason(e.target.value)
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							type: "button",
							variant: "outline",
							onClick: () => setCancelTarget(null),
							children: "Voltar"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							type: "button",
							variant: "destructive",
							disabled: busy,
							onClick: handleCancel,
							children: "Confirmar Cancelamento"
						})] })
					]
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ReceiptPreviewModal, {
				open: previewOpen,
				onOpenChange: setPreviewOpen,
				data: previewSale,
				settings: receiptSettings,
				onPrinted: (newCopyCount) => {
					qc.invalidateQueries({ queryKey: ["sales"] });
					if (previewSale) setPreviewSale({
						...previewSale,
						isSecondCopy: true,
						copyNumber: newCopyCount
					});
				}
			})
		]
	});
}
//#endregion
export { VendasPage as component };
