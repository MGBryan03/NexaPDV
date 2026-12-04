import { r as __toESM } from "../_runtime.mjs";
import { n as getCurrentCompanyId, r as supabase } from "./client-DFD_BGiH.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { t as Input } from "./input-DUWl3pXP.mjs";
import { t as Label } from "./label-CCzcfsNp.mjs";
import { x as useNavigate } from "../_libs/@tanstack/react-router+[...].mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { Dt as FileSpreadsheet, Ft as Download, Jt as CircleCheck, R as Rocket, S as Store, d as Upload, hn as ArrowRight, ln as Building2 } from "../_libs/lucide-react.mjs";
import { i as useQueryClient } from "../_libs/tanstack__react-query.mjs";
import { t as Badge } from "./badge-D38b0D5K.mjs";
import { a as saveReceiptSettings, r as fetchReceiptSettings } from "./receipt.repository-DDZuFJQ5.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/onboarding-DmvUvmBl.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function OnboardingWizardPage() {
	const navigate = useNavigate();
	const [companyId, setCompanyId] = (0, import_react.useState)("");
	const [step, setStep] = (0, import_react.useState)(1);
	const [savingStore, setSavingStore] = (0, import_react.useState)(false);
	const [storeName, setStoreName] = (0, import_react.useState)("");
	const [phone, setPhone] = (0, import_react.useState)("");
	const [pixKey, setPixKey] = (0, import_react.useState)("");
	const [address, setAddress] = (0, import_react.useState)("");
	const [printerWidth, setPrinterWidth] = (0, import_react.useState)("80mm");
	const [parsedProducts, setParsedProducts] = (0, import_react.useState)([]);
	const [importingProducts, setImportingProducts] = (0, import_react.useState)(false);
	const qc = useQueryClient();
	(0, import_react.useEffect)(() => {
		async function loadCompany() {
			const compId = await getCurrentCompanyId();
			if (compId) {
				setCompanyId(compId);
				const [{ data: comp }, receiptCfg] = await Promise.all([supabase.from("companies").select("*").eq("id", compId).single(), fetchReceiptSettings()]);
				setStoreName(receiptCfg.store_name && receiptCfg.store_name !== "SUA EMPRESA" ? receiptCfg.store_name : comp?.name || "");
				setPhone(receiptCfg.phone || comp?.phone || "");
				setPixKey(receiptCfg.pix_key || comp?.pix_key || "");
				setAddress(receiptCfg.address || comp?.address || "");
				if (receiptCfg.paper_width === "58mm" || receiptCfg.paper_width === "80mm") setPrinterWidth(receiptCfg.paper_width);
			}
		}
		loadCompany();
	}, []);
	async function handleSaveStoreConfig(e) {
		e.preventDefault();
		if (!companyId || !storeName.trim()) {
			toast.error("Informe o nome do estabelecimento.");
			return;
		}
		setSavingStore(true);
		try {
			const { error } = await supabase.from("companies").update({
				name: storeName.trim(),
				phone: phone.trim(),
				pix_key: pixKey.trim(),
				address: address.trim()
			}).eq("id", companyId);
			if (error) throw error;
			await saveReceiptSettings({
				store_name: storeName.trim(),
				phone: phone.trim() || null,
				pix_key: pixKey.trim() || null,
				address: address.trim() || null,
				paper_width: printerWidth
			});
			qc.invalidateQueries({ queryKey: ["receipt-settings"] });
			toast.success("Configurações do estabelecimento e da impressora salvas!");
			setStep(2);
		} catch (err) {
			toast.error(err?.message || "Erro ao salvar dados da loja.");
		} finally {
			setSavingStore(false);
		}
	}
	function handleDownloadTemplateCsv() {
		const blob = new Blob(["﻿nome;codigo_barras;preco_venda;preco_custo;estoque\nCoca-Cola Lata 350ml;7894900011517;5.50;3.20;48\nMarmitex Executiva Frango;7890000000012;22.00;11.50;20\nÁgua Mineral 500ml;7891234567890;3.50;1.20;60\n"], { type: "text/csv;charset=utf-8;" });
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.setAttribute("download", "modelo_produtos_nexapdv.csv");
		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);
		URL.revokeObjectURL(url);
	}
	function handleCsvFileUpload(e) {
		const file = e.target.files?.[0];
		if (!file) return;
		const reader = new FileReader();
		reader.onload = (event) => {
			const lines = String(event.target?.result || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
			if (lines.length < 2) {
				toast.error("O arquivo CSV precisa ter cabeçalho e pelo menos 1 produto.");
				return;
			}
			const separator = lines[0].includes(";") ? ";" : ",";
			const rows = [];
			for (let i = 1; i < lines.length; i++) {
				const cols = lines[i].split(separator).map((c) => c.trim());
				const name = cols[0];
				if (!name) continue;
				rows.push({
					name,
					barcode: cols[1] || "",
					price: Number(String(cols[2] || "0").replace(",", ".")) || 0,
					cost_price: Number(String(cols[3] || "0").replace(",", ".")) || 0,
					stock: Number(String(cols[4] || "0").replace(",", ".")) || 0
				});
			}
			setParsedProducts(rows);
			toast.success(`${rows.length} produto(s) lido(s) da planilha!`);
		};
		reader.readAsText(file, "UTF-8");
	}
	async function handleConfirmImport() {
		if (!companyId || parsedProducts.length === 0) return;
		setImportingProducts(true);
		try {
			const payload = parsedProducts.map((p) => ({
				company_id: companyId,
				name: p.name,
				barcode: p.barcode || null,
				price: p.price,
				cost_price: p.cost_price,
				stock: p.stock,
				active: true
			}));
			const { error } = await supabase.from("products").insert(payload);
			if (error) throw error;
			toast.success(`${payload.length} produtos importados com sucesso para o seu estoque!`);
			setStep(3);
		} catch (err) {
			toast.error(err?.message || "Erro ao importar produtos.");
		} finally {
			setImportingProducts(false);
		}
	}
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "max-w-4xl mx-auto p-4 md:p-6 space-y-6",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center justify-between gap-3 border-b pb-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h1", {
					className: "text-2xl font-bold flex items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Rocket, { className: "h-6 w-6 text-emerald-500" }), "Assistente de Implantação — NexaPDV"]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-xs text-muted-foreground mt-1",
					children: "Configure sua loja, importe seus produtos iniciais e comece a vender em poucos minutos."
				})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Badge, {
					variant: "outline",
					children: [
						"Passo ",
						step,
						" de 3"
					]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid grid-cols-3 gap-2 text-xs",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => setStep(1),
						className: `rounded-xl border p-3 text-left flex items-center gap-2 transition ${step === 1 ? "border-emerald-500 bg-emerald-500/10 font-semibold" : "bg-card"}`,
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Building2, { className: "h-4 w-4 text-emerald-500 shrink-0" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "1. Dados da Loja" })]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => setStep(2),
						className: `rounded-xl border p-3 text-left flex items-center gap-2 transition ${step === 2 ? "border-emerald-500 bg-emerald-500/10 font-semibold" : "bg-card"}`,
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(FileSpreadsheet, { className: "h-4 w-4 text-emerald-500 shrink-0" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "2. Importar Produtos" })]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("button", {
						type: "button",
						onClick: () => setStep(3),
						className: `rounded-xl border p-3 text-left flex items-center gap-2 transition ${step === 3 ? "border-emerald-500 bg-emerald-500/10 font-semibold" : "bg-card"}`,
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "h-4 w-4 text-emerald-500 shrink-0" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: "3. Pronto para Vender" })]
					})
				]
			}),
			step === 1 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
				onSubmit: handleSaveStoreConfig,
				className: "rounded-xl border bg-card p-6 space-y-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "text-base font-bold",
						children: "1. Assistente de Configuração do Estabelecimento"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "grid gap-4 sm:grid-cols-2",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-1.5",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Nome Comercial / Fantasia *" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: storeName,
									onChange: (e) => setStoreName(e.target.value),
									placeholder: "Ex: Adega & Conveniência do Bairro",
									required: true
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-1.5",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Telefone / WhatsApp (sai no comprovante)" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: phone,
									onChange: (e) => setPhone(e.target.value),
									placeholder: "(11) 99999-9999"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-1.5",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Chave PIX Principal do Caixa" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: pixKey,
									onChange: (e) => setPixKey(e.target.value),
									placeholder: "CNPJ, E-mail, Celular ou Chave Aleatória"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-1.5",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Largura da Impressora Térmica" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
									value: printerWidth,
									onChange: (e) => setPrinterWidth(e.target.value),
									className: "w-full h-10 rounded-md border bg-background px-3 text-sm",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "80mm",
										children: "80mm (Padrão Balcão)"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "58mm",
										children: "58mm (Mini Impressora)"
									})]
								})]
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "space-y-1.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, { children: "Endereço Completo" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							value: address,
							onChange: (e) => setAddress(e.target.value),
							placeholder: "Rua, Número, Bairro - Cidade/UF"
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "flex justify-end pt-2",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "submit",
							disabled: savingStore,
							className: "gap-2",
							children: [savingStore ? "Salvando..." : "Salvar e Avançar", /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowRight, { className: "h-4 w-4" })]
						})
					})
				]
			}),
			step === 2 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-xl border bg-card p-6 space-y-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center justify-between gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-base font-bold",
							children: "2. Importação Inicial de Produtos (.CSV)"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-muted-foreground",
							children: "Suba sua planilha de produtos de uma só vez ou pule se preferir cadastrar manualmente depois."
						})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "button",
							size: "sm",
							variant: "outline",
							onClick: handleDownloadTemplateCsv,
							className: "gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Download, { className: "h-4 w-4" }), "Baixar Planilha Modelo (.csv)"]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border border-dashed p-6 text-center space-y-2 bg-background",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Upload, { className: "h-6 w-6 text-emerald-500 mx-auto" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "text-xs font-medium",
								children: "Selecione o arquivo CSV preenchido"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								type: "file",
								accept: ".csv,text/csv",
								onChange: handleCsvFileUpload,
								className: "max-w-xs mx-auto text-xs"
							})
						]
					}),
					parsedProducts.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "rounded-lg border overflow-x-auto max-h-56",
						children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("table", {
							className: "w-full text-xs",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("thead", {
								className: "bg-muted/40 border-b",
								children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "p-2 text-left",
										children: "Produto"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "p-2 text-left",
										children: "Cód. Barras"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "p-2 text-right",
										children: "Venda"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "p-2 text-right",
										children: "Custo"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
										className: "p-2 text-right",
										children: "Estoque"
									})
								] })
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", {
								className: "divide-y",
								children: parsedProducts.map((item, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", { children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "p-2 font-medium",
										children: item.name
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "p-2 text-muted-foreground",
										children: item.barcode || "—"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
										className: "p-2 text-right",
										children: ["R$ ", item.price.toFixed(2)]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
										className: "p-2 text-right",
										children: ["R$ ", item.cost_price.toFixed(2)]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
										className: "p-2 text-right",
										children: item.stock
									})
								] }, idx))
							})]
						})
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center justify-between gap-2 pt-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							type: "button",
							variant: "ghost",
							onClick: () => setStep(3),
							children: "Pular esta etapa por enquanto"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							type: "button",
							disabled: parsedProducts.length === 0 || importingProducts,
							onClick: handleConfirmImport,
							className: "gap-2",
							children: [importingProducts ? "Importando..." : `Importar ${parsedProducts.length} Produto(s) e Continuar`, /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowRight, { className: "h-4 w-4" })]
						})]
					})
				]
			}),
			step === 3 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-xl border bg-card p-8 text-center space-y-4",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheck, { className: "h-12 w-12 text-emerald-500 mx-auto" }),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
						className: "text-xl font-bold",
						children: "Implantação Concluída com Sucesso!"
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
						className: "text-xs text-muted-foreground max-w-md mx-auto",
						children: "Sua loja já está configurada. O próximo passo é abrir o turno do caixa e realizar sua primeira venda no PDV."
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center justify-center gap-3 pt-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							onClick: () => navigate({ to: "/caixa" }),
							className: "gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Store, { className: "h-4 w-4" }), "Ir para Abertura de Caixa"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							variant: "outline",
							onClick: () => navigate({ to: "/pdv" }),
							children: "Abrir Frente de Caixa (PDV)"
						})]
					})
				]
			})
		]
	});
}
//#endregion
export { OnboardingWizardPage as component };
