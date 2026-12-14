import { createFileRoute, Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { LogOut, LayoutDashboard, ShoppingCart, Package, Receipt, Store, Settings } from "lucide-react";
import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { checkUserStatus } from "@/lib/data";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { errMsg } from "@/lib/format";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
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
  const qc = useQueryClient();
  const [configOpen, setConfigOpen] = useState(false);
  const [newName, setNewName] = useState("");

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
        .select("id, name")
        .eq("id", profile.company_id)
        .maybeSingle();
        
      if (comp && !newName) {
        setNewName(comp.name); // Preenche o campo de texto com o nome atual do bar
      }
      return comp;
    }
  });

  // 3. ATUALIZAÇÃO DO NOME: Altera o nome do comércio no Supabase
  async function handleSaveConfig() {
    if (!newName.trim()) return void toast.error("O nome não pode ficar vazio");
    try {
      const companyId = await getCurrentCompanyId();
      if (!companyId) throw new Error("Empresa não identificada.");

      const { error } = await supabase
        .from("companies")
        .update({ name: newName.trim() })
        .eq("id", companyId);

      if (error) throw error;

      toast.success("Configurações atualizadas com sucesso!");
      setConfigOpen(false);
      qc.invalidateQueries({ queryKey: ["current-company"] }); // Atualiza o cabeçalho na hora!
    } catch (e) {
      toast.error(errMsg(e));
    }
  }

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
          {/* CABEÇALHO DO SAAS INTEGRADO E TOTALMENTE DINÂMICO (COM AJUSTE DE TAMANHO) */}
          <div className="p-4 border-b border-slate-800 bg-[#0b1a36] flex items-center gap-3">
            <Store className="h-6 w-6 text-[#10b981] shrink-0" />
            <div className="flex flex-col min-w-0 flex-1">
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
          
          {/* RODAPÉ DA SIDEBAR: Botões de Sair e Configurar Licença */}
          <div className="p-4 border-t border-slate-800 bg-[#0b1a36] space-y-2">
            <Button 
              variant="ghost" 
              className="w-full justify-start text-slate-400 hover:text-white hover:bg-[#112240] transition-colors font-medium text-sm" 
              onClick={() => setConfigOpen(true)}
            >
              <Settings className="mr-2 h-4 w-4 text-[#10b981]" />
              Configurar Empresa
            </Button>
            
            <Button variant="ghost" className="w-full justify-start text-slate-400 hover:text-destructive hover:bg-destructive/10 transition-colors font-medium text-sm" onClick={handleLogout}>
              <LogOut className="mr-2 h-4 w-4" />
              Sair do Sistema
            </Button>
          </div>
        </Sidebar>

        <main className="flex-1 p-8 overflow-y-auto text-slate-100">
          <Outlet />
        </main>
      </div>

      {/* JANELA FLUTUANTE (DIALOG) DE CONFIGURAÇÕES DE NOME DO ESTABELECIMENTO */}
      <Dialog open={configOpen} onOpenChange={setConfigOpen}>
        <DialogContent className="bg-[#0d1e3d] border-slate-800 text-white">
          <DialogHeader>
            <DialogTitle className="text-2xl font-bold uppercase tracking-wide text-white">Configurações do NexaPDV</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-4">
            <div className="space-y-1">
              <Label htmlFor="companyName" className="text-slate-300 text-sm">Nome do Estabelecimento Comercial</Label>
              <Input 
                id="companyName" 
                value={newName} 
                onChange={(e) => setNewName(e.target.value)} 
                placeholder="Ex: Bar do Naldo, Adega Central..." 
                className="bg-[#071329] border-slate-800 text-white placeholder-slate-500 focus:border-[#10b981] h-11"
              />
              <p className="text-[11px] text-slate-400 font-light mt-1">Este é o nome fantasia que aparecerá no topo da barra lateral e nos relatórios de caixa.</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setConfigOpen(false)} className="bg-slate-800 text-white hover:bg-slate-700 border-0">Cancelar</Button>
            <Button onClick={handleSaveConfig} className="bg-[#10b981] hover:bg-[#0d9488] text-white font-bold uppercase">Salvar Alterações</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SidebarProvider>
  );
}