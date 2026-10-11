import { createFileRoute, Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { LogOut, LayoutDashboard, ShoppingCart, Package, Receipt, Store } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { checkUserStatus } from "@/lib/data";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "@/components/ui/sidebar";

export const Route = createFileRoute("/_authenticated")({
  component: AuthenticatedLayout,
});

function AuthenticatedLayout() {
  const navigate = useNavigate();

  // 1. Validação contínua da trava de segurança anti-pirataria
  useEffect(() => {
    async function checkAuth() {
      const status = await checkUserStatus();
      if (status !== "ativo") {
        await supabase.auth.signOut();
        window.location.href = "/auth";
      }
    }
    checkAuth();
  }, []);

  // 2. BUSCA EM TEMPO REAL: Puxa o nome do estabelecimento logado direto do banco de dados
  const { data: company } = useQuery({
    queryKey: ["current-company"],
    queryFn: async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.user) return null;
      
      const { data: profile } = await supabase
        .from("user_profiles")
        .select("company_id")
        .eq("id", session.user.id)
        .maybeSingle();
        
      if (!profile?.company_id) return null;
      
      const { data: comp } = await supabase
        .from("companies")
        .select("name")
        .eq("id", profile.company_id)
        .maybeSingle();
        
      return comp;
    }
  });

  async function handleLogout() {
    await supabase.auth.signOut();
    window.location.href = "/auth";
  }

  const menuItems = [
    { title: "Ponto de Venda", url: "/pdv", icon: ShoppingCart },
    { title: "Produtos & Estoque", url: "/produtos", icon: Package },
    { title: "Histórico de Vendas", url: "/vendas", icon: Receipt },
    { title: "Controle de Caixa", url: "/caixa", icon: LayoutDashboard },
  ];

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-[#0a192f]">
        <Sidebar className="border-r border-slate-800 bg-[#0d1e3d] text-white">
          {/* CABEÇALHO DO SAAS INTEGRADO E TOTALMENTE DINÂMICO */}
          <div className="p-4 border-b border-slate-800 bg-[#0b1a36] flex items-center gap-3">
            <Store className="h-6 w-6 text-[#10b981] shrink-0" />
            <div className="flex flex-col min-w-0 flex-1">
              {/* Removemos o 'truncate' e adicionamos quebra por palavras para ajustar qualquer tamanho de nome */}
              <span className="font-bold text-sm text-white uppercase tracking-wider break-words whitespace-normal block leading-tight">
                {company?.name || "NexaPDV"}
              </span>
              <span className="text-[10px] text-slate-400 font-light tracking-wide mt-0.5">Licença Ativa</span>
            </div>
          </div>

          <SidebarContent className="p-2">
            <SidebarGroup>
              <SidebarGroupLabel className="text-slate-400 text-xs px-2 mb-2 uppercase tracking-widest font-semibold">Navegação</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu className="space-y-1">
                  {menuItems.map((item) => (
                    <SidebarMenuItem key={item.title}>
                      <SidebarMenuButton asChild className="text-slate-300 hover:bg-[#112240] hover:text-white transition-colors py-5 rounded-lg">
                        <Link to={item.url} activeProps={{ className: "bg-[#10b981] text-white font-semibold hover:bg-[#10b981]" }}>
                          <item.icon className="h-5 w-5 mr-2" />
                          <span>{item.title}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          
          <div className="p-4 border-t border-slate-800 bg-[#0b1a36]">
            <Button variant="ghost" className="w-full justify-start text-slate-400 hover:text-destructive hover:bg-destructive/10 transition-colors font-medium text-sm" onClick={handleLogout}>
              <LogOut className="mr-2 h-4 w-4" />
              Sair do Sistema
            </Button>
          </div>
        </Sidebar>

        {/* CORREÇÃO: Alterado de outlet() para <Outlet /> para renderizar as telas sem travar o TanStack Router */}
        <main className="flex-1 p-8 overflow-y-auto text-slate-100">
          <Outlet />
        </main>
      </div>
    </SidebarProvider>
  );
}