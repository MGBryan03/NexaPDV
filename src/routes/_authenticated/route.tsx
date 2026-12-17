import { createFileRoute, Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { OfflineSyncIndicator } from "@/components/OfflineSyncIndicator";
import { DesktopStationPanel } from "@/components/DesktopStationPanel";
import {
  isDemoModeActive,
  resetDemoEnvironment,
  exitDemoEnvironment,
  DEMO_ROLE_PRESETS,
  type DemoRolePreset,
} from "@/services/demo-environment.service";
import {
  LogOut,
  LayoutDashboard,
  ShoppingCart,
  Package,
  Receipt,
  Store,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  Menu,
  X,
  BarChart3,
  FileBarChart2,
  HeartHandshake,
  Truck,
  Crown,
  Plug,
  FileCheck2,
  CreditCard,
  LifeBuoy,
  Rocket,
  Globe,
} from "lucide-react";
import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { checkUserStatus } from "@/lib/data";
import { usePermissions } from "@/hooks/usePermissions";
import { useUiPreferences } from "@/hooks/useUiPreferences";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { errMsg } from "@/utils/format";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Utensils } from "lucide-react";
import { normalizeModuleId } from "@/lib/commercial-catalog";
import { canAccessMenu, type MenuKey } from "@/lib/access-matrix";
import {
  BusinessSegmentId,
  SystemModuleId,
  getSegmentDefinition,
} from "@/config/business-segments";

export const Route = createFileRoute("/_authenticated")({
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { theme, toggleTheme, sidebarCollapsed, toggleSidebar } = useUiPreferences();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [demoActive, setDemoActive] = useState(() => isDemoModeActive());
  const [demoRole, setDemoRole] = useState<DemoRolePreset["slug"]>("admin");

  const {
    isLoading: permissionsLoading,
    permissions,
    canConfigureCompany,
    isSuperadmin: isSuperadminHook,
    planCode,
    featureAccess,
    featureReadAccess,
    ...rolePermissions
  } = usePermissions();

  const [configOpen, setConfigOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmEmail, setConfirmEmail] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingConfig, setSavingConfig] = useState(false);
  const [selectedSegment, setSelectedSegment] = useState<BusinessSegmentId>("general_retail");
  const [enabledModules, setEnabledModules] = useState<SystemModuleId[]>(
    getSegmentDefinition("general_retail").defaultModules,
  );
  const [isSuperadmin, setIsSuperadmin] = useState(false);

  useEffect(() => {
    let active = true;
    let profileChannel: ReturnType<typeof supabase.channel> | null = null;
    let planChannel: ReturnType<typeof supabase.channel> | null = null;

    async function enforceActiveSession(reason?: string) {
      let status = await checkUserStatus();
      if (!active) return;
      if (status === "unauthenticated") {
        await new Promise((res) => setTimeout(res, 350));
        if (!active) return;
        status = await checkUserStatus();
      }
      if (status !== "ativo") {
        qc.clear();
        await supabase.auth.signOut();
        if (reason) toast.error(reason);
        window.location.href = "/auth";
      }
    }

    async function initSessionGuard() {
      await enforceActiveSession();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!active || !user) return;

      profileChannel = supabase
        .channel(`user-lifecycle-${user.id}`)
        .on(
          "postgres_changes",
          {
            event: "UPDATE",
            schema: "public",
            table: "user_profiles",
            filter: `id=eq.${user.id}`,
          },
          async (payload) => {
            const next = payload.new as { status?: string; company_id?: string | null };
            const nextStatus = String(next?.status || "").toLowerCase();
            if (nextStatus !== "ativo" || !next?.company_id) {
              await enforceActiveSession("Seu acesso foi revogado ou alterado pelo administrador.");
              return;
            }
            qc.invalidateQueries({ queryKey: ["my-permissions"] });
            qc.invalidateQueries({ queryKey: ["current-company"] });
            toast.info("Suas permissões de acesso foram atualizadas.");
          },
        )
        .subscribe();

      // Downgrade/upgrade feito pelo superadmin (outra sessão) precisa
      // refletir no menu/rotas desta sessão na hora, sem relogar:
      // qualquer mudança na empresa/assinatura invalida o contexto de
      // plano e a empresa atual (antes só o cache de 10s/foco, e o
      // enabledModules em useState nunca era relido).
      const { data: myProfile } = await supabase
        .from("user_profiles")
        .select("company_id")
        .eq("id", user.id)
        .maybeSingle();
      if (active && myProfile?.company_id) {
        const invalidatePlan = () => {
          qc.invalidateQueries({ queryKey: ["my-company-plan-context"] });
          qc.invalidateQueries({ queryKey: ["current-company"] });
          qc.invalidateQueries({ queryKey: ["my-permissions"] });
          qc.invalidateQueries({ queryKey: ["my-subscription-dashboard"] });
        };
        planChannel = supabase
          .channel(`company-plan-${myProfile.company_id}`)
          .on(
            "postgres_changes",
            {
              event: "UPDATE",
              schema: "public",
              table: "companies",
              filter: `id=eq.${myProfile.company_id}`,
            },
            invalidatePlan,
          )
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "saas_subscriptions",
              filter: `company_id=eq.${myProfile.company_id}`,
            },
            invalidatePlan,
          )
          .subscribe();
      }
    }

    initSessionGuard();

    const { data: authSub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        void supabase.auth.getSession().then(({ data }) => {
          if (!data.session && active) {
            qc.clear();
            window.location.href = "/auth";
          }
        });
      } else if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        qc.invalidateQueries({ queryKey: ["my-permissions"] });
        qc.invalidateQueries({ queryKey: ["my-company-plan-context"] });
        enforceActiveSession("Sua sessão ou permissão foi revogada.");
      }
    });

    const intervalId = window.setInterval(() => {
      enforceActiveSession("Sua sessão expirou ou seu acesso foi revogado.");
    }, 30_000);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        enforceActiveSession("Sua sessão expirou ou seu acesso foi revogado.");
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibility);
      authSub.subscription.unsubscribe();
      if (profileChannel) supabase.removeChannel(profileChannel);
      if (planChannel) supabase.removeChannel(planChannel);
    };
  }, [qc]);

  const { data: company } = useQuery({
    queryKey: ["current-company"],
    queryFn: async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user) return null;

      if (session.user.email && !confirmEmail) {
        setConfirmEmail(session.user.email);
      }

      const [{ data: profile }, { data: nexaAdmin }] = await Promise.all([
        supabase.from("user_profiles").select("company_id").eq("id", session.user.id).maybeSingle(),
        // Superadmin só via platform_staff (Revisão 3 §6.1).
        supabase.rpc("is_nexa_admin"),
      ]);

      setIsSuperadmin(Boolean(nexaAdmin));

      if (!profile?.company_id) return null;

      const { data: comp } = await supabase
        .from("companies")
        .select("id, name, business_segment, enabled_modules")
        .eq("id", profile.company_id)
        .maybeSingle();

      const { data: pinSet } = await supabase.rpc("has_manager_pin");
      if (comp) {
        if (!newName) setNewName(comp.name);
        const segDef = getSegmentDefinition(comp.business_segment);
        setSelectedSegment(segDef.id);
        const mods = comp.enabled_modules as unknown as SystemModuleId[] | undefined;
        setEnabledModules(Array.isArray(mods) && mods.length > 0 ? mods : segDef.defaultModules);
      }
      return comp ? { ...comp, manager_pin_set: Boolean(pinSet) } : comp;
    },
    staleTime: 1000 * 10,
    refetchOnWindowFocus: true,
  });
  async function handleSaveConfig() {
    if (!newName.trim()) return void toast.error("O nome não pode ficar vazio");

    setSavingConfig(true);
    try {
      const companyId = await getCurrentCompanyId();
      if (!companyId) throw new Error("Empresa não identificada.");

      const { error } = await supabase
        .from("companies")
        .update({ name: newName.trim() })
        .eq("id", companyId);

      if (error) throw error;

      if (newPin.trim()) {
        if (!/^\d{4,8}$/.test(newPin.trim())) {
          throw new Error("O PIN do gerente deve ter entre 4 e 8 números.");
        }
        if (!confirmEmail.trim() || !confirmPassword.trim()) {
          throw new Error(
            "Informe seu e-mail e senha de login para definir ou alterar o PIN do gerente.",
          );
        }

        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (
          session?.user?.email &&
          session.user.email.toLowerCase() !== confirmEmail.trim().toLowerCase()
        ) {
          throw new Error("O e-mail informado não corresponde à conta logada.");
        }

        const { error: authError } = await supabase.auth.signInWithPassword({
          email: confirmEmail.trim(),
          password: confirmPassword,
        });

        if (authError) {
          throw new Error("E-mail ou senha de login incorretos. PIN não alterado.");
        }

        const { error: pinError } = await supabase.rpc("set_manager_pin", {
          _new_pin: newPin.trim(),
        });

        if (pinError) throw pinError;
      }

      toast.success(
        newPin.trim()
          ? "Nome da empresa e PIN do gerente atualizados com sucesso!"
          : "Configurações atualizadas com sucesso!",
      );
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
  const effectiveSuperadmin = Boolean(isSuperadmin || isSuperadminHook);
  // Ids legados (products/customers/segment_ops) e canônicos
  // (estoque/crm/operacoes) são o mesmo módulo (normalizeModuleId).
  // Superadmin Nexa vê todos os módulos, mesmo fora do segmento/empresa.
  const hasModule = (mod: SystemModuleId) =>
    effectiveSuperadmin ||
    enabledModules.some((m) => normalizeModuleId(m) === normalizeModuleId(mod));

  // Visibilidade = política única de módulos (plano + enabled_modules +
  // licença) + matriz do cargo (src/lib/access-matrix.ts): cards dos
  // planos decidem (Essencial sem dashboard/financeiro/CRM/compras).
  const menuCtx = {
    isSuperadmin: effectiveSuperadmin,
    permissions: {
      isOwner: rolePermissions.isOwner,
      canSell: rolePermissions.canSell,
      canManageProducts: rolePermissions.canManageProducts,
      canMoveStock: rolePermissions.canMoveStock,
      canViewCosts: rolePermissions.canViewCosts,
      canViewProfits: rolePermissions.canViewProfits,
      canConfigureCompany,
      canManageSuppliers: rolePermissions.canManageSuppliers,
      canPaySuppliers: rolePermissions.canPaySuppliers,
      canManageSubscription: rolePermissions.canManageSubscription,
      cancelSaleMode: rolePermissions.cancelSaleMode,
      refundSaleMode: rolePermissions.refundSaleMode,
      discountMode: rolePermissions.discountMode,
      maxDiscountPercent: rolePermissions.maxDiscountPercent,
      closeCashMode: rolePermissions.closeCashMode,
      manageUsersMode: rolePermissions.manageUsersMode,
    },
    featureReadAccess,
    featureAccess,
    hasModule: (mod: string) => hasModule(mod as SystemModuleId),
    hasSegmentOperation: Boolean(segmentDef.operationNavTitle),
  };
  const menu = (key: MenuKey) => canAccessMenu(key, menuCtx);

  const menuItems = [
    {
      title: "Dashboard",
      url: "/dashboard",
      shortcut: "Alt+1",
      icon: BarChart3,
      visible: menu("dashboard"),
    },
    {
      title: "Ponto de Venda",
      url: "/pdv",
      shortcut: "Alt+2",
      icon: ShoppingCart,
      visible: menu("pdv"),
    },
    {
      title: segmentDef.operationNavTitle || "Operação Segmento",
      url: "/operacao",
      shortcut: "Alt+O",
      icon: Utensils,
      visible: menu("operacao"),
    },
    {
      title: "Pedidos Online",
      url: "/pedidos-online",
      shortcut: "Alt+E",
      icon: Globe,
      visible: menu("pedidos-online"),
    },
    {
      title: "Produtos & Estoque",
      url: "/produtos",
      shortcut: "Alt+3",
      icon: Package,
      visible: menu("produtos"),
    },
    {
      title: "Compras & Fornecedores",
      url: "/compras",
      shortcut: "Alt+4",
      icon: Truck,
      visible: menu("compras"),
    },
    {
      title: "Histórico de Vendas",
      url: "/vendas",
      shortcut: "Alt+5",
      icon: Receipt,
      visible: menu("vendas"),
    },
    {
      title: "Clientes & CRM",
      url: "/clientes",
      shortcut: "Alt+6",
      icon: HeartHandshake,
      visible: menu("clientes"),
    },
    {
      title: "Controle de Caixa",
      url: "/caixa",
      shortcut: "Alt+7",
      icon: LayoutDashboard,
      visible: menu("caixa"),
    },
    {
      title: "Financeiro",
      url: "/financeiro",
      shortcut: "Alt+8",
      icon: Wallet,
      visible: menu("financeiro"),
    },
    {
      title: "Relatórios",
      url: "/relatorios",
      shortcut: "Alt+9",
      icon: FileBarChart2,
      visible: menu("relatorios"),
    },
    {
      title: featureAccess("permissoes_avancadas") ? "Equipe & Permissões" : "Equipe",
      url: "/usuarios",
      shortcut: "Alt+0",
      icon: Users,
      visible: menu("equipe"),
    },
    {
      title: "Integrações & API",
      url: "/integracoes",
      shortcut: "Alt+I",
      icon: Plug,
      visible: menu("integracoes"),
    },
    {
      title: "Módulo Fiscal",
      url: "/fiscal",
      shortcut: "Alt+F",
      icon: FileCheck2,
      visible: menu("fiscal"),
    },
    {
      title: "Minha Assinatura",
      url: "/minha-assinatura",
      shortcut: "Alt+M",
      icon: CreditCard,
      visible: menu("assinatura"),
    },
    {
      title: "Implantação",
      url: "/onboarding",
      shortcut: "Alt+G",
      icon: Rocket,
      visible: menu("implantacao"),
    },
    {
      title: "Ajuda & Suporte",
      url: "/suporte",
      shortcut: "Alt+H",
      icon: LifeBuoy,
      visible: menu("suporte"),
    },
    {
      title: "Superadmin",
      url: "/superadmin",
      shortcut: "Alt+S",
      icon: Crown,
      visible: menu("superadmin"),
    },
  ].filter((item) => item.visible);

  const currentPath = typeof window !== "undefined" ? window.location.pathname : "";
  // Enquanto permissões/plano carregam, quem decide é o FeatureGate da
  // rota (não monta a página); não mostrar bloqueio falso no layout.
  // Superadmin Nexa acessa qualquer rota autenticada, sem restrição de
  // plano/cargo/módulo (o FeatureGate e o banco aplicam a mesma exceção).
  const isRouteAllowed =
    permissionsLoading ||
    effectiveSuperadmin ||
    currentPath === "/" ||
    menuItems.some((item) => currentPath === item.url || currentPath.startsWith(`${item.url}/`));

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.altKey && (e.key === "b" || e.key === "B")) {
        e.preventDefault();
        toggleSidebar();
        return;
      }
      // Alt+tecla segue o atalho EXIBIDO no item (letra ou dígito),
      // nunca a posição na lista visível.
      if (e.altKey && /^[a-z0-9]$/i.test(e.key)) {
        const target = menuItems.find(
          (item) => item.shortcut.toLowerCase() === `alt+${e.key.toLowerCase()}`,
        );
        if (target) {
          e.preventDefault();
          navigate({ to: target.url });
        }
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuItems, navigate, toggleSidebar]);

  const isDark = theme === "dark";
  return (
    <div
      className={`flex min-h-screen w-full transition-colors duration-150 ${
        isDark ? "bg-[#0a192f] text-slate-100" : "bg-slate-100 text-slate-900"
      }`}
    >
      {/* Overlay mobile / tablet */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Recolhível (Desktop) & Drawer Tátil (Tablet/Mobile) */}
      <aside
        aria-label="Menu principal"
        className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r transition-all duration-200 lg:static ${
          isDark
            ? "border-slate-800 bg-[#0d1e3d] text-white"
            : "border-slate-200 bg-white text-slate-900 shadow-sm"
        } ${sidebarCollapsed ? "lg:w-[76px]" : "lg:w-64"} w-72 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        {/* Cabeçalho da Loja + Botão Recolher */}
        <div
          className={`p-3.5 border-b flex items-center justify-between gap-2 ${
            isDark ? "border-slate-800 bg-[#0b1a36]" : "border-slate-200 bg-slate-50"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Store className="h-6 w-6 text-[#10b981] shrink-0" />
            {!sidebarCollapsed && (
              <div className="flex flex-col min-w-0">
                <span className="font-bold text-sm uppercase tracking-wider truncate leading-tight">
                  {company?.name || "NexaPDV"}
                </span>
                <span className="text-[10px] text-[#10b981] font-semibold tracking-wide mt-0.5 uppercase truncate">
                  {permissions?.role_name || "Carregando perfil..."}
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? "Expandir menu (Alt+B)" : "Recolher menu (Alt+B)"}
            aria-label={sidebarCollapsed ? "Expandir menu" : "Recolher menu"}
            className={`hidden lg:inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition cursor-pointer ${
              isDark
                ? "text-slate-400 hover:bg-[#112240] hover:text-white"
                : "text-slate-500 hover:bg-slate-200 hover:text-slate-900"
            }`}
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Fechar menu"
            className="lg:hidden inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Links de Navegação (Alvos táteis amplos >= 44px) */}
        <nav className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {!sidebarCollapsed && (
            <div className="text-slate-400 text-[11px] px-2.5 py-1.5 uppercase tracking-widest font-semibold">
              Navegação
            </div>
          )}

          {menuItems.map((item) => (
            <Link
              key={item.title}
              to={item.url}
              onClick={() => setMobileMenuOpen(false)}
              title={`${item.title} (${item.shortcut})`}
              className={`flex items-center gap-3 rounded-xl px-3 min-h-[46px] text-sm font-medium transition-colors ${
                sidebarCollapsed ? "lg:justify-center lg:px-0" : "justify-between"
              } ${
                isDark
                  ? "text-slate-300 hover:bg-[#112240] hover:text-white"
                  : "text-slate-700 hover:bg-slate-100 hover:text-slate-950"
              }`}
              activeProps={{
                className: "!bg-[#10b981] !text-white font-semibold shadow-sm",
              }}
            >
              <span className="flex items-center gap-3 min-w-0">
                <item.icon className="h-5 w-5 shrink-0" />
                {!sidebarCollapsed && <span className="leading-tight">{item.title}</span>}
              </span>
              {!sidebarCollapsed && (
                <span className="hidden 2xl:inline text-[10px] font-mono opacity-65">
                  {item.shortcut}
                </span>
              )}
            </Link>
          ))}
        </nav>

        <Link
          to="/site"
          title="Ver Site Comercial"
          className={`flex items-center w-full min-h-[42px] rounded-md px-3 font-medium text-sm transition-colors ${
            sidebarCollapsed ? "lg:justify-center lg:px-0" : "justify-start"
          } ${
            isDark
              ? "text-slate-300 hover:text-white hover:bg-[#112240]"
              : "text-slate-700 hover:text-slate-950 hover:bg-slate-200"
          }`}
        >
          <Globe
            className={`h-4 w-4 text-[#10b981] shrink-0 ${sidebarCollapsed ? "" : "mr-2.5"}`}
          />
          {!sidebarCollapsed && <span>Site Comercial</span>}
        </Link>

        {/* Rodapé da Sidebar: Tema Claro/Escuro, Configurar Empresa e Sair */}
        <div
          className={`p-3 border-t space-y-1.5 ${
            isDark ? "border-slate-800 bg-[#0b1a36]" : "border-slate-200 bg-slate-50"
          }`}
        >
          <Button
            type="button"
            variant="ghost"
            onClick={toggleTheme}
            title={isDark ? "Alternar para Tema Claro" : "Alternar para Tema Escuro"}
            className={`w-full min-h-[42px] font-medium text-sm ${
              sidebarCollapsed ? "lg:justify-center lg:px-0" : "justify-start"
            } ${
              isDark
                ? "text-slate-300 hover:text-white hover:bg-[#112240]"
                : "text-slate-700 hover:text-slate-950 hover:bg-slate-200"
            }`}
          >
            {isDark ? (
              <Sun
                className={`h-4 w-4 text-amber-400 shrink-0 ${sidebarCollapsed ? "" : "mr-2.5"}`}
              />
            ) : (
              <Moon
                className={`h-4 w-4 text-slate-700 shrink-0 ${sidebarCollapsed ? "" : "mr-2.5"}`}
              />
            )}
            {!sidebarCollapsed && <span>{isDark ? "Tema Claro" : "Tema Escuro"}</span>}
          </Button>

          {canConfigureCompany && (
            <Button
              type="button"
              variant="ghost"
              title="Configurar Empresa"
              className={`w-full min-h-[42px] font-medium text-sm ${
                sidebarCollapsed ? "lg:justify-center lg:px-0" : "justify-start"
              } ${
                isDark
                  ? "text-slate-300 hover:text-white hover:bg-[#112240]"
                  : "text-slate-700 hover:text-slate-950 hover:bg-slate-200"
              }`}
              onClick={() => {
                setNewPin("");
                setConfirmPassword("");
                setConfigOpen(true);
              }}
            >
              <Settings
                className={`h-4 w-4 text-[#10b981] shrink-0 ${sidebarCollapsed ? "" : "mr-2.5"}`}
              />
              {!sidebarCollapsed && <span>Configurar Empresa</span>}
            </Button>
          )}

          <Button
            type="button"
            variant="ghost"
            title="Sair do Sistema"
            className={`w-full min-h-[42px] text-slate-400 hover:text-destructive hover:bg-destructive/10 font-medium text-sm ${
              sidebarCollapsed ? "lg:justify-center lg:px-0" : "justify-start"
            }`}
            onClick={handleLogout}
          >
            <LogOut className={`h-4 w-4 shrink-0 ${sidebarCollapsed ? "" : "mr-2.5"}`} />
            {!sidebarCollapsed && <span>Sair do Sistema</span>}
          </Button>
        </div>
      </aside>
      {/* Área Principal Responsiva */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Barra Superior de Status (Tablet/Mobile + Indicador de Conexão) */}
        <header
          className={`sticky top-0 z-30 flex items-center justify-between gap-3 border-b px-4 py-2.5 lg:px-6 ${
            isDark
              ? "border-slate-800/80 bg-[#0a192f]/95 backdrop-blur-xs"
              : "border-slate-200 bg-white/95 backdrop-blur-xs"
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu de navegação"
              className="lg:hidden h-10 px-3"
            >
              <Menu className="h-5 w-5 mr-1.5" />
              Menu
            </Button>

            <span className="text-xs font-semibold uppercase tracking-wider opacity-75 truncate">
              {company?.name || "NexaPDV"} · {permissions?.role_name || "Operador"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <OfflineSyncIndicator />
          </div>
        </header>

        {effectiveSuperadmin && !(demoActive && effectiveSuperadmin) && (
          <div className="border-b border-violet-500/40 bg-violet-500/10 px-4 py-1.5 text-[11px] font-medium text-violet-300">
            Modo SuperAdmin: todos os módulos visíveis para teste. Plano da empresa:{" "}
            <span className="uppercase font-bold">{planCode}</span> — o cliente vê só o contratado.
          </div>
        )}
        {/* Demo é ferramenta interna: flag local não muda plano nem
            aparece para cliente comum. */}
        {demoActive && effectiveSuperadmin && (
          <div className="bg-amber-500/15 border-b border-amber-500/40 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-amber-300">
              <span className="inline-block w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
              <span>
                AMBIENTE DEMONSTRATIVO (SIMULAÇÃO) — Dados fictícios; pagamentos reais, mensagens e
                emissão fiscal bloqueados.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <select
                aria-label="Cargo demonstrativo"
                value={demoRole}
                onChange={(e) => {
                  const nextRole = e.target.value as DemoRolePreset["slug"];
                  setDemoRole(nextRole);
                  const found = DEMO_ROLE_PRESETS.find((r) => r.slug === nextRole);
                  toast.info(`Perfil simulado: ${found?.label ?? nextRole}`);
                }}
                className="rounded border border-amber-500/40 bg-slate-900 px-2 py-1 text-amber-200"
              >
                {DEMO_ROLE_PRESETS.map((r) => (
                  <option key={r.slug} value={r.slug}>
                    Cargo: {r.label}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs border-amber-500/40 text-amber-200 hover:bg-amber-500/20"
                onClick={() => {
                  resetDemoEnvironment();
                  toast.success("Ambiente demonstrativo reiniciado com dados fictícios limpos.");
                }}
              >
                Resetar Demo
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 text-xs text-amber-200 hover:bg-amber-500/20"
                onClick={() => {
                  exitDemoEnvironment();
                  setDemoActive(false);
                  toast.info("Modo demonstrativo desativado.");
                }}
              >
                Sair
              </Button>
            </div>
          </div>
        )}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 overflow-y-auto nexa-animate-in">
          {isRouteAllowed ? (
            <Outlet />
          ) : (
            <div className="max-w-lg mx-auto mt-12 rounded-2xl border border-slate-800 bg-[#0d1e3d] p-8 text-center space-y-4">
              <ShieldCheck className="w-12 h-12 text-amber-400 mx-auto" />
              <h2 className="text-xl font-bold text-white">
                Recurso não disponível para seu plano ou cargo
              </h2>
              <p className="text-sm text-slate-400">
                Seu plano atual (
                <span className="uppercase font-semibold text-emerald-400">{planCode}</span>) ou seu
                perfil de acesso não inclui esta tela.
              </p>
              <div className="flex justify-center gap-3 pt-2">
                <Button
                  type="button"
                  onClick={() => navigate({ to: "/pdv" })}
                  className="bg-[#10b981] hover:bg-[#0d9488] text-white"
                >
                  Ir para o PDV
                </Button>
                {canConfigureCompany && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => navigate({ to: "/minha-assinatura" })}
                  >
                    Ver Planos
                  </Button>
                )}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Modal de Configurações da Empresa & PIN */}
      <Dialog
        open={configOpen}
        onOpenChange={(open) => {
          if (!savingConfig) setConfigOpen(open);
        }}
      >
        <DialogContent
          onOpenAutoFocus={(e) => e.preventDefault()}
          className="bg-[#0d1e3d] border-slate-800 text-white max-w-2xl max-h-[90vh] overflow-y-auto"
        >
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold uppercase tracking-wide text-white">
              Configurações do NexaPDV
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label htmlFor="companyName" className="text-slate-300 text-sm">
                Nome do Estabelecimento Comercial
              </Label>
              <Input
                id="companyName"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Ex: Mercado Central, Adega Central..."
                className="bg-[#071329] border-slate-800 text-white placeholder-slate-500 focus:border-[#10b981] h-11"
              />
              <p className="text-[11px] text-slate-400 font-light mt-1">
                Nome exibido na barra lateral e nos comprovantes.
              </p>
            </div>

            {/* Plano / Segmento Contratado (Somente Leitura) */}
            <div className="border-t border-slate-800 pt-4 space-y-1.5">
              <Label className="text-slate-200 text-sm font-semibold">Segmento Contratado</Label>
              <div className="rounded-lg bg-[#071329] border border-slate-800 p-3 text-xs text-slate-300 space-y-2">
                <div className="font-bold text-[#10b981] text-sm">{segmentDef.label}</div>
                <p className="text-slate-400">{segmentDef.description}</p>
                <div className="pt-1 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80">
                  <span className="text-[11px] text-slate-500">
                    Deseja mudar de ramo ou ativar novos módulos?
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 text-xs border-[#10b981]/50 text-[#10b981] hover:bg-[#10b981]/10"
                    onClick={() => {
                      setConfigOpen(false);
                      window.location.href =
                        "/suporte?tab=chamados&categoria=segmento&assunto=Solicita%C3%A7%C3%A3o%20de%20Altera%C3%A7%C3%A3o%20de%20Segmento";
                    }}
                  >
                    Solicitar Alteração de Segmento
                  </Button>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-800 pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <Label
                  htmlFor="managerPin"
                  className="text-slate-200 text-sm font-semibold flex items-center gap-1.5"
                >
                  <ShieldCheck className="h-4 w-4 text-[#10b981]" />
                  PIN do Gerente (Estornos)
                </Label>
                <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                  {company?.manager_pin_set ? "PIN Cadastrado" : "Não definido"}
                </span>
              </div>

              <Input
                id="managerPin"
                name="manager-pin"
                autoComplete="off"
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
                placeholder="Novo PIN (4 a 8 números) — deixe vazio para manter"
                className="bg-[#071329] border-slate-800 text-white placeholder-slate-500 focus:border-[#10b981] h-10"
              />

              {newPin.length > 0 && (
                <div className="space-y-2 rounded-lg bg-[#071329] border border-slate-800 p-3">
                  <p className="text-[11px] text-amber-400 font-medium">
                    Para sua segurança, confirme seu e-mail e senha de login para gravar o novo PIN:
                  </p>
                  <Input
                    type="email"
                    name="confirm-email"
                    autoComplete="username"
                    value={confirmEmail}
                    onChange={(e) => setConfirmEmail(e.target.value)}
                    placeholder="Seu e-mail de login"
                    className="bg-[#0d1e3d] border-slate-700 text-white h-9 text-sm"
                  />
                  <Input
                    type="password"
                    name="confirm-password"
                    autoComplete="current-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Sua senha de acesso ao sistema"
                    className="bg-[#0d1e3d] border-slate-700 text-white h-9 text-sm"
                  />
                </div>
              )}
            </div>

            {/* Estação Desktop Windows: Enterprise em homologação;
                fora do plano/concessão o painel nem aparece. */}
            {featureAccess("nexa_desktop") && (
              <div className="border-t border-slate-800 pt-4 text-slate-100">
                <DesktopStationPanel />
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="secondary"
              disabled={savingConfig}
              onClick={() => setConfigOpen(false)}
              className="bg-slate-800 text-white hover:bg-slate-700 border-0"
            >
              Cancelar
            </Button>
            <Button
              onClick={handleSaveConfig}
              disabled={savingConfig}
              className="bg-[#10b981] hover:bg-[#0d9488] text-white font-bold uppercase"
            >
              {savingConfig ? "Validando..." : "Salvar Alterações"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
