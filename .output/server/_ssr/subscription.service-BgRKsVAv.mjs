import { i as supabase } from "./client-CXoBwr5G.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/subscription.service-BgRKsVAv.mjs
function buildPixCopyPastePayload(params) {
	const cleanKey = params.pixKey.trim();
	if (!cleanKey) return "";
	const cleanName = params.receiverName.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9 ]/g, "").toUpperCase().slice(0, 25) || "NEXAPDV";
	const cleanCity = params.receiverCity.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9 ]/g, "").toUpperCase().slice(0, 15) || "SAO PAULO";
	const amountStr = params.amount.toFixed(2);
	const tx = params.txId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 20) || "NEXAPDV";
	const tlv = (id, val) => `${id}${String(val.length).padStart(2, "0")}${val}`;
	const merchantAccount = tlv("26", `${tlv("00", "br.gov.bcb.pix")}${tlv("01", cleanKey)}`);
	const additionalData = tlv("62", tlv("05", tx));
	const payloadNoCrc = tlv("00", "01") + merchantAccount + tlv("52", "0000") + tlv("53", "986") + tlv("54", amountStr) + tlv("58", "BR") + tlv("59", cleanName) + tlv("60", cleanCity) + additionalData + "6304";
	let crc = 65535;
	for (let i = 0; i < payloadNoCrc.length; i++) {
		crc ^= payloadNoCrc.charCodeAt(i) << 8;
		for (let j = 0; j < 8; j++) crc = (crc & 32768) !== 0 ? (crc << 1 ^ 4129) & 65535 : crc << 1 & 65535;
	}
	return `${payloadNoCrc}${crc.toString(16).toUpperCase().padStart(4, "0")}`;
}
async function getSaasBillingSettings() {
	const { data } = await supabase.from("saas_billing_settings").select("*").eq("id", 1).maybeSingle();
	return data || {
		receiver_name: "NEXAPDV TECNOLOGIA",
		receiver_city: "SAO PAULO",
		bank_name: "",
		pix_key_type: "cnpj",
		pix_key: "",
		gateway_provider: "pix_manual",
		webhook_active: false,
		support_whatsapp: ""
	};
}
async function saveSaasBillingSettings(settings) {
	const { error } = await supabase.from("saas_billing_settings").upsert({
		id: 1,
		...settings,
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	}, { onConflict: "id" });
	if (error) throw new Error(error.message);
}
var DEFAULT_HIGHLIGHTS = {
	essencial: [
		"1 caixa",
		"PDV completo",
		"Estoque",
		"Relatórios básicos"
	],
	profissional: [
		"Múltiplos caixas",
		"Financeiro",
		"CRM",
		"Relatórios avançados",
		"Fornecedores"
	],
	empresarial: [
		"Múltiplas filiais",
		"API",
		"Integrações",
		"Gestão avançada",
		"Suporte prioritário"
	]
};
async function getSubscriptionDashboard(companyId) {
	const [subRes, plansRes, invRes, annRes] = await Promise.all([
		supabase.from("saas_subscriptions").select("*").eq("company_id", companyId).maybeSingle(),
		supabase.from("saas_plans").select("*").eq("active", true).order("monthly_price", { ascending: true }),
		supabase.from("saas_invoices").select("*").eq("company_id", companyId).order("created_at", { ascending: false }).limit(20),
		supabase.from("saas_announcements").select("id, title, message, severity, created_at").eq("active", true).or(`target_company_id.is.null,target_company_id.eq.${companyId}`).order("created_at", { ascending: false }).limit(5)
	]);
	if (subRes.error) throw new Error(subRes.error.message);
	if (plansRes.error) throw new Error(plansRes.error.message);
	let subscription = subRes.data;
	if (!subscription) {
		const trialEnds = new Date(Date.now() + 6048e5).toISOString();
		const { data: created, error: insErr } = await supabase.from("saas_subscriptions").insert({
			company_id: companyId,
			plan_code: "essencial",
			status: "active",
			trial_ends_at: trialEnds,
			expires_at: trialEnds,
			auto_renew: true
		}).select("*").single();
		if (insErr) throw new Error(insErr.message);
		subscription = created;
	}
	const plans = (plansRes.data || []).filter((p) => [
		"essencial",
		"profissional",
		"empresarial"
	].includes(p.code)).map((p) => ({
		code: p.code,
		name: p.name,
		monthly_price: Number(p.monthly_price || 0),
		max_registers: Number(p.max_registers || 1),
		max_users: Number(p.max_users || 3),
		fiscal_included: Boolean(p.fiscal_included),
		highlights: DEFAULT_HIGHLIGHTS[p.code] || [
			`Até ${p.max_registers} caixa(s)`,
			`Até ${p.max_users} usuário(s)`,
			p.fiscal_included ? "Módulo Fiscal NFC-e/NF-e" : "Comprovante não-fiscal"
		]
	}));
	return {
		subscription,
		plans,
		invoices: invRes.data || [],
		announcements: annRes.data || []
	};
}
async function applyPromoCoupon(companyId, rawCode) {
	const code = rawCode.trim().toUpperCase();
	if (!code) throw new Error("Digite o código do cupom promocional.");
	const { data: coupon, error } = await supabase.from("saas_coupons").select("*").eq("code", code).eq("active", true).maybeSingle();
	if (error) throw new Error(error.message);
	if (!coupon) throw new Error("Cupom inválido ou expirado.");
	if (coupon.valid_until && new Date(coupon.valid_until) < /* @__PURE__ */ new Date()) throw new Error("Este cupom já passou da data de validade.");
	if (coupon.max_uses !== null && Number(coupon.used_count) >= Number(coupon.max_uses)) throw new Error("Este cupom atingiu o limite máximo de utilizações.");
	const { error: upErr } = await supabase.from("saas_subscriptions").update({
		applied_coupon: coupon.code,
		discount_percent: Number(coupon.discount_percent || 0),
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	}).eq("company_id", companyId);
	if (upErr) throw new Error(upErr.message);
	await supabase.from("saas_coupons").update({ used_count: Number(coupon.used_count || 0) + 1 }).eq("id", coupon.id);
	return {
		code: coupon.code,
		discountPercent: Number(coupon.discount_percent || 0),
		description: coupon.description
	};
}
async function toggleAutoRenew(companyId, autoRenew) {
	const { error } = await supabase.from("saas_subscriptions").update({
		auto_renew: autoRenew,
		updated_at: (/* @__PURE__ */ new Date()).toISOString()
	}).eq("company_id", companyId);
	if (error) throw new Error(error.message);
}
async function requestPlanChangeAndGenerateInvoice(params) {
	const [{ data: plan, error: pErr }, { data: sub }] = await Promise.all([supabase.from("saas_plans").select("*").eq("code", params.targetPlanCode).single(), supabase.from("saas_subscriptions").select("*").eq("company_id", params.companyId).single()]);
	if (pErr || !plan) throw new Error("Plano selecionado não encontrado.");
	const baseMonthly = Number(plan.monthly_price || 0);
	const rawAmount = params.billingCycle === "yearly" ? baseMonthly * 10 : baseMonthly;
	const discountPct = Number(sub?.discount_percent || 0);
	const discountAmount = Number((rawAmount * discountPct / 100).toFixed(2));
	const finalAmount = Number(Math.max(0, rawAmount - discountAmount).toFixed(2));
	const { data: invoice, error: invErr } = await supabase.from("saas_invoices").insert({
		company_id: params.companyId,
		plan_code: params.targetPlanCode,
		amount: rawAmount,
		discount_amount: discountAmount,
		final_amount: finalAmount,
		status: "pending",
		payment_method: params.paymentMethod,
		due_date: new Date(Date.now() + 2592e5).toISOString()
	}).select("*").single();
	if (invErr) throw new Error(invErr.message);
	return invoice;
}
async function processPaymentWebhookEvent(params) {
	const { data: invoice, error: invErr } = await supabase.from("saas_invoices").select("*").eq("id", params.invoiceId).single();
	if (invErr || !invoice) throw new Error("Fatura não encontrada.");
	const { data: sub } = await supabase.from("saas_subscriptions").select("*").eq("company_id", invoice.company_id).single();
	if (params.eventType === "payment.approved") {
		const daysToAdd = sub?.billing_cycle === "yearly" ? 365 : 30;
		const baseDate = sub?.expires_at && new Date(sub.expires_at) > /* @__PURE__ */ new Date() ? new Date(sub.expires_at) : /* @__PURE__ */ new Date();
		const nextExpires = new Date(baseDate.getTime() + daysToAdd * 24 * 60 * 60 * 1e3).toISOString();
		await supabase.from("saas_invoices").update({
			status: "paid",
			paid_at: (/* @__PURE__ */ new Date()).toISOString(),
			gateway_event_id: params.gatewayEventId || `wh_${Date.now()}`
		}).eq("id", invoice.id);
		await supabase.from("saas_subscriptions").update({
			plan_code: invoice.plan_code,
			status: "active",
			expires_at: nextExpires,
			grace_until: null,
			applied_coupon: null,
			discount_percent: 0,
			updated_at: (/* @__PURE__ */ new Date()).toISOString()
		}).eq("company_id", invoice.company_id);
	} else if (params.eventType === "payment.overdue") {
		const graceUntil = new Date(Date.now() + 432e6).toISOString();
		await supabase.from("saas_invoices").update({ status: "overdue" }).eq("id", invoice.id);
		await supabase.from("saas_subscriptions").update({
			status: "past_due",
			grace_until: graceUntil,
			updated_at: (/* @__PURE__ */ new Date()).toISOString()
		}).eq("company_id", invoice.company_id);
	} else if (params.eventType === "payment.refunded") {
		await supabase.from("saas_invoices").update({ status: "refunded" }).eq("id", invoice.id);
		await supabase.from("saas_subscriptions").update({
			status: "suspended",
			updated_at: (/* @__PURE__ */ new Date()).toISOString()
		}).eq("company_id", invoice.company_id);
	}
}
//#endregion
export { processPaymentWebhookEvent as a, toggleAutoRenew as c, getSubscriptionDashboard as i, buildPixCopyPastePayload as n, requestPlanChangeAndGenerateInvoice as o, getSaasBillingSettings as r, saveSaasBillingSettings as s, applyPromoCoupon as t };
