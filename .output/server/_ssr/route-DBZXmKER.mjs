import { r as __toESM } from "../_runtime.mjs";
import { n as getCurrentCompanyId, r as supabase } from "./client-DFD_BGiH.mjs";
import { i as errMsg, n as brl } from "./format-DnxzoqY8.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { t as Input } from "./input-DUWl3pXP.mjs";
import { t as Label } from "./label-CCzcfsNp.mjs";
import { n as getSegmentDefinition } from "./business-segments-BZthBkrh.mjs";
import { b as Link, g as Outlet, x as useNavigate } from "../_libs/@tanstack/react-router+[...].mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { A as Settings, B as Receipt, Et as FileText, G as Plug, H as Printer, Ht as CloudDownload, Jt as CircleCheck, Lt as Crown, Mt as FileChartColumn, O as ShieldCheck, Q as Package, R as Rocket, Rt as CreditCard, S as Store, St as Globe, T as ShoppingCart, U as Power, Vt as CloudOff, X as PanelLeftOpen, Z as PanelLeftClose, _n as Activity, c as Users, dt as LogOut, et as Moon, ft as LifeBuoy, jt as FileCheckCorner, m as TriangleAlert, n as X, o as Wallet, on as ChartColumn, p as Truck, pt as LayoutDashboard, r as Wifi, s as Utensils, st as Menu, tt as Monitor, wt as FolderOpen, x as Sun, yt as HeartHandshake, z as RefreshCw } from "../_libs/lucide-react.mjs";
import { t as checkUserStatus } from "./data-pyQ4P1RT.mjs";
import { i as useQueryClient, n as useQuery } from "../_libs/tanstack__react-query.mjs";
import { t as usePermissions } from "./usePermissions-f2j8XPXu.mjs";
import { t as Badge } from "./badge-D38b0D5K.mjs";
import { a as DialogHeader, i as DialogFooter, n as DialogContent, o as DialogTitle, r as DialogDescription, t as Dialog } from "./dialog-BPffzP9G.mjs";
import { t as isDesktopApp } from "./desktop-runtime.service-DjACy8LG.mjs";
import { a as syncPendingOfflineOperations, i as refreshOfflineLicenseAndCatalog, n as getOfflineEngineInfo, r as listOfflineQueue } from "./offline-sync.service-mQz-5Onf.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/route-DBZXmKER.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function OfflineSyncIndicator() {
	const [online, setOnline] = (0, import_react.useState)(typeof navigator !== "undefined" ? navigator.onLine : true);
	const [syncing, setSyncing] = (0, import_react.useState)(false);
	const [modalOpen, setModalOpen] = (0, import_react.useState)(false);
	const [engineInfo, setEngineInfo] = (0, import_react.useState)({
		engine: "...",
		terminalId: ""
	});
	const [queue, setQueue] = (0, import_react.useState)([]);
	async function refreshState() {
		const [info, items] = await Promise.all([getOfflineEngineInfo(), listOfflineQueue()]);
		setEngineInfo(info);
		setQueue(items);
	}
	async function runSync(silent = false) {
		if (!navigator.onLine) {
			if (!silent) toast.warning("Sem conexão com a internet. As vendas continuam salvas localmente.");
			return;
		}
		try {
			setSyncing(true);
			const res = await syncPendingOfflineOperations();
			await refreshState();
			if (res.synced > 0 || res.conflicts > 0) toast.success(`Sincronização concluída: ${res.synced} venda(s) enviada(s)` + (res.conflicts > 0 ? ` · ${res.conflicts} conflito(s) de estoque para revisar.` : "."));
			else if (!silent) toast.info("Tudo sincronizado com a nuvem.");
		} finally {
			setSyncing(false);
		}
	}
	(0, import_react.useEffect)(() => {
		refreshState();
		if (navigator.onLine) {
			refreshOfflineLicenseAndCatalog().catch(() => {});
			runSync(true);
		}
		const handleOnline = () => {
			setOnline(true);
			toast.info("Conexão restabelecida! Sincronizando operações pendentes...");
			runSync(true);
		};
		const handleOffline = () => {
			setOnline(false);
			toast.warning("Modo Offline ativo: vendas serão gravadas no banco local.");
			refreshState();
		};
		window.addEventListener("online", handleOnline);
		window.addEventListener("offline", handleOffline);
		const timer = setInterval(() => {
			if (navigator.onLine) runSync(true);
			else refreshState();
		}, 3e4);
		return () => {
			window.removeEventListener("online", handleOnline);
			window.removeEventListener("offline", handleOffline);
			clearInterval(timer);
		};
	}, []);
	const pendingCount = queue.filter((q) => q.status === "pending" || q.status === "error").length;
	const conflictCount = queue.filter((q) => q.status === "conflict_stock").length;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
		type: "button",
		onClick: () => {
			refreshState();
			setModalOpen(true);
		},
		className: `flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium border transition-colors ${!online ? "bg-amber-500/15 text-amber-400 border-amber-500/40" : conflictCount > 0 ? "bg-red-500/15 text-red-400 border-red-500/40" : pendingCount > 0 ? "bg-blue-500/15 text-blue-400 border-blue-500/40" : "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"}`,
		title: "Clique para inspecionar a fila de sincronização offline",
		children: [!online ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, { className: "h-3.5 w-3.5" }) : syncing ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(RefreshCw, { className: "h-3.5 w-3.5 animate-spin" }) : conflictCount > 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(TriangleAlert, { className: "h-3.5 w-3.5" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Wifi, { className: "h-3.5 w-3.5" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: !online ? "Offline (Local)" : syncing ? "Sincronizando..." : conflictCount > 0 ? `${conflictCount} Conflito(s)` : pendingCount > 0 ? `${pendingCount} Pendente(s)` : "Online" })]
	}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
		open: modalOpen,
		onOpenChange: setModalOpen,
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
			className: "max-w-2xl max-h-[85vh] overflow-y-auto",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogHeader, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogTitle, {
					className: "flex items-center justify-between gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Motor Offline & Sincronização" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
						variant: "outline",
						children: [
							engineInfo.engine,
							" · ",
							engineInfo.terminalId
						]
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogDescription, { children: "Operações registradas sem internet são salvas localmente com proteção contra duplicidade e enviadas automaticamente quando a conexão retorna." })] }),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center justify-between rounded-lg border p-3 text-sm",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2",
						children: [online ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "h-4 w-4 text-emerald-500" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudOff, { className: "h-4 w-4 text-amber-500" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: ["Status da Rede: ", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: online ? "Conectado à Nuvem" : "Sem Internet (Modo Local)" })] })]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						size: "sm",
						onClick: () => runSync(false),
						disabled: !online || syncing,
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RefreshCw, { className: `mr-1.5 h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}` }), "Sincronizar Agora"]
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h4", {
						className: "text-xs font-semibold uppercase text-muted-foreground",
						children: [
							"Histórico Recente da Fila Local (",
							queue.length,
							")"
						]
					}), queue.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "rounded-lg border p-6 text-center text-xs text-muted-foreground",
						children: "Nenhuma operação offline registrada neste terminal."
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "space-y-2",
						children: queue.slice().reverse().slice(0, 20).map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-col gap-1 rounded-lg border p-2.5 text-xs",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center justify-between",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
										className: "font-mono text-[11px] text-muted-foreground",
										children: [
											"ID: ",
											item.client_operation_id.slice(0, 8),
											"... ·",
											" ",
											new Date(item.created_at).toLocaleString("pt-BR")
										]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
										variant: item.status === "synced" || item.status === "duplicate_ignored" ? "secondary" : item.status === "conflict_stock" || item.status === "error" ? "destructive" : "default",
										children: item.status === "synced" ? "Sincronizado" : item.status === "duplicate_ignored" ? "Duplicidade Evitada" : item.status === "conflict_stock" ? "Conflito de Estoque" : item.status === "error" ? "Erro (Tentará novamente)" : "Aguardando Internet"
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex justify-between font-medium",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { children: [
										"Venda PDV (",
										item.payload?.items?.length || 0,
										" item(ns))"
									] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-emerald-500",
										children: brl(Number(item.payload?.total || 0))
									})]
								}),
								item.last_error && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-[11px] text-red-400",
									children: item.last_error
								})
							]
						}, item.client_operation_id))
					})]
				})
			]
		})
	})] });
}
function DesktopStationPanel() {
	const qc = useQueryClient();
	const desktop = isDesktopApp();
	const [diagnostics, setDiagnostics] = (0, import_react.useState)(null);
	const [logs, setLogs] = (0, import_react.useState)([]);
	const [showLogs, setShowLogs] = (0, import_react.useState)(false);
	const [updateInfo, setUpdateInfo] = (0, import_react.useState)(null);
	const [testingPrint, setTestingPrint] = (0, import_react.useState)(false);
	const { data: station } = useQuery({
		queryKey: ["desktop-station-info"],
		queryFn: () => window.nexaDesktop.getStationInfo(),
		enabled: desktop
	});
	const { data: printers = [], refetch: refetchPrinters } = useQuery({
		queryKey: ["desktop-printers"],
		queryFn: () => window.nexaDesktop.listPrinters(),
		enabled: desktop
	});
	(0, import_react.useEffect)(() => {
		if (!desktop || !window.nexaDesktop) return;
		return window.nexaDesktop.onUpdateStatus((data) => setUpdateInfo(data));
	}, [desktop]);
	if (!desktop || !station) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "rounded-2xl border bg-card p-5 space-y-2",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "flex items-center gap-2 text-sm font-bold",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Monitor, { className: "h-4 w-4 text-primary" }), "Estação Desktop Windows (NexaPDV.exe)"]
		}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
			className: "text-xs text-muted-foreground",
			children: "Você está acessando pelo navegador web. No aplicativo desktop instalado no caixa Windows, este painel libera seleção direta de impressoras térmicas, impressão silenciosa sem diálogo, inicialização automática com o Windows e diagnóstico offline."
		})]
	});
	const activeStation = station;
	async function handleToggleStartup(next) {
		const res = await window.nexaDesktop.setOpenAtLogin(next);
		toast.success(res.openAtLogin ? "NexaPDV configurado para iniciar automaticamente com o Windows!" : "Inicialização automática desativada.");
		qc.invalidateQueries({ queryKey: ["desktop-station-info"] });
	}
	async function handleSavePrinter(patch) {
		await window.nexaDesktop.savePrinterPrefs(patch);
		toast.success("Preferências de impressão salvas nesta estação!");
		qc.invalidateQueries({ queryKey: ["desktop-station-info"] });
	}
	async function handleTestPrint() {
		setTestingPrint(true);
		try {
			const html = `
        <html><body style="font-family:monospace;font-size:12px;width:270px;margin:0;padding:8px;">
          <div style="text-align:center;font-weight:bold;">NEXAPDV — TESTE DE ESTAÇÃO</div>
          <div style="text-align:center;">Terminal: ${activeStation.terminalId}</div>
          <hr/>
          <div>Impressora Cupom: ${activeStation.printerPrefs.receiptPrinter || "Padrão do Windows"}</div>
          <div>Impressora Cozinha: ${activeStation.printerPrefs.kitchenPrinter || "Mesma do Cupom"}</div>
          <div>Largura Papel: ${activeStation.printerPrefs.paperWidth}</div>
          <div>Data/Hora: ${(/* @__PURE__ */ new Date()).toLocaleString("pt-BR")}</div>
          <hr/>
          <div style="text-align:center;">Impressão silenciosa OK!</div>
        </body></html>
      `;
			await window.nexaDesktop.printSilent({
				html,
				target: "receipt"
			});
			toast.success("Cupom de teste enviado para a impressora!");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Falha ao imprimir teste.");
		} finally {
			setTestingPrint(false);
		}
	}
	async function handleDiagnostics() {
		const res = await window.nexaDesktop.runDiagnostics();
		setDiagnostics(res);
		toast.success("Diagnóstico da estação concluído!");
	}
	async function handleLoadLogs() {
		const lines = await window.nexaDesktop.getLogs();
		setLogs(lines);
		setShowLogs(true);
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "rounded-2xl border bg-card p-5 space-y-5",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center justify-between gap-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary",
							children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Monitor, { className: "h-5 w-5" })
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
								className: "text-sm font-bold",
								children: "Estação Desktop Windows"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
								variant: "secondary",
								className: "text-[11px]",
								children: ["v", station.appVersion]
							})]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "text-xs text-muted-foreground",
							children: [
								"Terminal: ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "font-mono font-medium",
									children: station.terminalId
								}),
								" • Banco:",
								" ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "font-medium uppercase",
									children: station.dbEngine
								})
							]
						})] })]
					}),
					updateInfo?.status === "downloaded" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						size: "sm",
						onClick: () => window.nexaDesktop.installUpdateNow(),
						className: "gap-1.5",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CloudDownload, { className: "h-4 w-4" }),
							"Instalar v",
							updateInfo.version,
							" agora"
						]
					}),
					updateInfo?.status === "downloading" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
						variant: "outline",
						className: "text-xs",
						children: [
							"Baixando atualização: ",
							Math.round(updateInfo.percent || 0),
							"%"
						]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-xl border bg-muted/30 p-4 space-y-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Printer, { className: "h-4 w-4 text-primary" }), "Impressoras Térmicas & Cupom"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "button",
							variant: "ghost",
							size: "sm",
							className: "h-7 text-xs gap-1",
							onClick: () => refetchPrinters(),
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RefreshCw, { className: "h-3.5 w-3.5" }), "Atualizar lista"]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "grid gap-3 sm:grid-cols-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
								className: "text-xs font-medium",
								children: "Impressora Principal (Balcão/Caixa)"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
								className: "w-full rounded-lg border bg-background px-3 py-2 text-xs",
								value: station.printerPrefs.receiptPrinter,
								onChange: (e) => handleSavePrinter({ receiptPrinter: e.target.value }),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
									value: "",
									children: "Padrão do Windows"
								}), printers.map((p) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("option", {
									value: p.name,
									children: [
										p.displayName || p.name,
										" ",
										p.isDefault ? "(Padrão)" : ""
									]
								}, p.name))]
							})]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
								className: "text-xs font-medium",
								children: "Impressora Cozinha / Bar (Comandas)"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
								className: "w-full rounded-lg border bg-background px-3 py-2 text-xs",
								value: station.printerPrefs.kitchenPrinter,
								onChange: (e) => handleSavePrinter({ kitchenPrinter: e.target.value }),
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
									value: "",
									children: "Usar mesma do Caixa"
								}), printers.map((p) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
									value: p.name,
									children: p.displayName || p.name
								}, p.name))]
							})]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center justify-between gap-3 pt-1",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-wrap items-center gap-4",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
								className: "flex items-center gap-2 text-xs cursor-pointer",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
									type: "checkbox",
									checked: station.printerPrefs.silentPrint,
									onChange: (e) => handleSavePrinter({ silentPrint: e.target.checked }),
									className: "rounded border-input"
								}), "Impressão silenciosa (direto sem janela do Windows)"]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center gap-1.5 text-xs",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Bobina:" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
									className: "rounded-md border bg-background px-2 py-1 text-xs",
									value: station.printerPrefs.paperWidth,
									onChange: (e) => handleSavePrinter({ paperWidth: e.target.value }),
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "80mm",
										children: "80mm"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "58mm",
										children: "58mm"
									})]
								})]
							})]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							type: "button",
							size: "sm",
							variant: "secondary",
							disabled: testingPrint,
							onClick: handleTestPrint,
							className: "text-xs",
							children: testingPrint ? "Imprimindo..." : "Imprimir Cupom Teste"
						})]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center justify-between gap-3 pt-1 border-t",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
					className: "flex items-center gap-2 text-xs font-medium cursor-pointer",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Power, { className: "h-4 w-4 text-primary" }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							type: "checkbox",
							checked: station.openAtLogin,
							onChange: (e) => handleToggleStartup(e.target.checked),
							className: "rounded border-input"
						}),
						"Abrir NexaPDV automaticamente ao ligar o Windows"
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex flex-wrap items-center gap-2",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "button",
							size: "sm",
							variant: "outline",
							className: "text-xs gap-1.5",
							onClick: handleDiagnostics,
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Activity, { className: "h-3.5 w-3.5" }), "Diagnóstico"]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "button",
							size: "sm",
							variant: "outline",
							className: "text-xs gap-1.5",
							onClick: handleLoadLogs,
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileText, { className: "h-3.5 w-3.5" }), "Ver Logs"]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "button",
							size: "sm",
							variant: "ghost",
							className: "text-xs gap-1.5",
							onClick: () => window.nexaDesktop.openLogsFolder(),
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FolderOpen, { className: "h-3.5 w-3.5" }), "Pasta"]
						})
					]
				})]
			}),
			diagnostics && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-xl border bg-muted/40 p-3 text-xs grid gap-2 sm:grid-cols-3",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-1.5",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "h-4 w-4 text-emerald-500" }),
							"Banco Local: ",
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: diagnostics.dbOk ? "OK (SQLite)" : "Erro" })
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: ["Internet / Nuvem: ", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: diagnostics.internetOnline ? "Online" : "Modo Offline" })] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: ["Impressoras detectadas: ", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: diagnostics.printersCount })] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: ["Memória RAM em uso: ", /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("strong", { children: [diagnostics.memoryMb, " MB"] })] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: ["Tempo ativo: ", /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("strong", { children: [Math.floor(diagnostics.uptimeSec / 60), " min"] })] }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "text-muted-foreground",
						children: ["Verificado: ", new Date(diagnostics.checkedAt).toLocaleTimeString("pt-BR")]
					})
				]
			}),
			showLogs && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-1.5",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center justify-between text-xs",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
						className: "font-semibold",
						children: [
							"Últimos eventos da estação (",
							logs.length,
							" linhas)"
						]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
						type: "button",
						onClick: () => setShowLogs(false),
						className: "text-muted-foreground hover:underline",
						children: "Fechar"
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("pre", {
					className: "max-h-48 overflow-auto rounded-xl bg-zinc-950 p-3 text-[11px] font-mono text-zinc-200",
					children: logs.length ? logs.join("\n") : "Nenhum log registrado ainda."
				})]
			})
		]
	});
}
var THEME_KEY = "nexapdv_theme";
var SIDEBAR_KEY = "nexapdv_sidebar_collapsed";
function applyThemeClass(theme) {
	if (typeof document === "undefined") return;
	const root = document.documentElement;
	root.classList.remove("dark", "light");
	root.classList.add(theme);
}
function useUiPreferences() {
	const [theme, setTheme] = (0, import_react.useState)(() => {
		if (typeof window === "undefined") return "dark";
		return localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark";
	});
	const [sidebarCollapsed, setSidebarCollapsed] = (0, import_react.useState)(() => {
		if (typeof window === "undefined") return false;
		return localStorage.getItem(SIDEBAR_KEY) === "true";
	});
	(0, import_react.useEffect)(() => {
		applyThemeClass(theme);
		try {
			localStorage.setItem(THEME_KEY, theme);
		} catch {}
	}, [theme]);
	(0, import_react.useEffect)(() => {
		try {
			localStorage.setItem(SIDEBAR_KEY, String(sidebarCollapsed));
		} catch {}
	}, [sidebarCollapsed]);
	function toggleTheme() {
		setTheme((prev) => prev === "dark" ? "light" : "dark");
	}
	function toggleSidebar() {
		setSidebarCollapsed((prev) => !prev);
	}
	return {
		theme,
		setTheme,
		toggleTheme,
		sidebarCollapsed,
		setSidebarCollapsed,
		toggleSidebar
	};
}
function AuthenticatedLayout() {
	const qc = useQueryClient();
	const navigate = useNavigate();
	const { theme, toggleTheme, sidebarCollapsed, toggleSidebar } = useUiPreferences();
	const [mobileMenuOpen, setMobileMenuOpen] = (0, import_react.useState)(false);
	const { permissions, canSell, canViewCosts, canManageProducts, canMoveStock, cancelSaleMode, closeCashMode, manageUsersMode, canConfigureCompany, isSuperadmin: isSuperadminHook, planCode, fiscalIncluded, hasPlanPro, hasPlanBusiness, hasPlanEnterprise } = usePermissions();
	const [configOpen, setConfigOpen] = (0, import_react.useState)(false);
	const [newName, setNewName] = (0, import_react.useState)("");
	const [newPin, setNewPin] = (0, import_react.useState)("");
	const [confirmEmail, setConfirmEmail] = (0, import_react.useState)("");
	const [confirmPassword, setConfirmPassword] = (0, import_react.useState)("");
	const [savingConfig, setSavingConfig] = (0, import_react.useState)(false);
	const [selectedSegment, setSelectedSegment] = (0, import_react.useState)("general_retail");
	const [enabledModules, setEnabledModules] = (0, import_react.useState)(getSegmentDefinition("general_retail").defaultModules);
	const [isSuperadmin, setIsSuperadmin] = (0, import_react.useState)(false);
	(0, import_react.useEffect)(() => {
		async function checkAuth() {
			if (await checkUserStatus() !== "ativo") {
				await supabase.auth.signOut();
				window.location.href = "/auth";
			}
		}
		checkAuth();
	}, []);
	const { data: company } = useQuery({
		queryKey: ["current-company"],
		queryFn: async () => {
			const { data: { session } } = await supabase.auth.getSession();
			if (!session?.user) return null;
			if (session.user.email && !confirmEmail) setConfirmEmail(session.user.email);
			const { data: profile } = await supabase.from("user_profiles").select("company_id, is_superadmin").eq("id", session.user.id).maybeSingle();
			setIsSuperadmin(Boolean(profile?.is_superadmin));
			if (!profile?.company_id) return null;
			const { data: comp } = await supabase.from("companies").select("id, name, manager_pin, business_segment, enabled_modules").eq("id", profile.company_id).maybeSingle();
			if (comp) {
				if (!newName) setNewName(comp.name);
				const segDef = getSegmentDefinition(comp.business_segment);
				setSelectedSegment(segDef.id);
				const mods = comp.enabled_modules;
				setEnabledModules(Array.isArray(mods) && mods.length > 0 ? mods : segDef.defaultModules);
			}
			return comp;
		}
	});
	async function handleSaveConfig() {
		if (!newName.trim()) return void toast.error("O nome não pode ficar vazio");
		setSavingConfig(true);
		try {
			const companyId = await getCurrentCompanyId();
			if (!companyId) throw new Error("Empresa não identificada.");
			const { error } = await supabase.from("companies").update({ name: newName.trim() }).eq("id", companyId);
			if (error) throw error;
			if (newPin.trim()) {
				if (!/^\d{4,8}$/.test(newPin.trim())) throw new Error("O PIN do gerente deve ter entre 4 e 8 números.");
				if (!confirmEmail.trim() || !confirmPassword.trim()) throw new Error("Informe seu e-mail e senha de login para definir ou alterar o PIN do gerente.");
				const { data: { session } } = await supabase.auth.getSession();
				if (session?.user?.email && session.user.email.toLowerCase() !== confirmEmail.trim().toLowerCase()) throw new Error("O e-mail informado não corresponde à conta logada.");
				const { error: authError } = await supabase.auth.signInWithPassword({
					email: confirmEmail.trim(),
					password: confirmPassword
				});
				if (authError) throw new Error("E-mail ou senha de login incorretos. PIN não alterado.");
				const { error: pinError } = await supabase.rpc("set_manager_pin", { _new_pin: newPin.trim() });
				if (pinError) throw pinError;
			}
			toast.success(newPin.trim() ? "Nome da empresa e PIN do gerente atualizados com sucesso!" : "Configurações atualizadas com sucesso!");
			setNewPin("");
			setConfirmPassword("");
			setConfigOpen(false);
			qc.invalidateQueries({ queryKey: ["current-company"] });
		} catch (e) {
			toast.error(errMsg(e));
		} finally {
			setSavingConfig(false);
		}
	}
	async function handleLogout() {
		await supabase.auth.signOut();
		window.location.href = "/auth";
	}
	const segmentDef = getSegmentDefinition(selectedSegment);
	const hasModule = (mod) => enabledModules.includes(mod);
	const effectiveSuperadmin = Boolean(isSuperadmin || isSuperadminHook);
	const menuItems = [
		{
			title: "Dashboard",
			url: "/dashboard",
			shortcut: "Alt+1",
			icon: ChartColumn,
			visible: effectiveSuperadmin || hasPlanPro && (canViewCosts || canConfigureCompany || closeCashMode !== "none")
		},
		{
			title: "Ponto de Venda",
			url: "/pdv",
			shortcut: "Alt+2",
			icon: ShoppingCart,
			visible: hasModule("pdv") && (effectiveSuperadmin || canSell)
		},
		{
			title: segmentDef.operationNavTitle || "Operação Segmento",
			url: "/operacao",
			shortcut: "Alt+O",
			icon: Utensils,
			visible: hasModule("segment_ops") && Boolean(segmentDef.operationNavTitle) && (effectiveSuperadmin || canSell && hasPlanBusiness)
		},
		{
			title: "Produtos & Estoque",
			url: "/produtos",
			shortcut: "Alt+3",
			icon: Package,
			visible: hasModule("products") && (effectiveSuperadmin || canManageProducts || canMoveStock)
		},
		{
			title: "Compras & Fornecedores",
			url: "/compras",
			shortcut: "Alt+4",
			icon: Truck,
			visible: hasModule("purchases") && (effectiveSuperadmin || hasPlanBusiness && (canManageProducts || canMoveStock || canViewCosts || canConfigureCompany))
		},
		{
			title: "Histórico de Vendas",
			url: "/vendas",
			shortcut: "Alt+5",
			icon: Receipt,
			visible: hasModule("sales") && (effectiveSuperadmin || canSell || cancelSaleMode !== "none")
		},
		{
			title: "Clientes & CRM",
			url: "/clientes",
			shortcut: "Alt+6",
			icon: HeartHandshake,
			visible: effectiveSuperadmin || hasPlanPro && (canSell || canViewCosts || canConfigureCompany || closeCashMode !== "none")
		},
		{
			title: "Controle de Caixa",
			url: "/caixa",
			shortcut: "Alt+7",
			icon: LayoutDashboard,
			visible: hasModule("cash") && (effectiveSuperadmin || canSell || closeCashMode !== "none")
		},
		{
			title: "Financeiro",
			url: "/financeiro",
			shortcut: "Alt+8",
			icon: Wallet,
			visible: hasModule("finance") && (effectiveSuperadmin || hasPlanBusiness && (canSell || closeCashMode !== "none"))
		},
		{
			title: "Relatórios",
			url: "/relatorios",
			shortcut: "Alt+9",
			icon: FileChartColumn,
			visible: effectiveSuperadmin || hasPlanPro && (canSell || canViewCosts || canConfigureCompany || closeCashMode !== "none")
		},
		{
			title: "Equipe & Permissões",
			url: "/usuarios",
			shortcut: "Alt+0",
			icon: Users,
			visible: effectiveSuperadmin || hasPlanPro && manageUsersMode !== "none"
		},
		{
			title: "Integrações & API",
			url: "/integracoes",
			shortcut: "Alt+I",
			icon: Plug,
			visible: effectiveSuperadmin || hasPlanEnterprise && canConfigureCompany
		},
		{
			title: "Módulo Fiscal",
			url: "/fiscal",
			shortcut: "Alt+F",
			icon: FileCheckCorner,
			visible: effectiveSuperadmin || hasPlanBusiness && fiscalIncluded && canConfigureCompany
		},
		{
			title: "Minha Assinatura",
			url: "/minha-assinatura",
			shortcut: "Alt+M",
			icon: CreditCard,
			visible: effectiveSuperadmin || canConfigureCompany
		},
		{
			title: "Implantação",
			url: "/onboarding",
			shortcut: "Alt+G",
			icon: Rocket,
			visible: effectiveSuperadmin || canConfigureCompany
		},
		{
			title: "Ajuda & Suporte",
			url: "/suporte",
			shortcut: "Alt+H",
			icon: LifeBuoy,
			visible: true
		},
		{
			title: "Superadmin",
			url: "/superadmin",
			shortcut: "Alt+S",
			icon: Crown,
			visible: effectiveSuperadmin
		}
	].filter((item) => item.visible);
	const currentPath = typeof window !== "undefined" ? window.location.pathname : "";
	const isRouteAllowed = currentPath === "/" || currentPath === "/superadmin" && effectiveSuperadmin || menuItems.some((item) => currentPath === item.url || currentPath.startsWith(`${item.url}/`));
	(0, import_react.useEffect)(() => {
		function onKeyDown(e) {
			if (e.altKey && (e.key === "b" || e.key === "B")) {
				e.preventDefault();
				toggleSidebar();
				return;
			}
			if (e.altKey && /^[0-9]$/.test(e.key)) {
				const idx = e.key === "0" ? 9 : Number(e.key) - 1;
				const target = menuItems[idx];
				if (target) {
					e.preventDefault();
					navigate({ to: target.url });
				}
			}
		}
		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [
		menuItems,
		navigate,
		toggleSidebar
	]);
	const isDark = theme === "dark";
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: `flex min-h-screen w-full transition-colors duration-150 ${isDark ? "bg-[#0a192f] text-slate-100" : "bg-slate-100 text-slate-900"}`,
		children: [
			mobileMenuOpen && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden",
				onClick: () => setMobileMenuOpen(false),
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("aside", {
				"aria-label": "Menu principal",
				className: `fixed inset-y-0 left-0 z-50 flex flex-col border-r transition-all duration-200 lg:static ${isDark ? "border-slate-800 bg-[#0d1e3d] text-white" : "border-slate-200 bg-white text-slate-900 shadow-sm"} ${sidebarCollapsed ? "lg:w-[76px]" : "lg:w-64"} w-72 ${mobileMenuOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}`,
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: `p-3.5 border-b flex items-center justify-between gap-2 ${isDark ? "border-slate-800 bg-[#0b1a36]" : "border-slate-200 bg-slate-50"}`,
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center gap-2.5 min-w-0",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Store, { className: "h-6 w-6 text-[#10b981] shrink-0" }), !sidebarCollapsed && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex flex-col min-w-0",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "font-bold text-sm uppercase tracking-wider truncate leading-tight",
										children: company?.name || "NexaPDV"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "text-[10px] text-[#10b981] font-semibold tracking-wide mt-0.5 uppercase truncate",
										children: permissions?.role_name || "Carregando perfil..."
									})]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: toggleSidebar,
								title: sidebarCollapsed ? "Expandir menu (Alt+B)" : "Recolher menu (Alt+B)",
								"aria-label": sidebarCollapsed ? "Expandir menu" : "Recolher menu",
								className: `hidden lg:inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition cursor-pointer ${isDark ? "text-slate-400 hover:bg-[#112240] hover:text-white" : "text-slate-500 hover:bg-slate-200 hover:text-slate-900"}`,
								children: sidebarCollapsed ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PanelLeftOpen, { className: "h-4 w-4" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PanelLeftClose, { className: "h-4 w-4" })
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
								type: "button",
								onClick: () => setMobileMenuOpen(false),
								"aria-label": "Fechar menu",
								className: "lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:text-white",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(X, { className: "h-5 w-5" })
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("nav", {
						className: "flex-1 overflow-y-auto p-2.5 space-y-1",
						children: [!sidebarCollapsed && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-slate-400 text-[11px] px-2.5 py-1.5 uppercase tracking-widest font-semibold",
							children: "Navegação"
						}), menuItems.map((item) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
							to: item.url,
							onClick: () => setMobileMenuOpen(false),
							title: `${item.title} (${item.shortcut})`,
							className: `flex items-center gap-3 rounded-xl px-3 min-h-[46px] text-sm font-medium transition-colors ${sidebarCollapsed ? "lg:justify-center lg:px-0" : "justify-between"} ${isDark ? "text-slate-300 hover:bg-[#112240] hover:text-white" : "text-slate-700 hover:bg-slate-100 hover:text-slate-950"}`,
							activeProps: { className: "!bg-[#10b981] !text-white font-semibold shadow-sm" },
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
								className: "flex items-center gap-3 min-w-0",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(item.icon, { className: "h-5 w-5 shrink-0" }), !sidebarCollapsed && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "truncate",
									children: item.title
								})]
							}), !sidebarCollapsed && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "hidden xl:inline text-[10px] font-mono opacity-65",
								children: item.shortcut
							})]
						}, item.title))]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
						to: "/site",
						title: "Ver Site Comercial",
						className: `flex items-center w-full min-h-[42px] rounded-md px-3 font-medium text-sm transition-colors ${sidebarCollapsed ? "lg:justify-center lg:px-0" : "justify-start"} ${isDark ? "text-slate-300 hover:text-white hover:bg-[#112240]" : "text-slate-700 hover:text-slate-950 hover:bg-slate-200"}`,
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Globe, { className: `h-4 w-4 text-[#10b981] shrink-0 ${sidebarCollapsed ? "" : "mr-2.5"}` }), !sidebarCollapsed && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Site Comercial" })]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: `p-3 border-t space-y-1.5 ${isDark ? "border-slate-800 bg-[#0b1a36]" : "border-slate-200 bg-slate-50"}`,
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								type: "button",
								variant: "ghost",
								onClick: toggleTheme,
								title: isDark ? "Alternar para Tema Claro" : "Alternar para Tema Escuro",
								className: `w-full min-h-[42px] font-medium text-sm ${sidebarCollapsed ? "lg:justify-center lg:px-0" : "justify-start"} ${isDark ? "text-slate-300 hover:text-white hover:bg-[#112240]" : "text-slate-700 hover:text-slate-950 hover:bg-slate-200"}`,
								children: [isDark ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Sun, { className: `h-4 w-4 text-amber-400 shrink-0 ${sidebarCollapsed ? "" : "mr-2.5"}` }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Moon, { className: `h-4 w-4 text-slate-700 shrink-0 ${sidebarCollapsed ? "" : "mr-2.5"}` }), !sidebarCollapsed && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: isDark ? "Tema Claro" : "Tema Escuro" })]
							}),
							canConfigureCompany && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								type: "button",
								variant: "ghost",
								title: "Configurar Empresa",
								className: `w-full min-h-[42px] font-medium text-sm ${sidebarCollapsed ? "lg:justify-center lg:px-0" : "justify-start"} ${isDark ? "text-slate-300 hover:text-white hover:bg-[#112240]" : "text-slate-700 hover:text-slate-950 hover:bg-slate-200"}`,
								onClick: () => {
									setNewPin("");
									setConfirmPassword("");
									setConfigOpen(true);
								},
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Settings, { className: `h-4 w-4 text-[#10b981] shrink-0 ${sidebarCollapsed ? "" : "mr-2.5"}` }), !sidebarCollapsed && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Configurar Empresa" })]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								type: "button",
								variant: "ghost",
								title: "Sair do Sistema",
								className: `w-full min-h-[42px] text-slate-400 hover:text-destructive hover:bg-destructive/10 font-medium text-sm ${sidebarCollapsed ? "lg:justify-center lg:px-0" : "justify-start"}`,
								onClick: handleLogout,
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(LogOut, { className: `h-4 w-4 shrink-0 ${sidebarCollapsed ? "" : "mr-2.5"}` }), !sidebarCollapsed && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "Sair do Sistema" })]
							})
						]
					})
				]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex-1 flex flex-col min-w-0",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("header", {
					className: `sticky top-0 z-30 flex items-center justify-between gap-3 border-b px-4 py-2.5 lg:px-6 ${isDark ? "border-slate-800/80 bg-[#0a192f]/95 backdrop-blur-xs" : "border-slate-200 bg-white/95 backdrop-blur-xs"}`,
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center gap-2.5 min-w-0",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "button",
							variant: "outline",
							size: "sm",
							onClick: () => setMobileMenuOpen(true),
							"aria-label": "Abrir menu de navegação",
							className: "lg:hidden h-10 px-3",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Menu, { className: "h-5 w-5 mr-1.5" }), "Menu"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", {
							className: "text-xs font-semibold uppercase tracking-wider opacity-75 truncate",
							children: [
								company?.name || "NexaPDV",
								" · ",
								permissions?.role_name || "Operador"
							]
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "flex items-center gap-2",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(OfflineSyncIndicator, {})
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("main", {
					className: "flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto nexa-animate-in",
					children: isRouteAllowed ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Outlet, {}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "max-w-lg mx-auto mt-12 rounded-2xl border border-slate-800 bg-[#0d1e3d] p-8 text-center space-y-4",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { className: "w-12 h-12 text-amber-400 mx-auto" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
								className: "text-xl font-bold text-white",
								children: "Recurso não disponível para seu plano ou cargo"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
								className: "text-sm text-slate-400",
								children: [
									"Seu plano atual (",
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
										className: "uppercase font-semibold text-emerald-400",
										children: planCode
									}),
									") ou seu perfil de acesso não inclui esta tela."
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex justify-center gap-3 pt-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									type: "button",
									onClick: () => navigate({ to: "/pdv" }),
									className: "bg-[#10b981] hover:bg-[#0d9488] text-white",
									children: "Ir para o PDV"
								}), canConfigureCompany && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									type: "button",
									variant: "outline",
									onClick: () => navigate({ to: "/minha-assinatura" }),
									children: "Ver Planos"
								})]
							})
						]
					})
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
				open: configOpen,
				onOpenChange: (open) => {
					if (!savingConfig) setConfigOpen(open);
				},
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
					className: "bg-[#0d1e3d] border-slate-800 text-white max-w-2xl max-h-[90vh] overflow-y-auto",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogTitle, {
							className: "text-2xl font-bold uppercase tracking-wide text-white",
							children: "Configurações do NexaPDV"
						}) }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-4 py-2",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											htmlFor: "companyName",
											className: "text-slate-300 text-sm",
											children: "Nome do Estabelecimento Comercial"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											id: "companyName",
											value: newName,
											onChange: (e) => setNewName(e.target.value),
											placeholder: "Ex: Bar do Naldo, Adega Central...",
											className: "bg-[#071329] border-slate-800 text-white placeholder-slate-500 focus:border-[#10b981] h-11"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
											className: "text-[11px] text-slate-400 font-light mt-1",
											children: "Nome exibido na barra lateral e nos comprovantes."
										})
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "border-t border-slate-800 pt-4 space-y-1.5",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
										className: "text-slate-200 text-sm font-semibold",
										children: "Segmento Contratado"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "rounded-lg bg-[#071329] border border-slate-800 p-3 text-xs text-slate-300 space-y-2",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
												className: "font-bold text-[#10b981] text-sm",
												children: segmentDef.label
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
												className: "text-slate-400",
												children: segmentDef.description
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
												className: "pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
													className: "text-[11px] text-slate-500",
													children: "Deseja mudar de ramo ou ativar novos módulos?"
												}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
													type: "button",
													size: "sm",
													variant: "outline",
													className: "h-7 text-xs border-[#10b981]/50 text-[#10b981] hover:bg-[#10b981]/10",
													onClick: () => {
														setConfigOpen(false);
														window.location.href = "/suporte?tab=chamados&categoria=segmento&assunto=Solicita%C3%A7%C3%A3o%20de%20Altera%C3%A7%C3%A3o%20de%20Segmento";
													},
													children: "Solicitar Alteração de Segmento"
												})]
											})
										]
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "border-t border-slate-800 pt-4 space-y-3",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex items-center justify-between",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Label, {
												htmlFor: "managerPin",
												className: "text-slate-200 text-sm font-semibold flex items-center gap-1.5",
												children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldCheck, { className: "h-4 w-4 text-[#10b981]" }), "PIN do Gerente (Estornos)"]
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
												className: "text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300",
												children: company?.manager_pin ? "PIN Cadastrado" : "Não definido"
											})]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											id: "managerPin",
											type: "password",
											inputMode: "numeric",
											maxLength: 8,
											value: newPin,
											onChange: (e) => setNewPin(e.target.value.replace(/\D/g, "")),
											placeholder: "Novo PIN (4 a 8 números) — deixe vazio para manter",
											className: "bg-[#071329] border-slate-800 text-white placeholder-slate-500 focus:border-[#10b981] h-10"
										}),
										newPin.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "space-y-2 rounded-lg bg-[#071329] border border-slate-800 p-3",
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
													className: "text-[11px] text-amber-400 font-medium",
													children: "Para sua segurança, confirme seu e-mail e senha de login para gravar o novo PIN:"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
													type: "email",
													value: confirmEmail,
													onChange: (e) => setConfirmEmail(e.target.value),
													placeholder: "Seu e-mail de login",
													className: "bg-[#0d1e3d] border-slate-700 text-white h-9 text-sm"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
													type: "password",
													value: confirmPassword,
													onChange: (e) => setConfirmPassword(e.target.value),
													placeholder: "Sua senha de acesso ao sistema",
													className: "bg-[#0d1e3d] border-slate-700 text-white h-9 text-sm"
												})
											]
										})
									]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "border-t border-slate-800 pt-4 text-slate-100",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DesktopStationPanel, {})
								})
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							variant: "secondary",
							disabled: savingConfig,
							onClick: () => setConfigOpen(false),
							className: "bg-slate-800 text-white hover:bg-slate-700 border-0",
							children: "Cancelar"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							onClick: handleSaveConfig,
							disabled: savingConfig,
							className: "bg-[#10b981] hover:bg-[#0d9488] text-white font-bold uppercase",
							children: savingConfig ? "Validando..." : "Salvar Alterações"
						})] })
					]
				})
			})
		]
	});
}
//#endregion
export { AuthenticatedLayout as component };
