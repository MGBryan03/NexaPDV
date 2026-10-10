import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Beer, ShoppingCart, Wallet, Package, Receipt, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
  component: Layout,
});

const nav = [
  { to: "/pdv", label: "PDV", icon: ShoppingCart },
  { to: "/caixa", label: "Caixa", icon: Wallet },
  { to: "/produtos", label: "Produtos", icon: Package },
  { to: "/vendas", label: "Vendas", icon: Receipt },
] as const;

function Layout() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }
  return (
    <div className="flex min-h-screen">
      <aside className="flex w-20 flex-col items-center gap-2 border-r bg-sidebar py-4 md:w-52 md:items-stretch md:px-3">
        <div className="mb-4 flex items-center gap-2 px-2 text-primary">
          <Beer className="h-7 w-7" />
          <span className="hidden font-display text-2xl font-bold uppercase md:inline">Bar do Naldo</span>
        </div>
        {nav.map((n) => (
          <Link key={n.to} to={n.to}
            className="flex items-center gap-3 rounded-md px-3 py-3 text-sidebar-foreground hover:bg-sidebar-accent"
            activeProps={{ className: "bg-sidebar-primary text-sidebar-primary-foreground hover:bg-sidebar-primary" }}>
            <n.icon className="h-5 w-5" />
            <span className="hidden font-medium md:inline">{n.label}</span>
          </Link>
        ))}
        <button onClick={signOut} className="mt-auto flex items-center gap-3 rounded-md px-3 py-3 text-muted-foreground hover:bg-sidebar-accent">
          <LogOut className="h-5 w-5" /><span className="hidden md:inline">Sair</span>
        </button>
      </aside>
      <main className="flex-1 overflow-auto p-4 md:p-6"><Outlet /></main>
    </div>
  );
}
