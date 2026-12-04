import { r as __toESM } from "../_runtime.mjs";
import { d as upsertCompanyRoleRpc, i as fetchCompanyTeam, l as updateMemberRpc, n as fetchCompanyInvites, o as inviteMemberRpc, r as fetchCompanyRoles, s as revokeMemberSessionsRpc, t as cancelInviteRpc } from "./team.repository-uJN1J16B.mjs";
import { i as errMsg, r as dateTime } from "./format-DnxzoqY8.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { t as Input } from "./input-DUWl3pXP.mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { D as Shield, Gt as CircleX, W as Plus, Yt as CircleCheckBig, dt as LogOut, j as Settings2, mn as Ban, u as UserPlus } from "../_libs/lucide-react.mjs";
import { n as useQuery, r as useQueryClient } from "../_libs/tanstack__react-query.mjs";
import { t as usePermissions } from "./usePermissions-DnnZZPza.mjs";
import { t as Badge } from "./badge-D38b0D5K.mjs";
import { a as DialogHeader, i as DialogFooter, n as DialogContent, o as DialogTitle, t as Dialog } from "./dialog-BPffzP9G.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/usuarios-qGU2ozga.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function RoleEditorModal({ open, editingRole, onClose, onSuccess }) {
	const [name, setName] = (0, import_react.useState)("");
	const [canSell, setCanSell] = (0, import_react.useState)(true);
	const [canManageProducts, setCanManageProducts] = (0, import_react.useState)(false);
	const [canMoveStock, setCanMoveStock] = (0, import_react.useState)(false);
	const [canViewCosts, setCanViewCosts] = (0, import_react.useState)(false);
	const [cancelSaleMode, setCancelSaleMode] = (0, import_react.useState)("auth_required");
	const [discountMode, setDiscountMode] = (0, import_react.useState)("limited");
	const [maxDiscountPercent, setMaxDiscountPercent] = (0, import_react.useState)("10");
	const [closeCashMode, setCloseCashMode] = (0, import_react.useState)("own");
	const [canViewProfits, setCanViewProfits] = (0, import_react.useState)(false);
	const [manageUsersMode, setManageUsersMode] = (0, import_react.useState)("none");
	const [canConfigureCompany, setCanConfigureCompany] = (0, import_react.useState)(false);
	const [busy, setBusy] = (0, import_react.useState)(false);
	(0, import_react.useEffect)(() => {
		if (!open) return;
		if (editingRole) {
			setName(editingRole.name);
			setCanSell(editingRole.can_sell);
			setCanManageProducts(editingRole.can_manage_products);
			setCanMoveStock(editingRole.can_move_stock);
			setCanViewCosts(editingRole.can_view_costs);
			setCancelSaleMode(editingRole.cancel_sale_mode);
			setDiscountMode(editingRole.discount_mode);
			setMaxDiscountPercent(String(editingRole.max_discount_percent ?? 0));
			setCloseCashMode(editingRole.close_cash_mode);
			setCanViewProfits(editingRole.can_view_profits);
			setManageUsersMode(editingRole.manage_users_mode);
			setCanConfigureCompany(editingRole.can_configure_company);
		} else {
			setName("");
			setCanSell(true);
			setCanManageProducts(false);
			setCanMoveStock(false);
			setCanViewCosts(false);
			setCancelSaleMode("auth_required");
			setDiscountMode("limited");
			setMaxDiscountPercent("10");
			setCloseCashMode("own");
			setCanViewProfits(false);
			setManageUsersMode("none");
			setCanConfigureCompany(false);
		}
	}, [open, editingRole]);
	async function handleSave() {
		if (!name.trim()) {
			toast.error("Informe o nome do cargo.");
			return;
		}
		setBusy(true);
		try {
			await upsertCompanyRoleRpc({
				role_id: editingRole?.id ?? null,
				name: name.trim(),
				can_sell: canSell,
				can_manage_products: canManageProducts,
				can_move_stock: canMoveStock,
				can_view_costs: canViewCosts,
				cancel_sale_mode: cancelSaleMode,
				discount_mode: discountMode,
				max_discount_percent: discountMode === "limited" ? Number(maxDiscountPercent) || 0 : discountMode === "unlimited" ? 100 : 0,
				close_cash_mode: closeCashMode,
				can_view_profits: canViewProfits,
				manage_users_mode: manageUsersMode,
				can_configure_company: canConfigureCompany
			});
			toast.success(editingRole ? "Permissões do cargo atualizadas!" : "Novo cargo criado com sucesso!");
			onSuccess();
			onClose();
		} catch (e) {
			toast.error(errMsg(e));
		} finally {
			setBusy(false);
		}
	}
	const isOwnerRole = editingRole?.slug === "proprietario";
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Dialog, {
		open,
		onOpenChange: (next) => {
			if (!busy && !next) onClose();
		},
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogContent, {
			className: "max-w-lg max-h-[90vh] overflow-y-auto",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogHeader, { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(DialogTitle, {
					className: "text-2xl uppercase",
					children: editingRole ? `Permissões — ${editingRole.name}` : "Novo Cargo Personalizado"
				}) }),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-4 text-sm",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "space-y-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
								className: "text-xs font-bold uppercase text-muted-foreground",
								children: "Nome do Cargo"
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
								value: name,
								disabled: editingRole?.is_system,
								onChange: (e) => setName(e.target.value),
								placeholder: "Ex: Subgerente, Balconista, Conferente..."
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid grid-cols-1 sm:grid-cols-2 gap-2.5 rounded-lg border p-3 bg-muted/30",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
									className: "flex items-center gap-2 cursor-pointer",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
										type: "checkbox",
										disabled: isOwnerRole,
										checked: canSell,
										onChange: (e) => setCanSell(e.target.checked)
									}), "Realizar vendas (PDV)"]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
									className: "flex items-center gap-2 cursor-pointer",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
										type: "checkbox",
										disabled: isOwnerRole,
										checked: canManageProducts,
										onChange: (e) => setCanManageProducts(e.target.checked)
									}), "Cadastrar/editar produtos"]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
									className: "flex items-center gap-2 cursor-pointer",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
										type: "checkbox",
										disabled: isOwnerRole,
										checked: canMoveStock,
										onChange: (e) => setCanMoveStock(e.target.checked)
									}), "Movimentar estoque"]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
									className: "flex items-center gap-2 cursor-pointer",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
										type: "checkbox",
										disabled: isOwnerRole,
										checked: canViewCosts,
										onChange: (e) => setCanViewCosts(e.target.checked)
									}), "Visualizar custos"]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
									className: "flex items-center gap-2 cursor-pointer",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
										type: "checkbox",
										disabled: isOwnerRole,
										checked: canViewProfits,
										onChange: (e) => setCanViewProfits(e.target.checked)
									}), "Visualizar lucros"]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("label", {
									className: "flex items-center gap-2 cursor-pointer",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("input", {
										type: "checkbox",
										disabled: isOwnerRole,
										checked: canConfigureCompany,
										onChange: (e) => setCanConfigureCompany(e.target.checked)
									}), "Configurar empresa"]
								})
							]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "grid grid-cols-1 sm:grid-cols-2 gap-3",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "text-xs font-bold uppercase text-muted-foreground",
										children: "Cancelar / Estornar Vendas"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
										disabled: isOwnerRole,
										value: cancelSaleMode,
										onChange: (e) => setCancelSaleMode(e.target.value),
										className: "w-full rounded-md border bg-background p-2 text-sm",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "all",
												children: "Direto (Sem PIN)"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "auth_required",
												children: "Exige Autorização (PIN Gerente)"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "none",
												children: "Bloqueado"
											})
										]
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "text-xs font-bold uppercase text-muted-foreground",
										children: "Fechar Caixa"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
										disabled: isOwnerRole,
										value: closeCashMode,
										onChange: (e) => setCloseCashMode(e.target.value),
										className: "w-full rounded-md border bg-background p-2 text-sm",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "all",
												children: "Qualquer caixa"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "own",
												children: "Apenas o próprio caixa"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "none",
												children: "Bloqueado"
											})
										]
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "text-xs font-bold uppercase text-muted-foreground",
										children: "Aplicar Descontos"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
										disabled: isOwnerRole,
										value: discountMode,
										onChange: (e) => setDiscountMode(e.target.value),
										className: "w-full rounded-md border bg-background p-2 text-sm",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "unlimited",
												children: "Ilimitado"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "limited",
												children: "Limitado (%)"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "none",
												children: "Bloqueado"
											})
										]
									})]
								}),
								discountMode === "limited" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "text-xs font-bold uppercase text-muted-foreground",
										children: "Limite Máx. Desconto (%)"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
										type: "number",
										min: 0,
										max: 100,
										disabled: isOwnerRole,
										value: maxDiscountPercent,
										onChange: (e) => setMaxDiscountPercent(e.target.value)
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", {
										className: "text-xs font-bold uppercase text-muted-foreground",
										children: "Gerenciar Usuários"
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("select", {
										disabled: isOwnerRole,
										value: manageUsersMode,
										onChange: (e) => setManageUsersMode(e.target.value),
										className: "w-full rounded-md border bg-background p-2 text-sm",
										children: [
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "all",
												children: "Total (Todos os cargos)"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "limited",
												children: "Limitado (Apenas operadores)"
											}),
											/* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
												value: "none",
												children: "Bloqueado"
											})
										]
									})]
								})
							]
						})
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(DialogFooter, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
					variant: "outline",
					onClick: onClose,
					disabled: busy,
					children: "Cancelar"
				}), !isOwnerRole && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
					onClick: handleSave,
					disabled: busy,
					children: busy ? "Salvando..." : "Salvar Cargo"
				})] })
			]
		})
	});
}
function UsuariosPage() {
	const qc = useQueryClient();
	const { permissions, isOwner, manageUsersMode, isLoading: loadingPerms } = usePermissions();
	const [inviteName, setInviteName] = (0, import_react.useState)("");
	const [inviteEmail, setInviteEmail] = (0, import_react.useState)("");
	const [inviteRoleId, setInviteRoleId] = (0, import_react.useState)("");
	const [inviting, setInviting] = (0, import_react.useState)(false);
	const [roleModalOpen, setRoleModalOpen] = (0, import_react.useState)(false);
	const [editingRole, setEditingRole] = (0, import_react.useState)(null);
	const canManage = manageUsersMode !== "none";
	const { data: roles = [] } = useQuery({
		queryKey: ["company-roles"],
		queryFn: fetchCompanyRoles,
		enabled: canManage
	});
	const { data: team = [] } = useQuery({
		queryKey: ["company-team"],
		queryFn: fetchCompanyTeam,
		enabled: canManage
	});
	const { data: invites = [] } = useQuery({
		queryKey: ["company-invites"],
		queryFn: fetchCompanyInvites,
		enabled: canManage
	});
	const assignableRoles = roles.filter((r) => {
		if (isOwner) return r.slug !== "proprietario";
		return r.slug !== "proprietario" && r.slug !== "gerente";
	});
	function refreshAll() {
		qc.invalidateQueries({ queryKey: ["company-roles"] });
		qc.invalidateQueries({ queryKey: ["company-team"] });
		qc.invalidateQueries({ queryKey: ["company-invites"] });
		qc.invalidateQueries({ queryKey: ["my-permissions"] });
	}
	async function handleInvite(e) {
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
				roleId: selectedRole
			});
			toast.success("Convite registrado! Quando o funcionário criar a conta com este e-mail, entrará direto na empresa.");
			setInviteName("");
			setInviteEmail("");
			refreshAll();
		} catch (err) {
			toast.error(errMsg(err));
		} finally {
			setInviting(false);
		}
	}
	async function handleChangeRole(memberId, newRoleId, currentStatus) {
		try {
			await updateMemberRpc({
				memberId,
				roleId: newRoleId,
				status: currentStatus
			});
			toast.success("Cargo atualizado!");
			refreshAll();
		} catch (err) {
			toast.error(errMsg(err));
		}
	}
	async function handleToggleBlock(memberId, roleId, currentStatus) {
		const nextStatus = currentStatus === "bloqueado" ? "ativo" : "bloqueado";
		try {
			await updateMemberRpc({
				memberId,
				roleId,
				status: nextStatus
			});
			toast.success(nextStatus === "bloqueado" ? "Usuário bloqueado e sessões encerradas!" : "Acesso do usuário reativado!");
			refreshAll();
		} catch (err) {
			toast.error(errMsg(err));
		}
	}
	async function handleRevokeSessions(memberId, email) {
		try {
			await revokeMemberSessionsRpc(memberId);
			toast.success(`Todas as sessões de ${email} foram encerradas!`);
			refreshAll();
		} catch (err) {
			toast.error(errMsg(err));
		}
	}
	if (loadingPerms) return null;
	if (!canManage) return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "flex h-full flex-col items-center justify-center text-center p-6",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Shield, { className: "h-12 w-12 text-destructive mb-3" }),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
				className: "text-3xl font-bold uppercase",
				children: "Acesso Restrito"
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
				className: "text-muted-foreground mt-1",
				children: [
					"Seu cargo (",
					permissions?.role_name,
					") não possui permissão para gerenciar usuários."
				]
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
					children: "Equipe e Permissões"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "text-sm text-muted-foreground",
					children: "Convide funcionários, defina cargos e controle sessões ativas."
				})] }), isOwner && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
					onClick: () => {
						setEditingRole(null);
						setRoleModalOpen(true);
					},
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Plus, { className: "h-4 w-4 mr-1.5" }), " Novo Cargo Personalizado"]
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
				onSubmit: handleInvite,
				className: "rounded-xl border bg-card p-4 space-y-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h2", {
					className: "text-sm font-bold uppercase tracking-wider flex items-center gap-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(UserPlus, { className: "h-4 w-4 text-primary" }), " Convidar Funcionário"]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "grid grid-cols-1 md:grid-cols-4 gap-3",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							placeholder: "Nome do funcionário",
							value: inviteName,
							onChange: (e) => setInviteName(e.target.value),
							required: true
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
							type: "email",
							placeholder: "E-mail de acesso",
							value: inviteEmail,
							onChange: (e) => setInviteEmail(e.target.value),
							required: true
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
							value: inviteRoleId || assignableRoles[0]?.id || "",
							onChange: (e) => setInviteRoleId(e.target.value),
							className: "rounded-md border bg-background px-3 py-2 text-sm",
							children: assignableRoles.map((r) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
								value: r.id,
								children: r.name
							}, r.id))
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
							type: "submit",
							disabled: inviting,
							children: inviting ? "Enviando..." : "Gerar Convite"
						})
					]
				})]
			}),
			invites.length > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-xl border bg-card p-4 space-y-2",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h3", {
					className: "text-xs font-bold uppercase text-muted-foreground",
					children: [
						"Convites Aguardando Cadastro (",
						invites.length,
						")"
					]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "divide-y",
					children: invites.map((inv) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex flex-wrap items-center justify-between gap-2 py-2 text-sm",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "font-semibold",
								children: inv.full_name || "Sem nome"
							}),
							" —",
							" ",
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-muted-foreground",
								children: inv.email
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
								variant: "secondary",
								className: "ml-2",
								children: inv.company_roles?.name
							})
						] }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							size: "sm",
							variant: "ghost",
							className: "text-destructive",
							onClick: async () => {
								await cancelInviteRpc(inv.id);
								toast.success("Convite cancelado.");
								refreshAll();
							},
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleX, { className: "h-4 w-4 mr-1" }), " Cancelar"]
						})]
					}, inv.id))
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
								children: "Funcionário"
							}),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "Cargo" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "Status" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", { children: "Último Acesso / Sessões" }),
							/* @__PURE__ */ (0, import_jsx_runtime.jsx)("th", {
								className: "text-right p-3",
								children: "Ações"
							})
						] })
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("tbody", { children: team.map((m) => {
						const isMe = m.id === permissions?.user_id;
						const canEditThisMember = !isMe && (isOwner || m.role_slug !== "proprietario" && m.role_slug !== "gerente");
						return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("tr", {
							className: "border-b last:border-0",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
									className: "p-3",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "font-semibold",
										children: [
											m.full_name || m.email.split("@")[0],
											" ",
											isMe && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
												variant: "outline",
												className: "ml-1",
												children: "Você"
											})
										]
									}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
										className: "text-xs text-muted-foreground",
										children: m.email
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", { children: canEditThisMember && m.role_id ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
									value: m.role_id,
									onChange: (e) => handleChangeRole(m.id, e.target.value, m.status),
									className: "rounded-md border bg-background px-2 py-1 text-xs",
									children: assignableRoles.map((r) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
										value: r.id,
										children: r.name
									}, r.id))
								}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
									variant: m.role_slug === "proprietario" ? "default" : "secondary",
									children: m.role_name
								}) }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", { children: [
									m.status === "ativo" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
										variant: "default",
										children: "Ativo"
									}),
									m.status === "bloqueado" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
										variant: "destructive",
										children: "Bloqueado"
									}),
									m.status === "pendente" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
										variant: "secondary",
										children: "Pendente"
									})
								] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("td", {
									className: "text-xs text-muted-foreground",
									children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { children: m.last_sign_in_at ? dateTime(m.last_sign_in_at) : "Nunca entrou" }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
										className: "text-emerald-500 font-medium",
										children: [m.active_sessions, " sessão(ões) ativa(s)"]
									})]
								}),
								/* @__PURE__ */ (0, import_jsx_runtime.jsx)("td", {
									className: "p-3 text-right space-x-1 whitespace-nowrap",
									children: canEditThisMember && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
										size: "sm",
										variant: "outline",
										title: "Encerrar sessões remotamente",
										onClick: () => handleRevokeSessions(m.id, m.email),
										children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(LogOut, { className: "h-3.5 w-3.5 mr-1" }), " Deslogar"]
									}), m.role_id && /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Button, {
										size: "sm",
										variant: m.status === "bloqueado" ? "default" : "destructive",
										onClick: () => handleToggleBlock(m.id, m.role_id, m.status),
										children: m.status === "bloqueado" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(CircleCheckBig, { className: "h-3.5 w-3.5 mr-1" }), " Ativar"] }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Ban, { className: "h-3.5 w-3.5 mr-1" }), " Bloquear"] })
									})] })
								})
							]
						}, m.id);
					}) })]
				})
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "rounded-xl border bg-card p-4 space-y-3",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
					className: "text-sm font-bold uppercase tracking-wider",
					children: "Cargos e Matriz de Permissões"
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3",
					children: roles.map((r) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "rounded-lg border p-3 flex flex-col justify-between space-y-3 bg-muted/20",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "flex items-center justify-between",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "font-bold",
								children: r.name
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Badge, {
								variant: "outline",
								className: "text-[10px]",
								children: r.is_system ? "Padrão" : "Personalizado"
							})]
						}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("ul", {
							className: "mt-2 space-y-1 text-xs text-muted-foreground",
							children: [
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: ["Vendas PDV: ", r.can_sell ? "✅" : "—"] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: ["Produtos / Estoque: ", r.can_manage_products || r.can_move_stock ? "✅" : "—"] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [
									"Custos / Lucros: ",
									r.can_view_costs ? "✅" : "—",
									" /",
									" ",
									r.can_view_profits ? "✅" : "—"
								] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [
									"Desconto:",
									" ",
									r.discount_mode === "unlimited" ? "Ilimitado" : r.discount_mode === "limited" ? `Até ${r.max_discount_percent}%` : "—"
								] }),
								/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [
									"Estorno:",
									" ",
									r.cancel_sale_mode === "all" ? "Direto" : r.cancel_sale_mode === "auth_required" ? "Com PIN" : "—"
								] })
							]
						})] }), isOwner && r.slug !== "proprietario" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
							size: "sm",
							variant: "outline",
							className: "w-full",
							onClick: () => {
								setEditingRole(r);
								setRoleModalOpen(true);
							},
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Settings2, { className: "h-3.5 w-3.5 mr-1.5" }), " Configurar Permissões"]
						})]
					}, r.id))
				})]
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RoleEditorModal, {
				open: roleModalOpen,
				editingRole,
				onClose: () => setRoleModalOpen(false),
				onSuccess: refreshAll
			})
		]
	});
}
//#endregion
export { UsuariosPage as component };
