import { PageLoadingSkeleton } from "@/components/PageFeedback";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { UserPlus, Shield, LogOut, Ban, CheckCircle, Plus, Settings2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { RoleEditorModal } from "@/features/usuarios/RoleEditorModal";
import { FeatureGate } from "@/components/FeatureGate";
import { usePermissions } from "@/hooks/usePermissions";
import {
  cancelInviteRpc,
  fetchCompanyInvites,
  fetchCompanyRoles,
  fetchCompanyTeam,
  inviteMemberRpc,
  revokeMemberSessionsRpc,
  updateMemberRpc,
} from "@/repositories/team.repository";
import { dateTime, errMsg, percentBR, plural } from "@/utils/format";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { CompanyRole } from "@/types/permissions";

export const Route = createFileRoute("/_authenticated/usuarios")({
  head: () => ({ meta: [{ title: "Equipe e Permissões — NexaPDV" }] }),
  component: () => (
    <FeatureGate module="team">
      <UsuariosPage />
    </FeatureGate>
  ),
});

function UsuariosPage() {
  const qc = useQueryClient();
  const {
    permissions,
    isOwner,
    manageUsersMode,
    featureAccess,
    licenseCanWrite,
    isLoading: loadingPerms,
  } = usePermissions();
  // Cargos personalizados/matriz editável: Pro+ (permissoes_avancadas).
  // Equipe básica (convites e cargos padrão) vale em todos os planos.
  const advancedPermissions = featureAccess("permissoes_avancadas");

  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRoleId, setInviteRoleId] = useState("");
  const [inviting, setInviting] = useState(false);

  const [roleModalOpen, setRoleModalOpen] = useState(false);
  const [pendingRoleChange, setPendingRoleChange] = useState<{
    memberId: string;
    newRoleId: string;
    currentStatus: string;
    memberLabel: string;
    newRoleName: string;
  } | null>(null);
  const [editingRole, setEditingRole] = useState<CompanyRole | null>(null);

  const canManage = manageUsersMode !== "none";

  const { data: roles = [] } = useQuery({
    queryKey: ["company-roles"],
    queryFn: fetchCompanyRoles,
    enabled: canManage,
  });

  const { data: team = [], isLoading: loadingTeam } = useQuery({
    queryKey: ["company-team"],
    queryFn: fetchCompanyTeam,
    enabled: canManage,
  });

  const { data: invites = [], isLoading: loadingInvites } = useQuery({
    queryKey: ["company-invites"],
    queryFn: fetchCompanyInvites,
    enabled: canManage,
  });

  // Essencial: equipe básica = convidar/trocar apenas entre cargos
  // PADRÃO. Cargo personalizado (criado num plano superior antes de
  // um downgrade) não é atribuível fora do Pro+; o backend recusa
  // convite/troca para cargo personalizado sem permissoes_avancadas.
  const assignableRoles = roles.filter((r) => {
    if (!advancedPermissions && !r.is_system) return false;
    if (isOwner) return r.slug !== "proprietario";
    return r.slug !== "proprietario" && r.slug !== "gerente";
  });

  function refreshAll() {
    qc.invalidateQueries({ queryKey: ["company-roles"] });
    qc.invalidateQueries({ queryKey: ["company-team"] });
    qc.invalidateQueries({ queryKey: ["company-invites"] });
    qc.invalidateQueries({ queryKey: ["my-permissions"] });
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    const selectedRole = inviteRoleId || assignableRoles[0]?.id;
    if (!inviteEmail.trim() || !selectedRole) {
      toast.error("Preencha o e-mail e escolha o cargo.");
      return;
    }

    setInviting(true);
    try {
      await inviteMemberRpc({
        email: inviteEmail,
        fullName: inviteName,
        roleId: selectedRole,
      });
      toast.success(
        "Convite registrado! Quando o funcionário criar a conta com este e-mail, entrará direto na empresa.",
      );
      setInviteName("");
      setInviteEmail("");
      refreshAll();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setInviting(false);
    }
  }

  function handleChangeRole(
    memberId: string,
    newRoleId: string,
    currentStatus: string,
    memberLabel = "",
    newRoleName = "",
  ) {
    if (!licenseCanWrite) {
      toast.error("Licença em modo consulta: troca de cargo bloqueada.");
      refreshAll();
      return;
    }
    setPendingRoleChange({ memberId, newRoleId, currentStatus, memberLabel, newRoleName });
  }

  async function executeRoleChange() {
    if (!pendingRoleChange) return;
    const { memberId, newRoleId, currentStatus } = pendingRoleChange;
    setPendingRoleChange(null);
    try {
      await updateMemberRpc({ memberId, roleId: newRoleId, status: currentStatus });
      toast.success("Cargo atualizado!");
      refreshAll();
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  async function handleToggleBlock(memberId: string, roleId: string, currentStatus: string) {
    const nextStatus = currentStatus === "bloqueado" ? "ativo" : "bloqueado";
    try {
      await updateMemberRpc({ memberId, roleId, status: nextStatus });
      toast.success(
        nextStatus === "bloqueado"
          ? "Usuário bloqueado e sessões encerradas!"
          : "Acesso do usuário reativado!",
      );
      refreshAll();
    } catch (err) {
      toast.error(errMsg(err));
    }
  }

  async function handleRevokeSessions(memberId: string, email: string) {
    try {
      await revokeMemberSessionsRpc(memberId);
      toast.success(`Todas as sessões de ${email} foram encerradas!`);
      refreshAll();
    } catch (err) {
      toast.error(errMsg(err));
    }
  }
  if (loadingPerms) return <PageLoadingSkeleton rows={5} cards={3} />;

  if (!canManage) {
    return (
      <div className="flex h-full flex-col items-center justify-center text-center p-6">
        <Shield className="h-12 w-12 text-destructive mb-3" />
        <h1 className="text-3xl font-bold uppercase">Acesso Restrito</h1>
        <p className="text-muted-foreground mt-1">
          Seu cargo ({permissions?.role_name}) não possui permissão para gerenciar usuários.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-4xl font-bold uppercase">
            {advancedPermissions ? "Equipe e Permissões" : "Equipe"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {advancedPermissions
              ? "Convide funcionários, defina cargos e controle sessões ativas."
              : "Convide funcionários com cargos padrão e controle sessões ativas."}
          </p>
        </div>
        {isOwner && advancedPermissions && (
          <Button
            onClick={() => {
              setEditingRole(null);
              setRoleModalOpen(true);
            }}
          >
            <Plus className="h-4 w-4 mr-1.5" /> Novo Cargo Personalizado
          </Button>
        )}
      </div>

      {/* Formulário de Convite */}
      <form onSubmit={handleInvite} className="rounded-xl border bg-card p-4 space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-primary" /> Convidar Funcionário
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
          <Input
            placeholder="Nome do funcionário"
            value={inviteName}
            onChange={(e) => setInviteName(e.target.value)}
            required
          />
          <Input
            type="email"
            autoComplete="email"
            placeholder="E-mail de acesso"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            required
          />
          <select
            value={inviteRoleId || assignableRoles[0]?.id || ""}
            onChange={(e) => setInviteRoleId(e.target.value)}
            className="rounded-md border bg-background px-3 py-2 text-sm"
          >
            {assignableRoles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <Button type="submit" disabled={inviting || !licenseCanWrite}>
            {inviting ? "Enviando..." : "Gerar Convite"}
          </Button>
        </div>
      </form>

      {/* Convites Pendentes */}
      {loadingInvites && <p className="text-sm text-muted-foreground">Carregando convites...</p>}
      {invites.length > 0 && (
        <div className="rounded-xl border bg-card p-4 space-y-2">
          <h3 className="text-xs font-bold uppercase text-muted-foreground">
            Convites Aguardando Cadastro ({invites.length})
          </h3>
          <div className="divide-y">
            {invites.map((inv) => (
              <div
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
              >
                <div>
                  <span className="font-semibold">{inv.full_name || "Sem nome"}</span> —{" "}
                  <span className="text-muted-foreground">{inv.email}</span>
                  <Badge variant="secondary" className="ml-2">
                    {inv.company_roles?.name}
                  </Badge>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  onClick={async () => {
                    await cancelInviteRpc(inv.id);
                    toast.success("Convite cancelado.");
                    refreshAll();
                  }}
                >
                  <XCircle className="h-4 w-4 mr-1" /> Cancelar
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Membros Ativos da Empresa */}
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b text-left text-muted-foreground">
            <tr>
              <th className="p-3">Funcionário</th>
              <th>Cargo</th>
              <th>Status</th>
              <th>Último Acesso / Sessões</th>
              <th className="text-right p-3">Ações</th>
            </tr>
          </thead>
          <tbody>
            {loadingTeam ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-muted-foreground">
                  Carregando equipe...
                </td>
              </tr>
            ) : team.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-muted-foreground">
                  Nenhum funcionário cadastrado ainda. Convide pelo formulário acima.
                </td>
              </tr>
            ) : null}
            {team.map((m) => {
              const isMe = m.id === permissions?.user_id;
              const canEditThisMember =
                !isMe && (isOwner || (m.role_slug !== "proprietario" && m.role_slug !== "gerente"));

              return (
                <tr key={m.id} className="border-b last:border-0">
                  <td className="p-3">
                    <div className="font-semibold">
                      {m.full_name || m.email.split("@")[0]}{" "}
                      {isMe && (
                        <Badge variant="outline" className="ml-1">
                          Você
                        </Badge>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground">{m.email}</div>
                  </td>
                  <td>
                    {canEditThisMember && m.role_id ? (
                      <select
                        value={m.role_id}
                        onChange={(e) =>
                          handleChangeRole(
                            m.id,
                            e.target.value,
                            m.status,
                            m.email,
                            assignableRoles.find((r) => r.id === e.target.value)?.name,
                          )
                        }
                        className="rounded-md border bg-background px-2 py-1 text-xs"
                      >
                        {assignableRoles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <Badge variant={m.role_slug === "proprietario" ? "default" : "secondary"}>
                        {m.role_name}
                      </Badge>
                    )}
                  </td>
                  <td>
                    {m.status === "ativo" && <Badge variant="default">Ativo</Badge>}
                    {m.status === "bloqueado" && <Badge variant="destructive">Bloqueado</Badge>}
                    {m.status === "pendente" && <Badge variant="secondary">Pendente</Badge>}
                  </td>
                  <td className="text-xs text-muted-foreground">
                    <div>{m.last_sign_in_at ? dateTime(m.last_sign_in_at) : "Nunca entrou"}</div>
                    <div className="text-emerald-500 font-medium">
                      {plural(m.active_sessions, "sessão ativa", "sessões ativas")}
                    </div>
                  </td>
                  <td className="p-3 text-right space-x-1 whitespace-nowrap">
                    {canEditThisMember && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          title={
                            m.active_sessions > 0
                              ? "Encerrar sessões remotamente"
                              : "Nenhuma sessão ativa para encerrar"
                          }
                          disabled={m.active_sessions === 0 || !licenseCanWrite}
                          onClick={() => handleRevokeSessions(m.id, m.email)}
                        >
                          <LogOut className="h-3.5 w-3.5 mr-1" /> Deslogar
                        </Button>
                        {m.role_id && (
                          <Button
                            size="sm"
                            variant={m.status === "bloqueado" ? "default" : "destructive"}
                            disabled={!licenseCanWrite}
                            onClick={() => handleToggleBlock(m.id, m.role_id!, m.status)}
                          >
                            {m.status === "bloqueado" ? (
                              <>
                                <CheckCircle className="h-3.5 w-3.5 mr-1" /> Ativar
                              </>
                            ) : (
                              <>
                                <Ban className="h-3.5 w-3.5 mr-1" /> Bloquear
                              </>
                            )}
                          </Button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Matriz de cargos: Pro+ (permissoes_avancadas). No Essencial a
          tela é só equipe básica, sem matriz de permissões. */}
      {advancedPermissions && (
        <div className="rounded-xl border bg-card p-4 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider">
            Cargos e Matriz de Permissões
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {roles.map((r) => (
              <div
                key={r.id}
                className="rounded-lg border p-3 flex flex-col justify-between space-y-3 bg-muted/20"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="font-bold">{r.name}</span>
                    <Badge variant="outline" className="text-[10px]">
                      {r.is_system ? "Padrão" : "Personalizado"}
                    </Badge>
                  </div>
                  <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                    <li>Vendas PDV: {r.can_sell ? "✅" : "—"}</li>
                    <li>
                      Produtos / Estoque: {r.can_manage_products || r.can_move_stock ? "✅" : "—"}
                    </li>
                    <li>
                      Custos / Lucros: {r.can_view_costs ? "✅" : "—"} /{" "}
                      {r.can_view_profits ? "✅" : "—"}
                    </li>
                    <li>
                      Desconto:{" "}
                      {r.discount_mode === "unlimited" || r.discount_mode === "all"
                        ? "Ilimitado"
                        : r.discount_mode === "limited"
                          ? `Até ${percentBR(r.max_discount_percent)}`
                          : "—"}
                    </li>
                    <li>
                      Estorno:{" "}
                      {r.cancel_sale_mode === "all" || r.cancel_sale_mode === "direct"
                        ? "Direto"
                        : r.cancel_sale_mode === "auth_required" || r.cancel_sale_mode === "pin"
                          ? "Com PIN"
                          : "—"}
                    </li>
                  </ul>
                </div>
                {isOwner && advancedPermissions && r.slug !== "proprietario" && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full"
                    onClick={() => {
                      setEditingRole(r);
                      setRoleModalOpen(true);
                    }}
                  >
                    <Settings2 className="h-3.5 w-3.5 mr-1.5" /> Configurar Permissões
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <AlertDialog
        open={Boolean(pendingRoleChange)}
        onOpenChange={(open) => {
          if (!open) {
            setPendingRoleChange(null);
            refreshAll();
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Alterar cargo do funcionário?</AlertDialogTitle>
            <AlertDialogDescription>
              Alterar o cargo de {pendingRoleChange?.memberLabel || "este usuário"} para{" "}
              {pendingRoleChange?.newRoleName || "o novo cargo"}? As permissões mudam imediatamente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={executeRoleChange}>Alterar cargo</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {advancedPermissions && (
        <RoleEditorModal
          open={roleModalOpen}
          editingRole={editingRole}
          onClose={() => setRoleModalOpen(false)}
          onSuccess={refreshAll}
        />
      )}
    </div>
  );
}
