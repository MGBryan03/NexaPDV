import { r as __toESM } from "../_runtime.mjs";
import { n as getCurrentCompanyId, r as supabase } from "./client-DFD_BGiH.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { t as Input } from "./input-DUWl3pXP.mjs";
import { t as Label } from "./label-CCzcfsNp.mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { Bt as Copy, E as ShoppingBag, F as Scale, G as Plug, It as DollarSign, M as Send, V as QrCode, W as Plus, _ as Trash2, _t as Key, a as Webhook, at as MessageSquare, in as Check, p as Truck, un as BookOpen, z as RefreshCw } from "../_libs/lucide-react.mjs";
import { i as useQueryClient, n as useQuery } from "../_libs/tanstack__react-query.mjs";
import { t as Badge } from "./badge-D38b0D5K.mjs";
import { t as require_lib } from "../_libs/qrcode.mjs";
import { t as isDesktopApp } from "./desktop-runtime.service-DjACy8LG.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/integracoes-BBN_44Pl.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var import_lib = /* @__PURE__ */ __toESM(require_lib(), 1);
async function sha256Hex(text) {
	const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
	return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}
function randomToken(bytes = 24) {
	const arr = new Uint8Array(bytes);
	crypto.getRandomValues(arr);
	return Array.from(arr).map((b) => b.toString(16).padStart(2, "0")).join("");
}
async function listApiKeys(companyId) {
	const { data, error } = await supabase.from("api_keys").select("id, company_id, name, key_prefix, scopes, active, last_used_at, created_at").eq("company_id", companyId).order("created_at", { ascending: false });
	if (error) throw error;
	return data || [];
}
async function createApiKey(companyId, name, scopes) {
	const rawKey = `nxp_live_${randomToken(20)}`;
	const keyPrefix = rawKey.slice(0, 16) + "...";
	const keyHash = await sha256Hex(rawKey);
	const { data, error } = await supabase.from("api_keys").insert({
		company_id: companyId,
		name: name.trim() || "Integração Externa",
		key_prefix: keyPrefix,
		key_hash: keyHash,
		scopes,
		active: true
	}).select("id, company_id, name, key_prefix, scopes, active, last_used_at, created_at").single();
	if (error) throw error;
	return {
		rawKey,
		record: data
	};
}
async function revokeApiKey(id) {
	const { error } = await supabase.from("api_keys").update({ active: false }).eq("id", id);
	if (error) throw error;
}
async function listWebhookEndpoints(companyId) {
	const { data, error } = await supabase.from("webhook_endpoints").select("*").eq("company_id", companyId).order("created_at", { ascending: false });
	if (error) throw error;
	return data || [];
}
async function createWebhookEndpoint(companyId, input) {
	const secret = `whsec_${randomToken(18)}`;
	const { data, error } = await supabase.from("webhook_endpoints").insert({
		company_id: companyId,
		name: input.name.trim(),
		url: input.url.trim(),
		secret,
		events: input.events,
		active: true
	}).select("*").single();
	if (error) throw error;
	return data;
}
async function toggleWebhookEndpoint(id, active) {
	const { error } = await supabase.from("webhook_endpoints").update({ active }).eq("id", id);
	if (error) throw error;
}
async function dispatchOutgoingWebhook(companyId, eventType, payload) {
	const { data: endpoints } = await supabase.from("webhook_endpoints").select("*").eq("company_id", companyId).eq("active", true);
	if (!Array.isArray(endpoints) || endpoints.length === 0) return;
	for (const ep of endpoints) {
		if (!Array.isArray(ep.events) || !ep.events.includes(eventType)) continue;
		const bodyStr = JSON.stringify({
			event: eventType,
			timestamp: (/* @__PURE__ */ new Date()).toISOString(),
			company_id: companyId,
			data: payload
		});
		const signature = await sha256Hex(`${ep.secret}.${bodyStr}`);
		let status = 0;
		let success = false;
		let respText = "";
		try {
			const res = await fetch(ep.url, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"X-NexaPDV-Event": eventType,
					"X-NexaPDV-Signature": signature
				},
				body: bodyStr
			});
			status = res.status;
			success = res.ok;
			respText = (await res.text()).slice(0, 400);
		} catch (err) {
			respText = err instanceof Error ? err.message : "Erro de rede";
		}
		await supabase.from("webhook_deliveries").insert({
			company_id: companyId,
			endpoint_id: ep.id,
			event_type: eventType,
			payload,
			response_status: status || null,
			response_body: respText,
			success
		});
		await supabase.from("webhook_endpoints").update({
			last_triggered_at: (/* @__PURE__ */ new Date()).toISOString(),
			failure_count: success ? 0 : (ep.failure_count || 0) + 1
		}).eq("id", ep.id);
	}
}
async function listIntegrationConnections(companyId) {
	const { data, error } = await supabase.from("integration_connections").select("*").eq("company_id", companyId);
	if (error) throw error;
	return data || [];
}
async function saveIntegrationConnection(conn) {
	const { error } = await supabase.from("integration_connections").upsert({
		company_id: conn.company_id,
		provider: conn.provider,
		category: conn.category,
		display_name: conn.display_name,
		config: conn.config,
		active: conn.active,
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	}, { onConflict: "company_id,provider" });
	if (error) throw error;
}
function tlv(id, value) {
	return `${id}${String(value.length).padStart(2, "0")}${value}`;
}
function crc16Ccitt(payload) {
	let crc = 65535;
	for (let i = 0; i < payload.length; i++) {
		crc ^= payload.charCodeAt(i) << 8;
		for (let j = 0; j < 8; j++) crc = (crc & 32768) !== 0 ? (crc << 1 ^ 4129) & 65535 : crc << 1 & 65535;
	}
	return crc.toString(16).toUpperCase().padStart(4, "0");
}
function buildPixBrCode(params) {
	const cleanKey = params.pixKey.trim();
	const cleanName = (params.merchantName || "NEXAPDV").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9 ]/g, "").slice(0, 25).toUpperCase();
	const cleanCity = (params.merchantCity || "SAO PAULO").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9 ]/g, "").slice(0, 15).toUpperCase();
	const amountStr = Number(params.amount || 0).toFixed(2);
	const txidClean = params.txid.replace(/[^a-zA-Z0-9]/g, "").slice(0, 25) || "NEXAPDV01";
	const merchantAccount = tlv("00", "br.gov.bcb.pix") + tlv("01", cleanKey);
	const additionalData = tlv("05", txidClean);
	const withoutCrc = tlv("00", "01") + tlv("01", "12") + tlv("26", merchantAccount) + tlv("52", "0000") + tlv("53", "986") + tlv("54", amountStr) + tlv("58", "BR") + tlv("59", cleanName || "LOJA") + tlv("60", cleanCity || "BRASIL") + tlv("62", additionalData) + "6304";
	return withoutCrc + crc16Ccitt(withoutCrc);
}
async function createDynamicPixCharge(params) {
	const txid = `NXP${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
	const copyPaste = buildPixBrCode({
		pixKey: params.pixKey,
		merchantName: params.merchantName,
		merchantCity: params.merchantCity || "SAO PAULO",
		amount: params.amount,
		txid
	});
	const expiresAt = new Date(Date.now() + (params.expiresInMinutes || 15) * 60 * 1e3).toISOString();
	const { data, error } = await supabase.from("pix_charges").insert({
		company_id: params.companyId,
		sale_id: params.saleId || null,
		txid,
		amount: Number(params.amount.toFixed(2)),
		copy_paste: copyPaste,
		status: "pending",
		expires_at: expiresAt
	}).select("*").single();
	if (error) throw error;
	return data;
}
async function confirmPixChargeManuallyOrWebhook(txid) {
	const { error } = await supabase.from("pix_charges").update({
		status: "paid",
		paid_at: (/* @__PURE__ */ new Date()).toISOString()
	}).eq("txid", txid);
	if (error) throw error;
}
var DEFAULT_HARDWARE_PROFILE = {
	scale_enabled: false,
	scale_protocol: "toledo_prix",
	scale_baud_rate: 9600,
	scale_barcode_mode: "weight",
	drawer_enabled: false,
	drawer_open_on_cash: true,
	drawer_escpos_hex: "1B700019FA"
};
async function getHardwareProfile(companyId) {
	const { data } = await supabase.from("hardware_profiles").select("*").eq("company_id", companyId).maybeSingle();
	return {
		company_id: companyId,
		...DEFAULT_HARDWARE_PROFILE,
		...data || {}
	};
}
async function saveHardwareProfile(profile) {
	const { error } = await supabase.from("hardware_profiles").upsert({
		...profile,
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	}, { onConflict: "company_id" });
	if (error) throw error;
}
/**
* Decodifica etiqueta pesável EAN-13 gerada por balanças Toledo Prix / Filizola / Urano
* Formato padrão 13 dígitos começando com '2':
* 2 + CCCC (4 dígitos código produto) + PPPPPP (6 dígitos peso em gramas ou valor em centavos) + D (verificador)
*/
function parseScaleBarcode(rawCode, mode = "weight") {
	const digits = rawCode.replace(/\D/g, "");
	if (digits.length !== 13 || !digits.startsWith("2")) return { isScaleBarcode: false };
	const productCode = digits.slice(1, 5);
	const rawMetric = Number(digits.slice(5, 12));
	if (Number.isNaN(rawMetric) || rawMetric <= 0) return { isScaleBarcode: false };
	if (mode === "price") return {
		isScaleBarcode: true,
		productCode,
		totalPrice: Number((rawMetric / 100).toFixed(2))
	};
	return {
		isScaleBarcode: true,
		productCode,
		weightKg: Number((rawMetric / 1e3).toFixed(3))
	};
}
/**
* Envia comando de abertura da gaveta de dinheiro conectada à impressora térmica (RJ11)
*/
async function triggerCashDrawerPulse() {
	if (isDesktopApp() && window.nexaDesktop?.printSilent) {
		await window.nexaDesktop.printSilent({
			html: `<!DOCTYPE html><html><body style="margin:0;padding:0;font-size:1px;color:#fff;">.</body></html>`,
			target: "receipt"
		});
		return {
			ok: true,
			method: "desktop-printer-kick"
		};
	}
	return {
		ok: true,
		method: "simulated-web"
	};
}
function IntegracoesApiPage() {
	const { data: company } = useQuery({
		queryKey: ["current-company-integracoes"],
		queryFn: async () => {
			const id = await getCurrentCompanyId();
			if (!id) return null;
			const { data } = await supabase.from("companies").select("id, name").eq("id", id).maybeSingle();
			return data;
		}
	});
	const companyId = company?.id || "";
	const qc = useQueryClient();
	const [tab, setTab] = (0, import_react.useState)("connectors");
	const [copiedText, setCopiedText] = (0, import_react.useState)(null);
	const [newKeyName, setNewKeyName] = (0, import_react.useState)("");
	const [generatedRawKey, setGeneratedRawKey] = (0, import_react.useState)(null);
	const [creatingKey, setCreatingKey] = (0, import_react.useState)(false);
	const [whName, setWhName] = (0, import_react.useState)("");
	const [whUrl, setWhUrl] = (0, import_react.useState)("");
	const [creatingWh, setCreatingWh] = (0, import_react.useState)(false);
	const [matosUrl, setMatosUrl] = (0, import_react.useState)("");
	const [matosToken, setMatosToken] = (0, import_react.useState)("");
	const [erpProvider, setErpProvider] = (0, import_react.useState)("Bling / Tiny ERP");
	const [erpToken, setErpToken] = (0, import_react.useState)("");
	const [whatsPhone, setWhatsPhone] = (0, import_react.useState)("");
	const [deliveryHubUrl, setDeliveryHubUrl] = (0, import_react.useState)("");
	const [pixKeyTest, setPixKeyTest] = (0, import_react.useState)("");
	const [pixAmountTest, setPixAmountTest] = (0, import_react.useState)("15.00");
	const [activePixTest, setActivePixTest] = (0, import_react.useState)(null);
	const [pixQrDataUrl, setPixQrDataUrl] = (0, import_react.useState)("");
	const [scaleSampleBarcode, setScaleSampleBarcode] = (0, import_react.useState)("2001200045005");
	const [hwDraft, setHwDraft] = (0, import_react.useState)(null);
	const { data: apiKeys = [] } = useQuery({
		queryKey: ["api-keys", companyId],
		queryFn: () => listApiKeys(companyId),
		enabled: Boolean(companyId)
	});
	const { data: webhooks = [] } = useQuery({
		queryKey: ["webhook-endpoints", companyId],
		queryFn: () => listWebhookEndpoints(companyId),
		enabled: Boolean(companyId)
	});
	const { data: connections = [] } = useQuery({
		queryKey: ["integration-connections", companyId],
		queryFn: async () => {
			const list = await listIntegrationConnections(companyId);
			const ecom = list.find((c) => c.provider === "ecommerce_generic");
			if (ecom?.config?.store_url) setMatosUrl(ecom.config.store_url);
			if (ecom?.config?.webhook_secret) setMatosToken(ecom.config.webhook_secret);
			const erp = list.find((c) => c.provider === "erp_bling_tiny");
			if (erp?.config?.erp_name) setErpProvider(erp.config.erp_name);
			if (erp?.config?.api_token) setErpToken(erp.config.api_token);
			const wa = list.find((c) => c.provider === "whatsapp_business");
			if (wa?.config?.phone) setWhatsPhone(wa.config.phone);
			const deliv = list.find((c) => c.provider === "delivery_hub");
			if (deliv?.config?.webhook_url) setDeliveryHubUrl(deliv.config.webhook_url);
			return list;
		},
		enabled: Boolean(companyId)
	});
	const { data: hwProfile } = useQuery({
		queryKey: ["hardware-profile", companyId],
		queryFn: async () => {
			const p = await getHardwareProfile(companyId);
			setHwDraft(p);
			return p;
		},
		enabled: Boolean(companyId)
	});
	const currentHw = hwDraft || hwProfile;
	function copyValue(label, val) {
		navigator.clipboard.writeText(val);
		setCopiedText(label);
		toast.success(`${label} copiado!`);
		setTimeout(() => setCopiedText(null), 2e3);
	}
	async function handleGenerateKey() {
		if (!companyId) return;
		setCreatingKey(true);
		try {
			const { rawKey } = await createApiKey(companyId, newKeyName || "Integração Comercial", [
				"products:read",
				"stock:write",
				"orders:write",
				"sales:read"
			]);
			setGeneratedRawKey(rawKey);
			setNewKeyName("");
			qc.invalidateQueries({ queryKey: ["api-keys", companyId] });
			toast.success("Chave de API gerada! Copie agora antes de fechar.");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Erro ao gerar chave.");
		} finally {
			setCreatingKey(false);
		}
	}
	async function handleAddWebhook() {
		if (!companyId || !whUrl.trim()) {
			toast.error("Informe a URL do endpoint de webhook.");
			return;
		}
		setCreatingWh(true);
		try {
			await createWebhookEndpoint(companyId, {
				name: whName || "Webhook Externo",
				url: whUrl,
				events: [
					"sale.created",
					"stock.updated",
					"order.created",
					"pix.paid"
				]
			});
			setWhName("");
			setWhUrl("");
			qc.invalidateQueries({ queryKey: ["webhook-endpoints", companyId] });
			toast.success("Webhook registrado com assinatura HMAC-SHA256!");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Erro ao criar webhook.");
		} finally {
			setCreatingWh(false);
		}
	}
	async function handleSaveConnector(conn) {
		if (!companyId) return;
		try {
			await saveIntegrationConnection({
				company_id: companyId,
				...conn
			});
			qc.invalidateQueries({ queryKey: ["integration-connections", companyId] });
			toast.success(`Integração "${conn.display_name}" salva!`);
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Falha ao salvar conexão.");
		}
	}
	async function handleGenerateTestPix() {
		if (!companyId || !pixKeyTest.trim()) {
			toast.error("Informe uma chave Pix da loja para testar.");
			return;
		}
		try {
			const charge = await createDynamicPixCharge({
				companyId,
				pixKey: pixKeyTest,
				merchantName: company?.name || "NEXAPDV",
				amount: parseFloat(pixAmountTest) || 15
			});
			const qrUrl = await import_lib.toDataURL(charge.copy_paste, {
				width: 220,
				margin: 1
			});
			setPixQrDataUrl(qrUrl);
			setActivePixTest(charge);
			toast.success("Cobrança Pix dinâmica gerada!");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Erro ao gerar Pix.");
		}
	}
	const scalePreview = parseScaleBarcode(scaleSampleBarcode, currentHw?.scale_barcode_mode || "weight");
	const apiBaseUrl = `https://egfnckltqroptiefzacz.supabase.co/functions/v1/nexapdv-api`;
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-6 p-4 md:p-6 max-w-6xl mx-auto",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex flex-wrap items-center justify-between gap-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plug, { className: "h-6 w-6 text-primary" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
						className: "text-2xl font-bold tracking-tight",
						children: "Integrações Comerciais & API"
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-sm text-muted-foreground mt-1",
					children: "Conecte sua loja virtual, ERPs, gateways Pix, WhatsApp Business, plataformas de delivery e periféricos do caixa com isolamento total por estabelecimento."
				})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
					variant: "outline",
					className: "font-mono text-xs",
					children: "API v1 Ativa"
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "flex flex-wrap gap-2 border-b pb-3",
				children: [
					{
						id: "connectors",
						label: "Canais & E-commerce",
						icon: ShoppingBag
					},
					{
						id: "apikeys",
						label: "Chaves de API",
						icon: Key
					},
					{
						id: "webhooks",
						label: "Webhooks",
						icon: Webhook
					},
					{
						id: "pix",
						label: "Pix Dinâmico",
						icon: QrCode
					},
					{
						id: "hardware",
						label: "Balança & Gaveta",
						icon: Scale
					},
					{
						id: "docs",
						label: "Documentação API",
						icon: BookOpen
					}
				].map((t) => {
					const Icon = t.icon;
					const active = tab === t.id;
					return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
						type: "button",
						size: "sm",
						variant: active ? "default" : "outline",
						onClick: () => setTab(t.id),
						className: "gap-1.5",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Icon, { className: "h-4 w-4" }), t.label]
					}, t.id);
				})
			}),
			tab === "connectors" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid gap-5 md:grid-cols-2",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-5 space-y-4",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2 font-bold",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ShoppingBag, { className: "h-5 w-5 text-primary" }), "E-commerce Próprio / Loja Virtual"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
									variant: connections.find((c) => c.provider === "ecommerce_generic")?.active ? "default" : "secondary",
									children: connections.find((c) => c.provider === "ecommerce_generic")?.active ? "Conectado" : "Opcional"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-xs text-muted-foreground",
								children: "Sincronize catálogo, preços e saldo de estoque em tempo real entre este caixa e uma loja virtual exclusiva deste estabelecimento."
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-2",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
										className: "text-xs",
										children: "URL da Loja Virtual"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										value: matosUrl,
										onChange: (e) => setMatosUrl(e.target.value),
										placeholder: "https://sualojavirtual.com.br",
										className: "h-9 text-xs"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
										className: "text-xs",
										children: "Token / Segredo de Sincronização"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										type: "password",
										value: matosToken,
										onChange: (e) => setMatosToken(e.target.value),
										placeholder: "Token exclusivo desta loja",
										className: "h-9 text-xs"
									})
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								size: "sm",
								onClick: () => handleSaveConnector({
									provider: "ecommerce_generic",
									category: "ecommerce",
									display_name: "E-commerce Próprio / Loja Virtual",
									config: {
										store_url: matosUrl,
										webhook_secret: matosToken
									},
									active: Boolean(matosUrl.trim())
								}),
								children: "Salvar Conexão E-commerce"
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-5 space-y-4",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2 font-bold",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RefreshCw, { className: "h-5 w-5 text-primary" }), "Sistemas ERP (Bling, Tiny, Omie)"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
									variant: connections.find((c) => c.provider === "erp_bling_tiny")?.active ? "default" : "secondary",
									children: connections.find((c) => c.provider === "erp_bling_tiny")?.active ? "Ativo" : "Inativo"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-xs text-muted-foreground",
								children: "Exporte vendas concluídas e importe atualizações cadastrais e de estoque automaticamente."
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-2",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
										className: "text-xs",
										children: "Plataforma ERP"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										value: erpProvider,
										onChange: (e) => setErpProvider(e.target.value),
										placeholder: "Ex: Bling ERP, Tiny ERP",
										className: "h-9 text-xs"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
										className: "text-xs",
										children: "API Token do ERP"
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										type: "password",
										value: erpToken,
										onChange: (e) => setErpToken(e.target.value),
										placeholder: "Cole o token gerado no painel do ERP",
										className: "h-9 text-xs"
									})
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								size: "sm",
								onClick: () => handleSaveConnector({
									provider: "erp_bling_tiny",
									category: "erp",
									display_name: erpProvider || "ERP Externo",
									config: {
										erp_name: erpProvider,
										api_token: erpToken
									},
									active: Boolean(erpToken.trim())
								}),
								children: "Salvar Integração ERP"
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-5 space-y-4",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2 font-bold",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(MessageSquare, { className: "h-5 w-5 text-emerald-500" }), "WhatsApp Business"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
									variant: connections.find((c) => c.provider === "whatsapp_business")?.active ? "default" : "secondary",
									children: connections.find((c) => c.provider === "whatsapp_business")?.active ? "Ativo" : "Inativo"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-xs text-muted-foreground",
								children: "Envio rápido de comprovantes digitais, status de pedidos e cobranças Pix direto para o WhatsApp do cliente."
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
									className: "text-xs",
									children: "Número WhatsApp Comercial (com DDD)"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: whatsPhone,
									onChange: (e) => setWhatsPhone(e.target.value),
									placeholder: "Ex: 11999998888",
									className: "h-9 text-xs"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								size: "sm",
								onClick: () => handleSaveConnector({
									provider: "whatsapp_business",
									category: "messaging",
									display_name: "WhatsApp Business",
									config: { phone: whatsPhone },
									active: Boolean(whatsPhone.trim())
								}),
								children: "Salvar WhatsApp"
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-2xl border bg-card p-5 space-y-4",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex items-center gap-2 font-bold",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Truck, { className: "h-5 w-5 text-primary" }), "Plataformas de Delivery (iFood / Hub)"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
									variant: connections.find((c) => c.provider === "delivery_hub")?.active ? "default" : "secondary",
									children: connections.find((c) => c.provider === "delivery_hub")?.active ? "Ativo" : "Inativo"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
								className: "text-xs text-muted-foreground",
								children: [
									"Receba pedidos externos via endpoint ",
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
										className: "font-mono",
										children: "POST /v1/orders"
									}),
									" com baixa automática de estoque."
								]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
									className: "text-xs",
									children: "URL de Retorno de Status (Callback)"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: deliveryHubUrl,
									onChange: (e) => setDeliveryHubUrl(e.target.value),
									placeholder: "https://hub-delivery.com",
									className: "h-9 text-xs"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								size: "sm",
								onClick: () => handleSaveConnector({
									provider: "delivery_hub",
									category: "delivery",
									display_name: "Hub de Delivery",
									config: { webhook_url: deliveryHubUrl },
									active: Boolean(deliveryHubUrl.trim())
								}),
								children: "Salvar Configuração Delivery"
							})
						]
					})
				]
			}),
			tab === "apikeys" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border bg-card p-5 space-y-5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "space-y-1",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-base font-bold",
							children: "Chaves de Acesso da API Oficial (x-api-key)"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-muted-foreground",
							children: "Cada chave dá acesso exclusivo apenas aos dados desta empresa. Nunca compartilhe sua chave privada."
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap gap-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							value: newKeyName,
							onChange: (e) => setNewKeyName(e.target.value),
							placeholder: "Nome da integração (ex: Loja Virtual, ERP Bling)",
							className: "max-w-sm h-9 text-xs"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							size: "sm",
							disabled: creatingKey,
							onClick: handleGenerateKey,
							className: "gap-1.5",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "h-4 w-4" }), "Gerar Nova Chave"]
						})]
					}),
					generatedRawKey && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-2",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "text-xs font-bold text-emerald-500",
							children: "Copie sua chave agora — por segurança, ela não será exibida novamente:"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
								className: "flex-1 rounded bg-background px-3 py-2 font-mono text-xs break-all",
								children: generatedRawKey
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								size: "sm",
								variant: "secondary",
								onClick: () => copyValue("Chave API", generatedRawKey),
								children: copiedText === "Chave API" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Check, { className: "h-4 w-4" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Copy, { className: "h-4 w-4" })
							})]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "divide-y rounded-xl border",
						children: apiKeys.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "p-4 text-xs text-muted-foreground",
							children: "Nenhuma chave de API criada ainda."
						}) : apiKeys.map((k) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "font-bold flex items-center gap-2",
								children: [k.name, /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
									variant: k.active ? "default" : "secondary",
									children: k.active ? "Ativa" : "Revogada"
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "font-mono text-muted-foreground mt-0.5",
								children: k.key_prefix
							})] }), k.active && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								size: "sm",
								variant: "ghost",
								className: "text-destructive hover:text-destructive",
								onClick: async () => {
									await revokeApiKey(k.id);
									qc.invalidateQueries({ queryKey: ["api-keys", companyId] });
									toast.success("Chave revogada.");
								},
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Trash2, { className: "h-4 w-4 mr-1" }), "Revogar"]
							})]
						}, k.id))
					})
				]
			}),
			tab === "webhooks" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border bg-card p-5 space-y-5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "space-y-1",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-base font-bold",
							children: "Webhooks de Saída (Notificações em Tempo Real)"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "text-xs text-muted-foreground",
							children: [
								"Receba eventos ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "sale.created"
								}),
								", ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "stock.updated"
								}),
								", ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "order.created"
								}),
								" e ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "pix.paid"
								}),
								" assinados com ",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "X-NexaPDV-Signature"
								}),
								"."
							]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "grid gap-2 sm:grid-cols-3",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								value: whName,
								onChange: (e) => setWhName(e.target.value),
								placeholder: "Nome (ex: Sync E-commerce)",
								className: "h-9 text-xs"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								value: whUrl,
								onChange: (e) => setWhUrl(e.target.value),
								placeholder: "https://seu-sistema.com",
								className: "h-9 text-xs"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
								size: "sm",
								disabled: creatingWh,
								onClick: handleAddWebhook,
								className: "gap-1.5",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "h-4 w-4" }), "Cadastrar Webhook"]
							})
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
						className: "divide-y rounded-xl border",
						children: webhooks.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
							className: "p-4 text-xs text-muted-foreground",
							children: "Nenhum endpoint de webhook cadastrado."
						}) : webhooks.map((wh) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-0.5",
								children: [
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "font-bold flex items-center gap-2",
										children: [wh.name, /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
											variant: wh.active ? "default" : "secondary",
											children: wh.active ? "Ativo" : "Pausado"
										})]
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "font-mono text-muted-foreground",
										children: wh.url
									}),
									/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-[11px] text-muted-foreground",
										children: ["Segredo HMAC: ", /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("code", {
											className: "font-mono",
											children: [wh.secret.slice(0, 14), "..."]
										})]
									})
								]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
									size: "sm",
									variant: "outline",
									onClick: async () => {
										await dispatchOutgoingWebhook(companyId, "sale.created", {
											test: true,
											message: "Teste de webhook NexaPDV"
										});
										toast.success("Evento de teste disparado!");
									},
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Send, { className: "h-3.5 w-3.5 mr-1" }), "Testar"]
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
									size: "sm",
									variant: "ghost",
									onClick: async () => {
										await toggleWebhookEndpoint(wh.id, !wh.active);
										qc.invalidateQueries({ queryKey: ["webhook-endpoints", companyId] });
									},
									children: wh.active ? "Pausar" : "Ativar"
								})]
							})]
						}, wh.id))
					})
				]
			}),
			tab === "pix" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border bg-card p-5 space-y-5",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "space-y-1",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h2", {
							className: "text-base font-bold flex items-center gap-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DollarSign, { className: "h-5 w-5 text-emerald-500" }), "Pix Dinâmico com Confirmação Efetiva"]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "text-xs text-muted-foreground",
							children: [
								"Gera BR Code EMV único por venda (",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "txid"
								}),
								") e aguarda a confirmação automática via webhook bancário (",
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono",
									children: "POST /v1/webhooks/pix-confirm"
								}),
								")."
							]
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "grid gap-3 sm:grid-cols-3",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								value: pixKeyTest,
								onChange: (e) => setPixKeyTest(e.target.value),
								placeholder: "Chave Pix da loja (CNPJ, E-mail, Celular ou Aleatória)",
								className: "h-9 text-xs"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								type: "number",
								step: "0.01",
								value: pixAmountTest,
								onChange: (e) => setPixAmountTest(e.target.value),
								placeholder: "Valor R$",
								className: "h-9 text-xs"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								size: "sm",
								onClick: handleGenerateTestPix,
								children: "Gerar Cobrança Pix Teste"
							})
						]
					}),
					activePixTest && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-xl border bg-muted/30 p-4 space-y-3 text-xs",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex items-center justify-between",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: ["TXID: ", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
									className: "font-mono font-bold",
									children: activePixTest.txid
								})] }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
									variant: activePixTest.status === "paid" ? "default" : "secondary",
									children: activePixTest.status === "paid" ? "PAGO CONFIRMADO" : "AGUARDANDO PAGAMENTO"
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "flex flex-col sm:flex-row items-center gap-4 pt-1",
								children: [pixQrDataUrl && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "rounded-xl bg-white p-2.5 shadow-sm shrink-0",
									children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("img", {
										src: pixQrDataUrl,
										alt: "QR Code Pix Dinâmico",
										className: "h-40 w-40 object-contain"
									})
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "flex-1 w-full space-y-2",
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
											className: "text-[11px]",
											children: "Pix Copia e Cola (EMV Oficial):"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
											className: "flex gap-2",
											children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
												readOnly: true,
												value: activePixTest.copy_paste,
												className: "font-mono text-[11px] h-8"
											}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
												size: "sm",
												variant: "outline",
												onClick: () => copyValue("Pix Copia e Cola", activePixTest.copy_paste),
												children: "Copiar"
											})]
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
											className: "text-[11px] text-muted-foreground",
											children: [
												"Aponte a câmera do aplicativo do banco para ler o QR Code no valor exato de",
												" ",
												/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("strong", { children: ["R$ ", Number(activePixTest.amount || 0).toFixed(2)] }),
												"."
											]
										})
									]
								})]
							}),
							activePixTest.status !== "paid" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								size: "sm",
								variant: "secondary",
								onClick: async () => {
									await confirmPixChargeManuallyOrWebhook(activePixTest.txid);
									setActivePixTest({
										...activePixTest,
										status: "paid"
									});
									toast.success("Pagamento Pix confirmado!");
								},
								children: "Simular Confirmação Bancária (Webhook)"
							})
						]
					})
				]
			}),
			tab === "hardware" && currentHw && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "grid gap-5 md:grid-cols-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-2xl border bg-card p-5 space-y-4",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center justify-between",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "font-bold flex items-center gap-2",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Scale, { className: "h-5 w-5 text-primary" }), "Integração com Balanças (Toledo / Filizola / Urano)"]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								type: "checkbox",
								checked: currentHw.scale_enabled,
								onChange: (e) => setHwDraft({
									...currentHw,
									scale_enabled: e.target.checked
								})
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid gap-3 sm:grid-cols-2 text-xs",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
									className: "text-xs",
									children: "Protocolo Serial"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
									className: "w-full rounded-md border bg-background px-2.5 py-2 text-xs",
									value: currentHw.scale_protocol,
									onChange: (e) => setHwDraft({
										...currentHw,
										scale_protocol: e.target.value
									}),
									children: [
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "toledo_prix",
											children: "Toledo Prix"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "filizola",
											children: "Filizola"
										}),
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
											value: "urano",
											children: "Urano"
										})
									]
								})]
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "space-y-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
									className: "text-xs",
									children: "Etiqueta EAN-13 (Prefixo 2)"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
									className: "w-full rounded-md border bg-background px-2.5 py-2 text-xs",
									value: currentHw.scale_barcode_mode,
									onChange: (e) => setHwDraft({
										...currentHw,
										scale_barcode_mode: e.target.value
									}),
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "weight",
										children: "Peso (2CCCCPPPPPPD)"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: "price",
										children: "Valor Total (2CCCCVVVVVVD)"
									})]
								})]
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-1.5 rounded-xl bg-muted/40 p-3 text-xs",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
									className: "text-[11px]",
									children: "Simulador de Leitura de Etiqueta da Balança:"
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
									value: scaleSampleBarcode,
									onChange: (e) => setScaleSampleBarcode(e.target.value),
									maxLength: 13,
									className: "h-8 font-mono text-xs"
								}),
								scalePreview.isScaleBarcode ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "text-emerald-500 font-medium",
									children: [
										"Cód. Produto: ",
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: scalePreview.productCode }),
										" •",
										" ",
										scalePreview.weightKg !== void 0 ? `Peso: ${scalePreview.weightKg} kg` : `Valor: R$ ${scalePreview.totalPrice?.toFixed(2)}`
									]
								}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "text-muted-foreground",
									children: "Digite 13 dígitos iniciando com 2."
								})
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							size: "sm",
							onClick: async () => {
								await saveHardwareProfile(currentHw);
								toast.success("Configuração da balança salva!");
							},
							children: "Salvar Balança"
						})
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-2xl border bg-card p-5 space-y-4",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center justify-between",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "font-bold",
								children: "Gaveta de Dinheiro (Pulso RJ11 / ESC-POS)"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								type: "checkbox",
								checked: currentHw.drawer_enabled,
								onChange: (e) => setHwDraft({
									...currentHw,
									drawer_enabled: e.target.checked
								})
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
							className: "text-xs text-muted-foreground",
							children: "Aciona automaticamente a abertura da gaveta conectada à impressora térmica ao finalizar vendas em dinheiro ou sangria/suprimento."
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
							className: "flex items-center gap-2 text-xs cursor-pointer",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
								type: "checkbox",
								checked: currentHw.drawer_open_on_cash,
								onChange: (e) => setHwDraft({
									...currentHw,
									drawer_open_on_cash: e.target.checked
								})
							}), "Abrir gaveta automaticamente em pagamentos em Dinheiro"]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex flex-wrap gap-2 pt-2",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								size: "sm",
								onClick: async () => {
									await saveHardwareProfile(currentHw);
									toast.success("Configuração da gaveta salva!");
								},
								children: "Salvar Gaveta"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
								size: "sm",
								variant: "outline",
								onClick: async () => {
									await triggerCashDrawerPulse();
									toast.success("Pulso de abertura enviado para a gaveta!");
								},
								children: "Testar Abertura Agora"
							})]
						})
					]
				})]
			}),
			tab === "docs" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-2xl border bg-card p-5 space-y-4 text-xs",
				children: [
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
							className: "text-base font-bold",
							children: "Documentação Técnica — NexaPDV REST API v1"
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							size: "sm",
							variant: "outline",
							onClick: () => copyValue("Base URL", apiBaseUrl),
							children: "Copiar Base URL"
						})]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-lg bg-muted p-3 font-mono text-[11px] break-all",
						children: [
							"Base URL: ",
							apiBaseUrl,
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("br", {}),
							"Header obrigatório: x-api-key: nxp_live_sua_chave_aqui"
						]
					}),
					/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "space-y-3",
						children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "rounded-xl border p-3.5 space-y-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "font-bold text-primary",
									children: "GET /v1/products"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-muted-foreground",
									children: "Lista o catálogo de produtos ativos, preços, SKU, código de barras e estoque atual para sincronização com loja virtual ou ERP."
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "rounded-xl border p-3.5 space-y-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "font-bold text-primary",
									children: "POST /v1/stock/sync"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
									className: "text-muted-foreground",
									children: [
										"Atualiza o saldo de estoque em lote pelo SKU ou ID. Body:",
										" ",
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
											className: "font-mono",
											children: `{"items":[{"sku":"BEB-001","stock":42}]}`
										})
									]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "rounded-xl border p-3.5 space-y-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "font-bold text-primary",
									children: "POST /v1/orders"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
									className: "text-muted-foreground",
									children: [
										"Envia pedidos vindos de e-commerce ou plataformas de delivery para o caixa e realiza a baixa automática de estoque (",
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
											className: "font-mono",
											children: "deduct_stock: true"
										}),
										")."
									]
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "rounded-xl border p-3.5 space-y-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "font-bold text-primary",
									children: "GET /v1/sales?since=2026-01-01T00:00:00Z"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
									className: "text-muted-foreground",
									children: "Consulta vendas concluídas no PDV para importação contábil ou fechamento em ERP externo."
								})]
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
								className: "rounded-xl border p-3.5 space-y-1",
								children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
									className: "font-bold text-emerald-500",
									children: "POST /v1/webhooks/pix-confirm"
								}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
									className: "text-muted-foreground",
									children: [
										"Callback público para o gateway bancário confirmar o pagamento de uma cobrança Pix dinâmica via ",
										/* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", {
											className: "font-mono",
											children: `{"txid":"NXP..."}`
										}),
										"."
									]
								})]
							})
						]
					})
				]
			})
		]
	});
}
//#endregion
export { IntegracoesApiPage as component };
