import { i as supabase } from "./client-CXoBwr5G.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/superadmin.service-DkKfNSrv.mjs
async function fetchSuperAdminOverview() {
	const { data, error } = await supabase.rpc("superadmin_get_overview");
	if (error) throw new Error(error.message);
	const payload = data || {};
	return {
		companies: payload.companies || [],
		plans: payload.plans || [],
		announcements: payload.announcements || [],
		logs: payload.logs || [],
		audits: payload.audits || []
	};
}
async function updateSaasSubscription(params) {
	const { error } = await supabase.rpc("superadmin_update_subscription", {
		_company_id: params.companyId,
		_status: params.status,
		_plan_code: params.planCode,
		_expires_at: params.expiresAt,
		_notes: params.notes || null,
		_justification: params.justification,
		_owner_name: params.ownerName || null,
		_owner_document: params.ownerDocument || null,
		_owner_phone: params.ownerPhone || null,
		_owner_email: params.ownerEmail || null,
		_contract_address: params.contractAddress || null
	});
	if (error) throw new Error(error.message);
}
async function createSaasAnnouncement(params) {
	const { error } = await supabase.rpc("superadmin_create_announcement", {
		_title: params.title,
		_message: params.message,
		_severity: params.severity,
		_target_company_id: params.targetCompanyId || null,
		_justification: params.justification || "Publicação de comunicado operacional"
	});
	if (error) throw new Error(error.message);
}
async function toggleAnnouncementActive(id, active) {
	const { error } = await supabase.from("saas_announcements").update({ active }).eq("id", id);
	if (error) throw new Error(error.message);
}
async function saveSaasPlan(plan) {
	const { error } = await supabase.from("saas_plans").upsert(plan, { onConflict: "code" });
	if (error) throw new Error(error.message);
}
async function fetchActiveSaasPlans() {
	const { data, error } = await supabase.from("saas_plans").select("*").eq("active", true).order("sort_order", { ascending: true }).order("monthly_price", { ascending: true });
	if (error) throw new Error(error.message);
	return (data || []).map((row) => ({
		...row,
		features: Array.isArray(row.features) ? row.features : []
	}));
}
async function resolveSystemLog(logId) {
	const { error } = await supabase.from("saas_system_logs").update({ resolved: true }).eq("id", logId);
	if (error) throw new Error(error.message);
}
async function inspectCompanyWithAudit(params) {
	const { data, error } = await supabase.rpc("superadmin_inspect_company", {
		_company_id: params.companyId,
		_justification: params.justification
	});
	if (error) throw new Error(error.message);
	return data || {
		company: {},
		members: []
	};
}
async function listPendingSaasInvoices() {
	const { data, error } = await supabase.from("saas_invoices").select(`
      id,
      company_id,
      plan_code,
      billing_cycle,
      final_amount,
      payment_method,
      status,
      due_date,
      created_at,
      companies ( name, document, email )
    `).in("status", [
		"pending",
		"overdue",
		"awaiting_approval"
	]).order("created_at", { ascending: false });
	if (error) throw new Error(error.message);
	return data || [];
}
//#endregion
export { listPendingSaasInvoices as a, toggleAnnouncementActive as c, inspectCompanyWithAudit as i, updateSaasSubscription as l, fetchActiveSaasPlans as n, resolveSystemLog as o, fetchSuperAdminOverview as r, saveSaasPlan as s, createSaasAnnouncement as t };
