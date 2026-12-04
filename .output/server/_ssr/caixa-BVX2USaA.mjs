import { r as __toESM } from "../_runtime.mjs";
import { i as supabase, r as getCurrentCompanyId } from "./client-CXoBwr5G.mjs";
import { a as paymentLabel, i as errMsg, n as brl, r as dateTime } from "./format-DnxzoqY8.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { t as Input } from "./input-DUWl3pXP.mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { D as Shield, H as Printer, Jt as CircleCheck, Pt as EyeOff, W as Plus, Xt as CircleArrowUp, Zt as CircleArrowDown, m as TriangleAlert, tt as Monitor, vt as History } from "../_libs/lucide-react.mjs";
import { i as sessionSummary, n as openSessionQuery } from "./data-8PVaU79h.mjs";
import { n as useQuery, r as useQueryClient } from "../_libs/tanstack__react-query.mjs";
import { t as usePermissions } from "./usePermissions-DnnZZPza.mjs";
import { t as Badge } from "./badge-D38b0D5K.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/caixa-BVX2USaA.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var Row = ({ l, r, bold }) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
	style: {
		display: "flex",
		justifyContent: "space-between",
		fontWeight: bold ? 700 : 400,
		margin: "2px 0"
	},
	children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: l }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: r })]
});
var Hr = () => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { style: {
	borderTop: "1px dashed #000",
	margin: "6px 0"
} });
function Receipt$1({ data }) {
	if (!data) return null;
	const { data: company } = useQuery({
		queryKey: ["current-company-receipt"],
		queryFn: async () => {
			const { data: { session } } = await supabase.auth.getSession();
			if (!session?.user) return null;
			const { data: profile } = await supabase.from("user_profiles").select("company_id").eq("id", session.user.id).maybeSingle();
			if (!profile?.company_id) return null;
			const { data: comp } = await supabase.from("companies").select("name").eq("id", profile.company_id).maybeSingle();
			return comp;
		}
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "receipt-print",
		style: {
			color: "#000",
			fontFamily: "monospace",
			fontSize: "11px",
			width: "100%",
			maxWidth: "54mm",
			paddingLeft: "14px",
			paddingRight: "4px",
			boxSizing: "border-box"
		},
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				style: {
					textAlign: "center",
					fontWeight: 700,
					fontSize: "13px",
					textTransform: "uppercase",
					letterSpacing: "0.5px"
				},
				children: company?.name || "NEXAPDV"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				style: {
					display: "flex",
					justifyContent: "center",
					alignItems: "center",
					gap: "4px",
					fontSize: "10px",
					margin: "3px 0 2px 0"
				},
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "📞" }),
					" ",
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "4181-8377" })
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				style: {
					display: "flex",
					justifyContent: "center",
					alignItems: "center",
					gap: "4px",
					fontSize: "10px",
					margin: "2px 0 4px 0"
				},
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "❖" }),
					" ",
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						style: { fontWeight: 700 },
						children: "Pix:"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "98580-9651" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
						style: { marginLeft: "2px" },
						children: "💬"
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				style: {
					textAlign: "center",
					fontSize: "10px",
					textTransform: "uppercase"
				},
				children: "RUA FLORA RICA, 63"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				style: {
					textAlign: "center",
					fontSize: "10px",
					textTransform: "uppercase",
					fontWeight: 700,
					margin: "1px 0 3px 0"
				},
				children: "ARISTON / CARAPICUIBA"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				style: {
					textAlign: "center",
					fontSize: "9px",
					color: "#333"
				},
				children: "Cupom não fiscal"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				style: {
					textAlign: "center",
					fontSize: "10px"
				},
				children: dateTime(data.created_at)
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				style: {
					textAlign: "center",
					fontSize: "10px",
					fontWeight: 700
				},
				children: ["Venda #", data.number]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Hr, {}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				style: {
					fontSize: "10px",
					lineHeight: "1.4"
				},
				children: [
					data.customer_name && data.customer_name.trim() !== "" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: "Cliente:" }),
						" ",
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							style: { textTransform: "uppercase" },
							children: data.customer_name
						})
					] }),
					data.customer_address && data.customer_address.trim() !== "" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: "Endereço:" }),
						" ",
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
							style: { textTransform: "uppercase" },
							children: data.customer_address
						})
					] }),
					data.customer_phone && data.customer_phone.trim() !== "" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: "Tel/Cel:" }),
						" ",
						data.customer_phone
					] })
				]
			}),
			(data.customer_name?.trim() || data.customer_address?.trim() || data.customer_phone?.trim()) && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Hr, {}),
			data.items.map((it, i) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				style: {
					fontSize: "10px",
					margin: "5px 0"
				},
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					style: {
						textTransform: "uppercase",
						fontWeight: 700
					},
					children: it.name
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Row, {
					l: `  ${it.qty} x ${brl(it.unit)}`,
					r: brl(it.total)
				})]
			}, i)),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Hr, {}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Row, {
				l: "Subtotal",
				r: brl(data.subtotal)
			}),
			data.discount > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Row, {
				l: "Desconto",
				r: `-${brl(data.discount)}`
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Row, {
				l: "TOTAL",
				r: brl(data.total),
				bold: true
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Hr, {}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Row, {
				l: "Pagamento",
				r: paymentLabel[data.payment] ?? data.payment
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Row, {
				l: "Valor pago",
				r: brl(data.paid)
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Row, {
				l: "Troco",
				r: brl(data.change)
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Hr, {}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				style: {
					textAlign: "center",
					fontSize: "11px",
					fontWeight: 700,
					margin: "4px 0 2px 0"
				},
				children: "Obrigado e volte sempre!"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				style: {
					textAlign: "center",
					fontSize: "9px",
					color: "#444"
				},
				children: "Documento sem valor fiscal"
			})
		]
	});
}
async function fetchCashRegisters() {
	const { data, error } = await supabase.rpc("get_company_cash_registers");
	if (error) throw error;
	return data || [];
}
async function createCashRegister(params) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const { error } = await supabase.from("cash_registers").insert({
		company_id: companyId,
		name: params.name.trim(),
		terminal_code: params.terminal_code.trim().toUpperCase(),
		active: true
	});
	if (error) throw error;
}
async function fetchAllOpenSessions() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) return [];
	const { data, error } = await supabase.from("cash_sessions").select("*").eq("company_id", companyId).eq("status", "open").order("opened_at", { ascending: false });
	if (error) throw error;
	return data || [];
}
async function fetchSessionHistory(limit = 80) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) return [];
	const { data, error } = await supabase.from("cash_sessions").select("*").eq("company_id", companyId).order("opened_at", { ascending: false }).limit(limit);
	if (error) throw error;
	return data || [];
}
async function openCashSessionPro(params) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	if (params.register_id) {
		const { data: inUse } = await supabase.from("cash_sessions").select("id").eq("company_id", companyId).eq("register_id", params.register_id).eq("status", "open").maybeSingle();
		if (inUse) throw new Error(`O terminal "${params.terminal_name}" já possui um caixa aberto.`);
	}
	const { error } = await supabase.from("cash_sessions").insert({
		company_id: companyId,
		user_id: params.user_id,
		register_id: params.register_id,
		terminal_name: params.terminal_name,
		shift_label: params.shift_label,
		blind_closing: params.blind_closing,
		opening_amount: params.opening_amount,
		status: "open"
	});
	if (error) throw error;
}
async function closeCashSessionPro(params) {
	const { error } = await supabase.from("cash_sessions").update({
		closed_at: (/* @__PURE__ */ new Date()).toISOString(),
		status: "closed",
		counted_amount: params.counted_amount,
		expected_amount: params.expected_amount,
		difference_amount: params.difference_amount,
		difference_justification: params.difference_justification
	}).eq("id", params.session_id);
	if (error) throw error;
}
async function reviewCashSessionByManager(session_id, notes) {
	const { error } = await supabase.rpc("review_cash_session", {
		_session_id: session_id,
		_notes: notes || ""
	});
	if (error) throw error;
}
async function fetchAllCompanyMovements(limit = 100) {
	const companyId = await getCurrentCompanyId();
	if (!companyId) return [];
	const { data, error } = await supabase.from("cash_movements").select("*, cash_sessions!inner(company_id)").eq("cash_sessions.company_id", companyId).order("created_at", { ascending: false }).limit(limit);
	if (error) throw error;
	return data || [];
}
function buildMovementReceipt(params) {
	return {
		title: params.kind === "sangria" ? "COMPROVANTE DE SANGRIA" : "COMPROVANTE DE SUPRIMENTO",
		number: Date.now() % 1e5,
		date: (/* @__PURE__ */ new Date()).toLocaleString("pt-BR"),
		items: [{
			name: `${params.kind === "sangria" ? "Retirada de Caixa" : "Reforço de Gaveta"} (${params.terminalName} · ${params.shiftLabel})`,
			qty: 1,
			price: params.amount
		}],
		subtotal: params.amount,
		discount: 0,
		total: params.amount,
		payment: "Dinheiro",
		amountPaid: params.amount,
		change: 0,
		customerName: `Operador: ${params.operatorName}`,
		customerAddress: params.reason ? `Motivo: ${params.reason}` : "Sem observação"
	};
}
function buildDailyClosureSummary(sessions, targetDateISO) {
	const daySessions = sessions.filter((s) => s.opened_at.slice(0, 10) === targetDateISO);
	const closed = daySessions.filter((s) => s.status === "closed");
	const totalOpening = daySessions.reduce((a, b) => a + Number(b.opening_amount || 0), 0);
	const totalExpected = closed.reduce((a, b) => a + Number(b.expected_amount || 0), 0);
	const totalCounted = closed.reduce((a, b) => a + Number(b.counted_amount || 0), 0);
	const totalDiff = closed.reduce((a, b) => a + Number(b.difference_amount || 0), 0);
	return {
		totalSessions: daySessions.length,
		openSessions: daySessions.filter((s) => s.status === "open").length,
		closedSessions: closed.length,
		totalOpening,
		totalExpected,
		totalCounted,
		totalDiff
	};
}
var num = (s) => Number(s.replace(",", ".")) || 0;
function CaixaProfissionalPage() {
	const qc = useQueryClient();
	const { permissions, canSell, closeCashMode, canViewProfits, isLoading: loadingPerms } = usePermissions();
	const { data: sessionRaw, isLoading } = useQuery(openSessionQuery);
	const session = sessionRaw;
	const { data: registers = [] } = useQuery({
		queryKey: ["cash-registers"],
		queryFn: fetchCashRegisters
	});
	const { data: allOpenSessions = [] } = useQuery({
		queryKey: ["all-open-sessions"],
		queryFn: fetchAllOpenSessions
	});
	const { data: sessionHistory = [] } = useQuery({
		queryKey: ["cash-session-history"],
		queryFn: () => fetchSessionHistory(100)
	});
	const { data: allMovements = [] } = useQuery({
		queryKey: ["cash-all-movements"],
		queryFn: () => fetchAllCompanyMovements(100)
	});
	const { data: sum } = useQuery({
		queryKey: ["session-summary", session?.id],
		enabled: !!session,
		queryFn: () => sessionSummary(session.id, Number(session.opening_amount))
	});
	const [activeTab, setActiveTab] = (0, import_react.useState)("operacao");
	const [opening, setOpening] = (0, import_react.useState)("");
	const [selectedRegisterId, setSelectedRegisterId] = (0, import_react.useState)("");
	const [shiftLabel, setShiftLabel] = (0, import_react.useState)("Integral");
	const [blindClosing, setBlindClosing] = (0, import_react.useState)(true);
	const [mvAmount, setMvAmount] = (0, import_react.useState)("");
	const [mvReason, setMvReason] = (0, import_react.useState)("");
	const [counted, setCounted] = (0, import_react.useState)("");
	const [justification, setJustification] = (0, import_react.useState)("");
	const [newTermName, setNewTermName] = (0, import_react.useState)("");
	const [newTermCode, setNewTermCode] = (0, import_react.useState)("");
	const [dailyDate, setDailyDate] = (0, import_react.useState)(() => (/* @__PURE__ */ new Date()).toISOString().slice(0, 10));
	const [onlyDivergent, setOnlyDivergent] = (0, import_react.useState)(false);
	const [receipt, setReceipt] = (0, import_react.useState)(null);
	(0, import_react.useEffect)(() => {
		if (!selectedRegisterId && registers.length > 0) {
			const busyIds = new Set(allOpenSessions.map((s) => s.register_id));
			const freeReg = registers.find((r) => !busyIds.has(r.id)) ?? registers[0];
			setSelectedRegisterId(freeReg.id);
		}
	}, [
		registers,
		allOpenSessions,
		selectedRegisterId
	]);
	(0, import_react.useEffect)(() => {
		if (!receipt) return;
		const t = setTimeout(() => {
			window.print();
			setReceipt(null);
		}, 150);
		return () => clearTimeout(t);
	}, [receipt]);
	const refresh = () => {
		qc.invalidateQueries({ queryKey: ["open-session"] });
		qc.invalidateQueries({ queryKey: ["all-open-sessions"] });
		qc.invalidateQueries({ queryKey: ["cash-session-history"] });
		qc.invalidateQueries({ queryKey: ["cash-all-movements"] });
		qc.invalidateQueries({ queryKey: ["session-summary"] });
		qc.invalidateQueries({ queryKey: ["cash-registers"] });
	};
	const sessionOwnerId = session?.user_id ?? null;
	const canCloseThisCash = closeCashMode === "all" || closeCashMode === "own" && (!sessionOwnerId || sessionOwnerId === permissions?.user_id);
	const expectedCash = Number(sum?.expectedCash ?? 0);
	const countedNum = num(counted);
	const diffAmount = Number((countedNum - expectedCash).toFixed(2));
	const hasDivergence = counted.trim() !== "" && Math.abs(diffAmount) > .009;
	const dailySummary = (0, import_react.useMemo)(() => buildDailyClosureSummary(sessionHistory, dailyDate), [sessionHistory, dailyDate]);
	const filteredHistory = (0, import_react.useMemo)(() => {
		if (!onlyDivergent) return sessionHistory;
		return sessionHistory.filter((s) => s.status === "closed" && Math.abs(Number(s.difference_amount || 0)) > .009);
	}, [sessionHistory, onlyDivergent]);
	async function handleOpenRegister() {
		if (!canSell) return void toast.error("Seu cargo não tem permissão para abrir o caixa.");
		if (!permissions?.user_id) return void toast.error("Operador não identificado.");
		const reg = registers.find((r) => r.id === selectedRegisterId);
		try {
			await openCashSessionPro({
				opening_amount: num(opening),
				register_id: reg?.id ?? null,
				terminal_name: reg ? `${reg.terminal_code} (${reg.name})` : "PDV-01",
				shift_label: shiftLabel,
				blind_closing: blindClosing,
				user_id: permissions.user_id
			});
			toast.success("Caixa aberto com sucesso!");
			setOpening("");
			refresh();
		} catch (e) {
			toast.error(errMsg(e));
		}
	}
	async function handleMovement(kind) {
		const val = num(mvAmount);
		if (val <= 0) return void toast.error("Informe um valor maior que zero.");
		if (!session) return;
		const { error } = await supabase.from("cash_movements").insert({
			session_id: session.id,
			user_id: permissions?.user_id ?? null,
			kind,
			amount: val,
			reason: mvReason.trim() || null
		});
		if (error) return void toast.error(errMsg(error));
		const receiptPayload = buildMovementReceipt({
			kind,
			amount: val,
			reason: mvReason.trim(),
			operatorName: permissions?.full_name || permissions?.email || "Operador",
			terminalName: session.terminal_name || "PDV",
			shiftLabel: session.shift_label || "Integral"
		});
		toast.success(kind === "sangria" ? "Sangria registrada!" : "Suprimento registrado!");
		setMvAmount("");
		setMvReason("");
		refresh();
		setTimeout(() => setReceipt(receiptPayload), 100);
	}
	async function handleCloseCash() {
		if (!session) return;
		if (!canCloseThisCash) {
			toast.error("Seu cargo permite fechar apenas o seu próprio caixa.");
			return;
		}
		if (!counted.trim()) return void toast.error("Informe o valor contado em dinheiro.");
		if (hasDivergence && justification.trim().length < 5) {
			toast.error("Há divergência no fechamento. Digite uma justificativa obrigatória (mín. 5 caracteres).");
			return;
		}
		if (!confirm("Confirmar fechamento definitivo deste caixa?")) return;
		try {
			await closeCashSessionPro({
				session_id: session.id,
				counted_amount: countedNum,
				expected_amount: expectedCash,
				difference_amount: diffAmount,
				difference_justification: hasDivergence ? justification.trim() : null
			});
			if (session.blind_closing && !canViewProfits) toast.success("Fechamento cego registrado! Aguardando conferência do gerente.");
			else toast.success(`Caixa fechado! Diferença apurada: ${brl(diffAmount)}`);
			setCounted("");
			setJustification("");
			refresh();
		} catch (e) {
			toast.error(errMsg(e));
		}
	}
	async function handleCreateTerminal(e) {
		e.preventDefault();
		if (!newTermName.trim() || !newTermCode.trim()) {
			toast.error("Informe o código e o nome do terminal.");
			return;
		}
		try {
			await createCashRegister({
				name: newTermName,
				terminal_code: newTermCode
			});
			setNewTermName("");
			setNewTermCode("");
			refresh();
			toast.success("Terminal cadastrado!");
		} catch (err) {
			toast.error(errMsg(err));
		}
	}
	async function handleManagerReview(sessionId) {
		const notes = window.prompt("Observação da conferência gerencial (opcional):", "Conferido e aprovado.");
		if (notes === null) return;
		try {
			await reviewCashSessionByManager(sessionId, notes);
			refresh();
			toast.success("Sessão conferida pelo gerente!");
		} catch (e) {
			toast.error(errMsg(e));
		}
	}
	if (isLoading || loadingPerms) return null;
	if (!canSell && closeCashMode === "none") return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "flex h-full flex-col items-center justify-center gap-3 text-center p-6",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Shield, { className: "h-12 w-12 text-destructive" }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
				className: "text-3xl font-bold uppercase",
				children: "Acesso Restrito"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-muted-foreground",
				children: "Seu cargo não possui permissão para operar o caixa."
			})
		]
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-6",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center justify-between gap-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "text-4xl font-bold uppercase",
					children: "Controle de Caixa Profissional"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-muted-foreground",
					children: "Operação multi-terminal simultânea, turnos, fechamento cego e auditoria gerencial."
				})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "flex flex-wrap gap-1.5",
					children: [
						{
							id: "operacao",
							label: "Meu Turno",
							icon: Monitor
						},
						{
							id: "terminais",
							label: `Terminais (${allOpenSessions.length} abertos)`,
							icon: Plus
						},
						{
							id: "historico",
							label: "Histórico & Auditoria",
							icon: History
						},
						{
							id: "movimentacoes",
							label: "Sangrias & Suprimentos",
							icon: CircleArrowDown
						}
					].map((tab) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						size: "sm",
						variant: activeTab === tab.id ? "default" : "outline",
						onClick: () => setActiveTab(tab.id),
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(tab.icon, { className: "h-4 w-4 mr-1.5" }), tab.label]
					}, tab.id))
				})]
			}),
			activeTab === "operacao" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(import_jsx_runtime.Fragment, { children: !session ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "mx-auto max-w-lg space-y-4 rounded-xl border bg-card p-6",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "text-2xl font-bold uppercase",
						children: "Abrir Caixa / Turno"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "space-y-1",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
							className: "text-xs uppercase text-muted-foreground",
							children: "Terminal / Caixa Físico"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
							value: selectedRegisterId,
							onChange: (e) => setSelectedRegisterId(e.target.value),
							className: "flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm",
							children: registers.map((r) => {
								const busy = allOpenSessions.some((s) => s.register_id === r.id);
								return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("option", {
									value: r.id,
									disabled: busy,
									children: [
										r.terminal_code,
										" — ",
										r.name,
										" ",
										busy ? "(Em uso)" : "(Livre)"
									]
								}, r.id);
							})
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "space-y-1",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
							className: "text-xs uppercase text-muted-foreground",
							children: "Turno de Trabalho"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "grid grid-cols-4 gap-1.5",
							children: [
								"Manhã",
								"Tarde",
								"Noite",
								"Integral"
							].map((t) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								type: "button",
								size: "sm",
								variant: shiftLabel === t ? "default" : "outline",
								onClick: () => setShiftLabel(t),
								children: t
							}, t))
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "space-y-1",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
							className: "text-xs uppercase text-muted-foreground",
							children: "Fundo de Troco Inicial (R$)"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							inputMode: "decimal",
							value: opening,
							onChange: (e) => setOpening(e.target.value),
							placeholder: "0,00",
							className: "h-12 text-xl font-mono"
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
						className: "flex items-center justify-between rounded-lg border bg-muted/20 p-3 cursor-pointer",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "text-sm font-semibold flex items-center gap-1.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(EyeOff, { className: "h-4 w-4 text-primary" }), " Fechamento Cego"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-xs text-muted-foreground",
							children: "Oculta o saldo esperado da gaveta até o operador informar a contagem física."
						})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							type: "checkbox",
							checked: blindClosing,
							onChange: (e) => setBlindClosing(e.target.checked),
							className: "h-5 w-5 accent-primary"
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						size: "lg",
						className: "w-full font-bold",
						onClick: handleOpenRegister,
						children: "Abrir Caixa no Terminal"
					})
				]
			}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-card p-4",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
									className: "bg-emerald-500 text-white",
									children: "CAIXA ABERTO"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "font-bold text-lg",
									children: session.terminal_name || "PDV-01"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
									variant: "outline",
									children: ["Turno: ", session.shift_label]
								}),
								session.blind_closing && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
									variant: "secondary",
									className: "gap-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(EyeOff, { className: "h-3 w-3" }), " Fechamento Cego"]
								})
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "text-xs text-muted-foreground mt-1",
							children: [
								"Aberto em ",
								dateTime(session.opened_at),
								" · Fundo inicial:",
								" ",
								brl(session.opening_amount)
							]
						})] })
					}),
					canViewProfits && !session.blind_closing && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-4",
						children: Object.entries(sum?.byMethod ?? {}).map(([k, v]) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "rounded-lg border bg-card p-4",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-sm text-muted-foreground",
								children: paymentLabel[k] || k
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "font-display text-2xl font-bold",
								children: brl(v)
							})]
						}, k))
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "grid gap-4 lg:grid-cols-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-3 rounded-xl border bg-card p-5",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
									className: "text-xl font-bold uppercase",
									children: "Resumo da Gaveta"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Line, {
									l: "Vendas no turno",
									r: String(sum?.count ?? 0)
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Line, {
									l: "Fundo inicial",
									r: brl(session.opening_amount)
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Line, {
									l: "Suprimentos",
									r: brl(sum?.sup)
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Line, {
									l: "Sangrias",
									r: `-${brl(sum?.san)}`
								}),
								session.blind_closing && !canViewProfits ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "rounded-lg border border-dashed p-3 text-xs text-muted-foreground flex items-center gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(EyeOff, { className: "h-4 w-4 text-primary shrink-0" }), "Modo Fechamento Cego ativo: o saldo esperado será revelado apenas após o fechamento."]
								}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Line, {
									l: "Dinheiro esperado na gaveta",
									r: brl(sum?.expectedCash),
									strong: true
								})
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-3 rounded-xl border bg-card p-5",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
									className: "text-xl font-bold uppercase",
									children: "Sangria / Suprimento (com Comprovante)"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									inputMode: "decimal",
									placeholder: "Valor (R$)",
									value: mvAmount,
									onChange: (e) => setMvAmount(e.target.value)
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									placeholder: "Motivo / Observação (ex: Troco, Pagamento fornecedor)",
									value: mvReason,
									onChange: (e) => setMvReason(e.target.value)
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
										variant: "secondary",
										className: "flex-1",
										onClick: () => handleMovement("sangria"),
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleArrowDown, { className: "h-4 w-4 mr-1.5 text-destructive" }), " Sangria"]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
										variant: "secondary",
										className: "flex-1",
										onClick: () => handleMovement("suprimento"),
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleArrowUp, { className: "h-4 w-4 mr-1.5 text-emerald-400" }), " Suprimento"]
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "max-h-36 space-y-1.5 overflow-auto text-xs pt-1",
									children: sum?.movs.map((m) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "flex items-center justify-between rounded bg-muted/40 px-2.5 py-1.5",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
											dateTime(m.created_at),
											" · ",
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", {
												className: "uppercase",
												children: m.kind
											}),
											" ",
											m.reason ? `— ${m.reason}` : ""
										] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex items-center gap-2",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "font-mono font-semibold",
												children: brl(m.amount)
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
												type: "button",
												title: "Reimprimir comprovante",
												onClick: () => setReceipt(buildMovementReceipt({
													kind: m.kind,
													amount: Number(m.amount),
													reason: m.reason || "",
													operatorName: permissions?.full_name || permissions?.email || "Operador",
													terminalName: session.terminal_name || "PDV",
													shiftLabel: session.shift_label || "Integral"
												})),
												className: "text-muted-foreground hover:text-primary",
												children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Printer, { className: "h-3.5 w-3.5" })
											})]
										})]
									}, m.id))
								})
							]
						})]
					}),
					closeCashMode !== "none" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "max-w-xl space-y-3 rounded-xl border border-primary/40 bg-card p-5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h2", {
							className: "text-xl font-bold uppercase",
							children: [
								"Fechamento de Caixa (",
								session.shift_label,
								")"
							]
						}), !canCloseThisCash ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-amber-400",
							children: "Este caixa pertence a outro operador. Seu cargo permite fechar apenas o seu próprio caixa."
						}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
									className: "text-xs text-muted-foreground",
									children: "Valor contado na gaveta (R$)"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									inputMode: "decimal",
									placeholder: "0,00",
									value: counted,
									onChange: (e) => setCounted(e.target.value),
									className: "h-12 text-xl font-mono"
								})]
							}),
							counted.trim() !== "" && (!session.blind_closing || canViewProfits) && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Line, {
								l: "Diferença apurada (Contado - Esperado)",
								r: brl(diffAmount),
								strong: true
							}),
							hasDivergence && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-1 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
									className: "text-xs font-semibold text-amber-400 flex items-center gap-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TriangleAlert, { className: "h-4 w-4" }), "Justificativa obrigatória de diferença"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									placeholder: "Explique o motivo da sobra ou falta de caixa...",
									value: justification,
									onChange: (e) => setJustification(e.target.value)
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								variant: "destructive",
								size: "lg",
								className: "w-full font-bold",
								onClick: handleCloseCash,
								children: "Encerrar Turno e Fechar Caixa"
							})
						] })]
					})
				]
			}) }),
			activeTab === "terminais" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
					onSubmit: handleCreateTerminal,
					className: "flex flex-wrap gap-2 rounded-xl border bg-card p-4",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							placeholder: "Código (ex: PDV-03)",
							value: newTermCode,
							onChange: (e) => setNewTermCode(e.target.value),
							className: "w-40 uppercase"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							placeholder: "Nome do Terminal (ex: Caixa 03 — Delivery)",
							value: newTermName,
							onChange: (e) => setNewTermName(e.target.value),
							className: "flex-1 min-w-[220px]"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "submit",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "h-4 w-4 mr-1" }), " Novo Terminal"]
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-3",
					children: registers.map((r) => {
						const activeSession = allOpenSessions.find((s) => s.register_id === r.id);
						return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "rounded-xl border bg-card p-4 space-y-2",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center justify-between",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "font-mono font-bold text-primary",
										children: r.terminal_code
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
										variant: activeSession ? "default" : "secondary",
										children: activeSession ? `Em uso (${activeSession.shift_label})` : "Livre"
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "font-semibold",
									children: r.name
								}),
								activeSession && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "text-xs text-muted-foreground",
									children: [
										"Aberto em ",
										dateTime(activeSession.opened_at),
										" · Fundo",
										" ",
										brl(activeSession.opening_amount)
									]
								})
							]
						}, r.id);
					})
				})]
			}),
			activeTab === "historico" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border bg-card p-4 space-y-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-wrap items-center justify-between gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "font-bold uppercase text-sm",
								children: "Resumo de Fechamento Diário"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								type: "date",
								value: dailyDate,
								onChange: (e) => setDailyDate(e.target.value),
								className: "w-44 h-9"
							})]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-5",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "rounded-lg bg-muted/40 p-3",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-[11px] uppercase text-muted-foreground",
										children: "Sessões no Dia"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "font-display text-xl font-bold",
										children: [
											dailySummary.totalSessions,
											" (",
											dailySummary.openSessions,
											" abertas)"
										]
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "rounded-lg bg-muted/40 p-3",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-[11px] uppercase text-muted-foreground",
										children: "Fundo Inicial Total"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "font-display text-xl font-bold",
										children: brl(dailySummary.totalOpening)
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "rounded-lg bg-muted/40 p-3",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-[11px] uppercase text-muted-foreground",
										children: "Total Esperado"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "font-display text-xl font-bold",
										children: brl(dailySummary.totalExpected)
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "rounded-lg bg-muted/40 p-3",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-[11px] uppercase text-muted-foreground",
										children: "Total Contado"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "font-display text-xl font-bold text-emerald-400",
										children: brl(dailySummary.totalCounted)
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "rounded-lg bg-muted/40 p-3",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-[11px] uppercase text-muted-foreground",
										children: "Divergência Líquida"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: `font-display text-xl font-bold ${Math.abs(dailySummary.totalDiff) > .009 ? "text-amber-400" : "text-emerald-400"}`,
										children: brl(dailySummary.totalDiff)
									})]
								})
							]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h3", {
							className: "text-sm font-bold uppercase text-muted-foreground",
							children: [
								"Sessões & Relatório de Divergências (",
								filteredHistory.length,
								")"
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							size: "sm",
							variant: onlyDivergent ? "default" : "outline",
							onClick: () => setOnlyDivergent((v) => !v),
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TriangleAlert, { className: "h-3.5 w-3.5 mr-1.5 text-amber-400" }), onlyDivergent ? "Mostrando Apenas Divergências" : "Filtrar Divergências"]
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
										children: "Terminal / Turno"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "Abertura" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "text-right",
										children: "Esperado"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "text-right",
										children: "Contado"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "text-right",
										children: "Diferença"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "Justificativa" }),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "text-right",
										children: "Conferência Gerente"
									})
								] })
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: filteredHistory.map((s) => {
								const diff = Number(s.difference_amount || 0);
								return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
									className: "border-b last:border-0",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
											className: "p-3",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
												className: "font-semibold",
												children: s.terminal_name || "PDV-01"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "text-xs text-muted-foreground",
												children: [
													"Turno: ",
													s.shift_label,
													" · ",
													s.status === "open" ? "Em aberto" : "Fechado"
												]
											})]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "text-xs",
											children: dateTime(s.opened_at)
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "text-right font-mono",
											children: s.status === "closed" ? brl(s.expected_amount) : "—"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "text-right font-mono",
											children: s.status === "closed" ? brl(s.counted_amount) : "—"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: `text-right font-mono font-bold ${Math.abs(diff) > .009 ? "text-amber-400" : "text-emerald-400"}`,
											children: s.status === "closed" ? brl(diff) : "—"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "max-w-xs text-xs text-muted-foreground",
											children: s.difference_justification || "—"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
											className: "p-2 text-right",
											children: s.status === "open" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
												variant: "outline",
												children: "Aberto"
											}) : s.manager_reviewed_at ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
												variant: "secondary",
												className: "gap-1 text-emerald-400",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "h-3.5 w-3.5" }), " Conferido"]
											}) : canViewProfits ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
												size: "sm",
												variant: "outline",
												onClick: () => handleManagerReview(s.id),
												children: "Conferir"
											}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "text-xs text-muted-foreground",
												children: "Pendente"
											})
										})
									]
								}, s.id);
							}) })]
						})
					})
				]
			}),
			activeTab === "movimentacoes" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "overflow-x-auto rounded-xl border bg-card",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
					className: "w-full text-sm",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
						className: "border-b text-left text-muted-foreground",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "p-3",
								children: "Data / Hora"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "Tipo" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "Motivo / Observação" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "text-right",
								children: "Valor"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "text-right",
								children: "Comprovante"
							})
						] })
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tbody", { children: [allMovements.length === 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tr", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
						colSpan: 5,
						className: "p-6 text-center text-muted-foreground",
						children: "Nenhuma sangria ou suprimento registrado ainda."
					}) }), allMovements.map((m) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
						className: "border-b last:border-0",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								className: "p-3 text-xs",
								children: dateTime(m.created_at)
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
								variant: m.kind === "sangria" ? "destructive" : "default",
								className: "uppercase",
								children: m.kind
							}) }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								className: "text-xs text-muted-foreground",
								children: m.reason || "—"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								className: "text-right font-mono font-bold",
								children: brl(m.amount)
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
								className: "p-2 text-right",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
									size: "sm",
									variant: "ghost",
									onClick: () => setReceipt(buildMovementReceipt({
										kind: m.kind,
										amount: Number(m.amount),
										reason: m.reason || "",
										operatorName: permissions?.full_name || permissions?.email || "Operador",
										terminalName: "PDV",
										shiftLabel: "Histórico"
									})),
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Printer, { className: "h-4 w-4 mr-1" }), " Imprimir"]
								})
							})
						]
					}, m.id))] })]
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Receipt$1, { data: receipt })
		]
	});
}
var Line = ({ l, r, strong }) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
	className: `flex justify-between ${strong ? "border-t pt-2 text-lg font-bold text-primary" : ""}`,
	children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: l }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: r })]
});
//#endregion
export { CaixaProfissionalPage as component };
