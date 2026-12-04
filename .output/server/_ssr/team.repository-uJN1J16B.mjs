import { i as supabase, r as getCurrentCompanyId } from "./client-CXoBwr5G.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/team.repository-uJN1J16B.mjs
async function fetchMyPermissions() {
	const { data, error } = await supabase.rpc("get_my_permissions");
	if (error) throw error;
	return data ?? null;
}
async function fetchCompanyRoles() {
	const { data, error } = await supabase.rpc("list_company_roles");
	if (error) throw error;
	return data || [];
}
async function fetchCompanyTeam() {
	const { data, error } = await supabase.rpc("list_company_team");
	if (error) throw error;
	return data || [];
}
async function fetchCompanyInvites() {
	const companyId = await getCurrentCompanyId();
	if (!companyId) return [];
	const { data, error } = await supabase.from("company_invites").select("*, company_roles(name)").eq("company_id", companyId).eq("status", "pendente").order("created_at", { ascending: false });
	if (error) throw error;
	return data || [];
}
async function upsertCompanyRoleRpc(params) {
	const { data, error } = await supabase.rpc("upsert_company_role", {
		_role_id: params.role_id,
		_name: params.name,
		_can_sell: params.can_sell,
		_can_manage_products: params.can_manage_products,
		_can_move_stock: params.can_move_stock,
		_can_view_costs: params.can_view_costs,
		_cancel_sale_mode: params.cancel_sale_mode,
		_discount_mode: params.discount_mode,
		_max_discount_percent: params.max_discount_percent,
		_close_cash_mode: params.close_cash_mode,
		_can_view_profits: params.can_view_profits,
		_manage_users_mode: params.manage_users_mode,
		_can_configure_company: params.can_configure_company
	});
	if (error) throw error;
	return data;
}
async function inviteMemberRpc(params) {
	const { data, error } = await supabase.rpc("invite_company_member", {
		_email: params.email,
		_full_name: params.fullName,
		_role_id: params.roleId
	});
	if (error) throw error;
	return data;
}
async function cancelInviteRpc(inviteId) {
	const { error } = await supabase.from("company_invites").update({ status: "cancelado" }).eq("id", inviteId);
	if (error) throw error;
}
async function updateMemberRpc(params) {
	const { error } = await supabase.rpc("update_company_member", {
		_member_id: params.memberId,
		_role_id: params.roleId,
		_status: params.status
	});
	if (error) throw error;
}
async function revokeMemberSessionsRpc(memberId) {
	const { error } = await supabase.rpc("revoke_member_sessions", { _member_id: memberId });
	if (error) throw error;
}
async function sendPasswordRecoveryEmail(email) {
	const redirectTo = `${window.location.origin}/auth?mode=reset`;
	const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
	if (error) throw error;
}
async function updateOwnPassword(newPassword) {
	const { error } = await supabase.auth.updateUser({ password: newPassword });
	if (error) throw error;
}
//#endregion
export { fetchMyPermissions as a, sendPasswordRecoveryEmail as c, upsertCompanyRoleRpc as d, fetchCompanyTeam as i, updateMemberRpc as l, fetchCompanyInvites as n, inviteMemberRpc as o, fetchCompanyRoles as r, revokeMemberSessionsRpc as s, cancelInviteRpc as t, updateOwnPassword as u };
