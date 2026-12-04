import { r as __toESM } from "../_runtime.mjs";
import { n as getCurrentCompanyId, r as supabase } from "./client-DFD_BGiH.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { t as Input } from "./input-DUWl3pXP.mjs";
import { t as Label } from "./label-CCzcfsNp.mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { At as FileCodeCorner, Ft as Download, Jt as CircleCheck, M as Send, Wt as ClipboardCheck, j as Settings2, jt as FileCheckCorner, k as ShieldAlert, m as TriangleAlert, mn as Ban, y as Tags } from "../_libs/lucide-react.mjs";
import { i as useQueryClient, n as useQuery } from "../_libs/tanstack__react-query.mjs";
import { t as Badge } from "./badge-D38b0D5K.mjs";
import { c as printFiscalDanfe, d as validateFiscalReadiness, i as issueFiscalDocument, l as saveFiscalSettings, n as downloadXmlFile, o as listFiscalDocuments, r as getFiscalSettings, s as listProductFiscalProfiles, t as cancelFiscalDocument, u as saveProductFiscalProfile } from "./fiscal.service-WKqS6GJB.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/fiscal-T7WZKwK0.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var BRAZIL_UFS = [
	"AC",
	"AL",
	"AP",
	"AM",
	"BA",
	"CE",
	"DF",
	"ES",
	"GO",
	"MA",
	"MT",
	"MS",
	"MG",
	"PA",
	"PB",
	"PR",
	"PE",
	"PI",
	"RJ",
	"RN",
	"RS",
	"RO",
	"RR",
	"SC",
	"SP",
	"SE",
	"TO"
];
function FiscalModulePage() {
	const qc = useQueryClient();
	const [tab, setTab] = (0, import_react.useState)("settings");
	const [draft, setDraft] = (0, import_react.useState)(null);
	const [savingSettings, setSavingSettings] = (0, import_react.useState)(false);
	const [editingProductId, setEditingProductId] = (0, import_react.useState)("");
	const [ncmInput, setNcmInput] = (0, import_react.useState)("22021000");
	const [cestInput, setCestInput] = (0, import_react.useState)("");
	const [cfopInput, setCfopInput] = (0, import_react.useState)("5102");
	const [csosnInput, setCsosnInput] = (0, import_react.useState)("102");
	const [originInput, setOriginInput] = (0, import_react.useState)(0);
	const [testDocModel, setTestDocModel] = (0, import_react.useState)("65");
	const [testCustomerDoc, setTestCustomerDoc] = (0, import_react.useState)("");
	const [testAmount, setTestAmount] = (0, import_react.useState)("25.00");
	const [issuingTest, setIssuingTest] = (0, import_react.useState)(false);
	const [cancellingDoc, setCancellingDoc] = (0, import_react.useState)(null);
	const [cancelReason, setCancelReason] = (0, import_react.useState)("");
	const [cancellingLoading, setCancellingLoading] = (0, import_react.useState)(false);
	const { data: company } = useQuery({
		queryKey: ["current-company-fiscal"],
		queryFn: async () => {
			const id = await getCurrentCompanyId();
			if (!id) return null;
			const { data } = await supabase.from("companies").select("id, name").eq("id", id).maybeSingle();
			return data;
		}
	});
	const companyId = company?.id || "";
	const { data: settingsData } = useQuery({
		queryKey: ["fiscal-settings"],
		queryFn: async () => {
			const companyId = await getCurrentCompanyId();
			if (!companyId) return null;
			return getFiscalSettings(companyId);
		},
		staleTime: Infinity,
		refetchOnWindowFocus: false,
		refetchOnReconnect: false
	});
	const { data: products = [] } = useQuery({
		queryKey: ["fiscal-products", companyId],
		queryFn: async () => {
			const { data } = await supabase.from("products").select("id, name, price, sku, barcode").eq("company_id", companyId).order("name");
			return data || [];
		},
		enabled: Boolean(companyId)
	});
	const { data: fiscalProfiles = [] } = useQuery({
		queryKey: ["product-fiscal-profiles", companyId],
		queryFn: () => listProductFiscalProfiles(companyId),
		enabled: Boolean(companyId)
	});
	const { data: documents = [] } = useQuery({
		queryKey: ["fiscal-documents", companyId],
		queryFn: () => listFiscalDocuments(companyId),
		enabled: Boolean(companyId)
	});
	const current = draft ?? settingsData;
	const readinessIssues = current ? validateFiscalReadiness(current, testDocModel) : [];
	async function handleSaveSettings() {
		if (!current) return;
		setSavingSettings(true);
		try {
			await saveFiscalSettings(current);
			qc.setQueryData(["fiscal-settings"], current);
			setDraft(current);
			toast.success("Configurações fiscais salvas!");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Erro ao salvar configurações fiscais.");
		} finally {
			setSavingSettings(false);
		}
	}
	async function handleSaveProductTax() {
		if (!companyId || !editingProductId) {
			toast.error("Selecione um produto para configurar a tributação.");
			return;
		}
		try {
			await saveProductFiscalProfile({
				company_id: companyId,
				product_id: editingProductId,
				ncm: ncmInput,
				cest: cestInput || null,
				cfop_internal: cfopInput,
				cfop_interstate: cfopInput.startsWith("5") ? `6${cfopInput.slice(1)}` : "6102",
				origin_code: originInput,
				csosn: csosnInput,
				cst_icms: "00",
				icms_rate: 0,
				pis_cst: "49",
				cofins_cst: "49"
			});
			qc.invalidateQueries({ queryKey: ["product-fiscal-profiles", companyId] });
			toast.success("Tributação fiscal do produto salva!");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Erro ao salvar tributação.");
		}
	}
	async function handleIssueFiscalTest() {
		if (!companyId || !current) return;
		const issues = validateFiscalReadiness(current, testDocModel);
		if (issues.length > 0) {
			toast.error(issues[0]);
			return;
		}
		setIssuingTest(true);
		try {
			const amount = parseFloat(testAmount) || 25;
			const sampleProd = products[0];
			const sampleProfile = fiscalProfiles.find((p) => p.product_id === sampleProd?.id);
			const doc = await issueFiscalDocument({
				companyId,
				docModel: testDocModel,
				customerDocument: testCustomerDoc,
				customerName: testCustomerDoc ? "CONSUMIDOR IDENTIFICADO" : void 0,
				totalAmount: amount,
				items: [{
					code: sampleProd?.sku || "001",
					name: sampleProd?.name || "MERCADORIA TESTE HOMOLOGACAO",
					ncm: sampleProfile?.ncm || "22021000",
					cfop: sampleProfile?.cfop_internal || "5102",
					origin_code: sampleProfile?.origin_code ?? 0,
					csosn: sampleProfile?.csosn || "102",
					qty: 1,
					unit_price: amount,
					total: amount
				}]
			});
			qc.invalidateQueries({ queryKey: ["fiscal-documents", companyId] });
			qc.invalidateQueries({ queryKey: ["fiscal-settings"] });
			setDraft(null);
			toast.success(`${doc.doc_model === "65" ? "NFC-e" : "NF-e"} nº ${doc.doc_number} autorizada com sucesso!`);
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Erro ao emitir documento fiscal.");
		} finally {
			setIssuingTest(false);
		}
	}
	async function handleConfirmCancel() {
		if (!companyId || !cancellingDoc) return;
		setCancellingLoading(true);
		try {
			await cancelFiscalDocument({
				companyId,
				documentId: cancellingDoc.id,
				reason: cancelReason
			});
			qc.invalidateQueries({ queryKey: ["fiscal-documents", companyId] });
			toast.success("Documento fiscal cancelado com evento 110111 registrado!");
			setCancellingDoc(null);
			setCancelReason("");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Erro ao cancelar nota.");
		} finally {
			setCancellingLoading(false);
		}
	}
	const TABS = [
		{
			id: "settings",
			label: "Emitente & Certificado A1",
			icon: Settings2
		},
		{
			id: "products",
			label: "Tributação de Produtos",
			icon: Tags
		},
		{
			id: "documents",
			label: "Notas Emitidas & XML",
			icon: FileCodeCorner
		},
		{
			id: "checklist",
			label: "Checklist Contábil",
			icon: ClipboardCheck
		}
	];
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-6 p-4 md:p-6 max-w-6xl mx-auto",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-start justify-between gap-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileCheckCorner, { className: "h-6 w-6 text-primary" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "text-2xl font-bold tracking-tight",
						children: "Módulo Fiscal Brasileiro (NFC-e / NF-e)"
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-sm text-muted-foreground mt-1",
					children: "Emissão fiscal eletrônica separada dos comprovantes não fiscais do PDV, isolada por estabelecimento, regime tributário e UF."
				})] }), current && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
						variant: current.fiscal_enabled ? "default" : "secondary",
						children: current.fiscal_enabled ? "Módulo Fiscal Ativo" : "Apenas Não-Fiscal"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
						variant: "outline",
						children: current.environment === "production" ? "PRODUÇÃO SEFAZ" : "HOMOLOGAÇÃO (TESTES)"
					})]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs flex items-start gap-2.5",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShieldAlert, { className: "h-4 w-4 text-amber-500 shrink-0 mt-0.5" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: "Separação Legal Garantida:" }), " Os recibos térmicos comuns do caixa continuam sendo comprovantes não fiscais. A emissão opcional de NFC-e (Modelo 65) e NF-e (Modelo 55) — acionada no PDV, no Histórico de Vendas ou diretamente aqui — passa exclusivamente por este módulo após configuração e certificado digital A1 válido."] })]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "flex flex-wrap gap-2 border-b pb-3",
				children: TABS.map((t) => {
					const Icon = t.icon;
					return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						type: "button",
						size: "sm",
						variant: tab === t.id ? "default" : "outline",
						onClick: () => setTab(t.id),
						className: "gap-1.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Icon, { className: "h-4 w-4" }), t.label]
					}, t.id);
				})
			}),
			tab === "settings" && current && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-5 space-y-4",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex flex-wrap items-center justify-between gap-3 border-b pb-3",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
									className: "text-base font-bold",
									children: "1. Ativação, Ambiente & Provedor Fiscal"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-xs text-muted-foreground",
									children: "Configure apenas para estabelecimentos que exigem emissão fiscal eletrônica."
								})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
									className: "flex items-center gap-2 text-xs font-bold cursor-pointer",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
										type: "checkbox",
										checked: current.fiscal_enabled,
										onChange: (e) => setDraft({
											...current,
											fiscal_enabled: e.target.checked
										})
									}), "Ativar Emissão Fiscal neste Estabelecimento"]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid gap-3 sm:grid-cols-3 text-xs",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Ambiente SEFAZ"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
											className: "w-full rounded-md border bg-background px-2.5 py-2 text-xs",
											value: current.environment,
											onChange: (e) => setDraft({
												...current,
												environment: e.target.value
											}),
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "homologation",
												children: "Homologação (Sem validade jurídica)"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "production",
												children: "Produção (Validade Fiscal SEFAZ)"
											})]
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Provedor Fiscal Integrado"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
											className: "w-full rounded-md border bg-background px-2.5 py-2 text-xs",
											value: current.provider,
											onChange: (e) => setDraft({
												...current,
												provider: e.target.value
											}),
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
													value: "focus_nfe",
													children: "Focus NFe API"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
													value: "nuvem_fiscal",
													children: "Nuvem Fiscal API"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
													value: "plugnotas",
													children: "PlugNotas / TecnoSpeed"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
													value: "sandbox_local",
													children: "Simulador Homologação Interno"
												})
											]
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Regime Tributário (CRT)"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
											className: "w-full rounded-md border bg-background px-2.5 py-2 text-xs",
											value: current.tax_regime,
											onChange: (e) => setDraft({
												...current,
												tax_regime: e.target.value
											}),
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
													value: "mei",
													children: "MEI (Microempreendedor Individual)"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
													value: "simples_nacional",
													children: "Simples Nacional (CRT 1)"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
													value: "simples_excesso",
													children: "Simples Nacional - Excesso Sublimite"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
													value: "lucro_presumido",
													children: "Lucro Presumido (CRT 3)"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
													value: "lucro_real",
													children: "Lucro Real (CRT 3)"
												})
											]
										})]
									})
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "grid gap-3 sm:grid-cols-4 text-xs",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "CNPJ do Emitente"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											value: current.cnpj,
											onChange: (e) => setDraft({
												...current,
												cnpj: e.target.value
											}),
											placeholder: "00.000.000/0001-00",
											className: "h-9 text-xs"
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Inscrição Estadual (IE)"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											value: current.ie,
											onChange: (e) => setDraft({
												...current,
												ie: e.target.value
											}),
											placeholder: "Ex: 110042490114",
											className: "h-9 text-xs"
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "UF (Estado SEFAZ)"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
											className: "w-full rounded-md border bg-background px-2.5 py-2 text-xs",
											value: current.uf,
											onChange: (e) => setDraft({
												...current,
												uf: e.target.value
											}),
											children: BRAZIL_UFS.map((uf) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: uf,
												children: uf
											}, uf))
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Código IBGE Município"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											value: current.city_ibge_code || "",
											onChange: (e) => setDraft({
												...current,
												city_ibge_code: e.target.value
											}),
											placeholder: "Ex: 3550308 (São Paulo)",
											className: "h-9 text-xs"
										})]
									})
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
									className: "text-xs",
									children: "Razão Social Oficial (conforme CNPJ)"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: current.legal_name,
									onChange: (e) => setDraft({
										...current,
										legal_name: e.target.value
									}),
									placeholder: "Ex: COMERCIO DE ALIMENTOS LTDA",
									className: "h-9 text-xs"
								})]
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "grid gap-5 md:grid-cols-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "rounded-2xl border bg-card p-5 space-y-3 text-xs",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
									className: "text-sm font-bold",
									children: "2. Parâmetros NFC-e (Mod. 65) & NF-e (Mod. 55)"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "grid grid-cols-2 gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "ID Token CSC (SEFAZ)"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											value: current.nfce_csc_id || "",
											onChange: (e) => setDraft({
												...current,
												nfce_csc_id: e.target.value
											}),
											placeholder: "Ex: 000001",
											className: "h-8 text-xs"
										})]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Código CSC NFC-e"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											type: "password",
											value: current.nfce_csc_token || "",
											onChange: (e) => setDraft({
												...current,
												nfce_csc_token: e.target.value
											}),
											placeholder: "Token fornecido pela SEFAZ",
											className: "h-8 text-xs"
										})]
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "grid grid-cols-4 gap-2 pt-1",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-[11px]",
											children: "Série NFC-e"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											type: "number",
											value: current.nfce_series,
											onChange: (e) => setDraft({
												...current,
												nfce_series: Number(e.target.value) || 1
											}),
											className: "h-8 text-xs"
										})] }),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-[11px]",
											children: "Próx. NFC-e"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											type: "number",
											value: current.nfce_next_number,
											onChange: (e) => setDraft({
												...current,
												nfce_next_number: Number(e.target.value) || 1
											}),
											className: "h-8 text-xs"
										})] }),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-[11px]",
											children: "Série NF-e"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											type: "number",
											value: current.nfe_series,
											onChange: (e) => setDraft({
												...current,
												nfe_series: Number(e.target.value) || 1
											}),
											className: "h-8 text-xs"
										})] }),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-[11px]",
											children: "Próx. NF-e"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											type: "number",
											value: current.nfe_next_number,
											onChange: (e) => setDraft({
												...current,
												nfe_next_number: Number(e.target.value) || 1
											}),
											className: "h-8 text-xs"
										})] })
									]
								})
							]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "rounded-2xl border bg-card p-5 space-y-3 text-xs",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", {
									className: "text-sm font-bold",
									children: "3. Certificado Digital ICP-Brasil (Modelo A1)"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "grid grid-cols-2 gap-2",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Status do Certificado A1"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
											className: "w-full rounded-md border bg-background px-2 py-1.5 text-xs",
											value: current.cert_status,
											onChange: (e) => setDraft({
												...current,
												cert_status: e.target.value
											}),
											children: [
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
													value: "missing",
													children: "Não instalado"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
													value: "valid",
													children: "Válido e Instalado no Provedor"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
													value: "expiring_soon",
													children: "Vencendo em breve (< 30 dias)"
												}),
												/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
													value: "expired",
													children: "Vencido (Bloqueia emissão)"
												})
											]
										})]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "space-y-1",
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-xs",
											children: "Validade do Certificado"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
											type: "date",
											value: current.cert_expires_at || "",
											onChange: (e) => setDraft({
												...current,
												cert_expires_at: e.target.value || null
											}),
											className: "h-8 text-xs"
										})]
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
										className: "text-xs",
										children: "Titular / CN do Certificado"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										value: current.cert_subject || "",
										onChange: (e) => setDraft({
											...current,
											cert_subject: e.target.value
										}),
										placeholder: "Ex: CN=EMPRESA LTDA:00000000000100",
										className: "h-8 text-xs"
									})]
								})
							]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						onClick: handleSaveSettings,
						disabled: savingSettings,
						children: savingSettings ? "Salvando..." : "Salvar Configurações Fiscais"
					})
				]
			}),
			tab === "products" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-5",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-2xl border bg-card p-5 space-y-4 text-xs",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-base font-bold",
							children: "Classificação Fiscal por Produto (NCM, CFOP e CSOSN)"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid gap-3 sm:grid-cols-6",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "sm:col-span-2 space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
										className: "text-xs",
										children: "Produto"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
										className: "w-full rounded-md border bg-background px-2.5 py-2 text-xs",
										value: editingProductId,
										onChange: (e) => {
											const id = e.target.value;
											setEditingProductId(id);
											const found = fiscalProfiles.find((p) => p.product_id === id);
											if (found) {
												setNcmInput(found.ncm);
												setCestInput(found.cest || "");
												setCfopInput(found.cfop_internal);
												setCsosnInput(found.csosn);
												setOriginInput(found.origin_code);
											}
										},
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "",
											children: "Selecione um produto..."
										}), products.map((p) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: p.id,
											children: p.name
										}, p.id))]
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
										className: "text-xs",
										children: "NCM (8 dígitos)"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										value: ncmInput,
										onChange: (e) => setNcmInput(e.target.value.replace(/\D/g, "").slice(0, 8)),
										placeholder: "22021000",
										className: "h-9 font-mono text-xs"
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
										className: "text-xs",
										children: "CFOP Interno"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										value: cfopInput,
										onChange: (e) => setCfopInput(e.target.value.replace(/\D/g, "").slice(0, 4)),
										placeholder: "5102",
										className: "h-9 font-mono text-xs"
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
										className: "text-xs",
										children: "CSOSN / CST"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
										className: "w-full rounded-md border bg-background px-2 py-2 text-xs",
										value: csosnInput,
										onChange: (e) => setCsosnInput(e.target.value),
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "102",
												children: "102 - Trib. sem crédito"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "101",
												children: "101 - Trib. com crédito"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "500",
												children: "500 - ICMS cobrado por ST"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "300",
												children: "300 - Imune"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "400",
												children: "400 - Não tributada"
											})
										]
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
										className: "text-xs",
										children: "Origem"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
										className: "w-full rounded-md border bg-background px-2 py-2 text-xs",
										value: originInput,
										onChange: (e) => setOriginInput(Number(e.target.value)),
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: 0,
												children: "0 - Nacional"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: 1,
												children: "1 - Estrang. Imp. Direta"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: 2,
												children: "2 - Estrang. Merc. Interno"
											})
										]
									})]
								})
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							size: "sm",
							onClick: handleSaveProductTax,
							children: "Salvar Tributação do Produto"
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "rounded-2xl border bg-card divide-y text-xs",
					children: products.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "p-4 text-muted-foreground",
						children: "Nenhum produto cadastrado."
					}) : products.map((prod) => {
						const prof = fiscalProfiles.find((f) => f.product_id === prod.id);
						return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-wrap items-center justify-between gap-2 p-3.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "font-semibold",
								children: prod.name
							}), prof ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "font-mono text-muted-foreground",
								children: [
									"NCM: ",
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: prof.ncm }),
									" • CFOP: ",
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: prof.cfop_internal }),
									" • CSOSN:",
									" ",
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: prof.csosn })
								]
							}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
								variant: "secondary",
								children: "Pendente de classificação fiscal"
							})]
						}, prod.id);
					})
				})]
			}),
			tab === "documents" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "space-y-5 text-xs",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-5 space-y-3",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-base font-bold",
							children: "Emissão Avulsa / Teste de Homologação (NFC-e / NF-e)"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid gap-3 sm:grid-cols-4",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
										className: "text-xs",
										children: "Modelo Fiscal"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
										className: "w-full rounded-md border bg-background px-2.5 py-2 text-xs",
										value: testDocModel,
										onChange: (e) => setTestDocModel(e.target.value),
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "65",
											children: "NFC-e (Modelo 65 - Consumidor)"
										}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "55",
											children: "NF-e (Modelo 55 - Danfe)"
										})]
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
										className: "text-xs",
										children: "CPF / CNPJ Destinatário (Opcional)"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										value: testCustomerDoc,
										onChange: (e) => setTestCustomerDoc(e.target.value),
										placeholder: "Somente números",
										className: "h-9 text-xs"
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
										className: "text-xs",
										children: "Valor Total (R$)"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										type: "number",
										step: "0.01",
										value: testAmount,
										onChange: (e) => setTestAmount(e.target.value),
										className: "h-9 text-xs"
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "flex items-end",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
										className: "w-full gap-1.5",
										disabled: issuingTest,
										onClick: handleIssueFiscalTest,
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Send, { className: "h-4 w-4" }), issuingTest ? "Transmitindo..." : "Emitir Documento"]
									})
								})
							]
						})]
					}),
					cancellingDoc && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border border-destructive/50 bg-destructive/10 p-4 space-y-3",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "font-bold text-destructive",
								children: [
									"Cancelar ",
									cancellingDoc.doc_model === "65" ? "NFC-e" : "NF-e",
									" nº ",
									cancellingDoc.doc_number,
									" (Evento SEFAZ 110111)"
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								value: cancelReason,
								onChange: (e) => setCancelReason(e.target.value),
								placeholder: "Justificativa do cancelamento (mínimo 15 caracteres)...",
								className: "h-9 text-xs bg-background"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									size: "sm",
									variant: "destructive",
									disabled: cancellingLoading,
									onClick: handleConfirmCancel,
									children: cancellingLoading ? "Cancelando..." : "Confirmar Cancelamento SEFAZ"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									size: "sm",
									variant: "ghost",
									onClick: () => setCancellingDoc(null),
									children: "Fechar"
								})]
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "rounded-2xl border bg-card divide-y",
						children: documents.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "p-4 text-muted-foreground",
							children: "Nenhum documento fiscal emitido ainda."
						}) : documents.map((doc) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-wrap items-center justify-between gap-3 p-4",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-1",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "font-bold flex items-center gap-2",
										children: [
											doc.doc_model === "65" ? "NFC-e" : "NF-e",
											" #",
											doc.doc_number,
											" (Série ",
											doc.series,
											")",
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
												variant: doc.status === "authorized" ? "default" : "destructive",
												children: doc.status === "authorized" ? "AUTORIZADA" : "CANCELADA"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
												variant: "outline",
												children: doc.environment === "production" ? "Produção" : "Homologação"
											})
										]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "font-mono text-[11px] text-muted-foreground",
										children: ["Chave: ", doc.access_key]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-muted-foreground",
										children: [
											"Protocolo: ",
											doc.protocol_number,
											" • Valor: ",
											/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("strong", { children: ["R$ ", Number(doc.total_amount).toFixed(2)] })
										]
									})
								]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex flex-wrap gap-2",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
										size: "sm",
										variant: "secondary",
										onClick: () => printFiscalDanfe(doc, current ?? void 0),
										children: "Imprimir DANFE"
									}),
									doc.xml_authorized && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
										size: "sm",
										variant: "outline",
										onClick: () => downloadXmlFile(`${doc.doc_model === "65" ? "NFCe" : "NFe"}_${doc.access_key}.xml`, doc.xml_authorized),
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Download, { className: "h-3.5 w-3.5 mr-1" }), "XML Autorizado"]
									}),
									doc.xml_cancellation && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
										size: "sm",
										variant: "outline",
										onClick: () => downloadXmlFile(`CANCELAMENTO_${doc.access_key}.xml`, doc.xml_cancellation),
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Download, { className: "h-3.5 w-3.5 mr-1" }), "XML Cancelamento"]
									}),
									doc.status === "authorized" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
										size: "sm",
										variant: "ghost",
										className: "text-destructive hover:text-destructive",
										onClick: () => {
											setCancellingDoc(doc);
											setCancelReason("");
										},
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Ban, { className: "h-3.5 w-3.5 mr-1" }), "Cancelar Nota"]
									})
								]
							})]
						}, doc.id))
					})
				]
			}),
			tab === "checklist" && current && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border bg-card p-5 space-y-4 text-xs",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "text-base font-bold",
						children: "Checklist de Prontidão Fiscal & Contábil"
					}),
					readinessIssues.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 flex items-center gap-2 text-emerald-500 font-semibold",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "h-5 w-5 shrink-0" }), "Todos os pré-requisitos técnicos do emitente e certificado A1 estão preenchidos!"]
					}) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 space-y-1.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "font-bold text-amber-500 flex items-center gap-1.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(TriangleAlert, { className: "h-4 w-4" }), "Pendências antes de liberar emissão em Produção:"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", {
							className: "list-disc pl-5 space-y-1",
							children: readinessIssues.map((iss) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("li", { children: iss }, iss))
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "grid gap-3 sm:grid-cols-2 pt-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
								className: "text-xs",
								children: "Contador Responsável pela Validação Tributária"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								value: current.accountant_name || "",
								onChange: (e) => setDraft({
									...current,
									accountant_name: e.target.value
								}),
								placeholder: "Nome do contador ou escritório contábil",
								className: "h-9 text-xs"
							})]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
								className: "text-xs",
								children: "Registro CRC do Contador"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								value: current.accountant_crc || "",
								onChange: (e) => setDraft({
									...current,
									accountant_crc: e.target.value
								}),
								placeholder: "Ex: 1SP123456/O-0",
								className: "h-9 text-xs"
							})]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
						className: "flex items-center gap-2 font-semibold cursor-pointer",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
							type: "checkbox",
							checked: current.accountant_validated,
							onChange: (e) => setDraft({
								...current,
								accountant_validated: e.target.checked
							})
						}), "Confirmo que NCM, CFOP, CSOSN/CST e regime tributário foram validados com o contador."]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
						size: "sm",
						onClick: handleSaveSettings,
						children: "Salvar Validação Contábil"
					})
				]
			})
		]
	});
}
//#endregion
export { FiscalModulePage as component };
