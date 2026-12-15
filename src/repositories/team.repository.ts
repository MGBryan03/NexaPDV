import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import type {
  CompanyInvite,
  CompanyMember,
  CompanyRole,
  UserPermissions,
} from "@/types/permissions";

export async function fetchMyPermissions(): Promise<UserPermissions | null> {
  const { data, error } = await supabase.rpc("get_my_permissions");
  if (error) throw error;
  return (data as unknown as UserPermissions) ?? null;
}

export async function fetchCompanyRoles(): Promise<CompanyRole[]> {
  const { data, error } = await supabase.rpc("list_company_roles");
  if (error) throw error;
  return (data || []) as unknown as CompanyRole[];
}

export async function fetchCompanyTeam(): Promise<CompanyMember[]> {
  const { data, error } = await supabase.rpc("list_company_team");
  if (error) throw error;
  return (data || []) as unknown as CompanyMember[];
}

export async function fetchCompanyInvites(): Promise<CompanyInvite[]> {
  const companyId = await getCurrentCompanyId();
  if (!companyId) return [];

  const { data, error } = await supabase
    .from("company_invites")
    .select("*, company_roles(name)")
    .eq("company_id", companyId)
    .eq("status", "pendente")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return (data || []).map((row) => ({ ...row, status: row.status as CompanyInvite["status"] }));
}

export async function upsertCompanyRoleRpc(
  params: Omit<CompanyRole, "id" | "company_id" | "slug" | "is_system"> & {
    role_id: string | null;
  },
) {
  const { data, error } = await supabase.rpc("upsert_company_role", {
    _role_id: params.role_id || "",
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
    _can_configure_company: params.can_configure_company,
  });

  if (error) throw error;
  return data;
}

export async function inviteMemberRpc(params: { email: string; fullName: string; roleId: string }) {
  const { data, error } = await supabase.rpc("invite_company_member", {
    _email: params.email,
    _full_name: params.fullName,
    _role_id: params.roleId,
  });

  if (error) throw error;
  return data;
}

export async function cancelInviteRpc(inviteId: string) {
  const { error } = await supabase
    .from("company_invites")
    .update({ status: "cancelado" })
    .eq("id", inviteId);

  if (error) throw error;
}

export async function updateMemberRpc(params: {
  memberId: string;
  roleId: string;
  status: string;
}) {
  const { error } = await supabase.rpc("update_company_member", {
    _member_id: params.memberId,
    _role_id: params.roleId,
    _status: params.status,
  });

  if (error) throw error;
}

export async function revokeMemberSessionsRpc(memberId: string) {
  const { error } = await supabase.rpc("revoke_member_sessions", {
    _member_id: memberId,
  });

  if (error) throw error;
}

export async function sendPasswordRecoveryEmail(email: string) {
  const redirectTo = `${window.location.origin}/auth?mode=reset`;
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
  if (error) throw error;
}

export async function updateOwnPassword(newPassword: string) {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}
