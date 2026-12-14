import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Store } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errMsg } from "@/lib/format";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — NexaPDV" },
      { name: "description", content: "Acesso ao sistema de caixa comercial NexaPDV." },
      { property: "og:title", content: "Entrar — NexaPDV" },
      { property: "og:description", content: "Acesso ao sistema de caixa comercial NexaPDV." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const nav = useNavigate();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  // Mantém a exata função que consulta se você ativou o cliente no Supabase
  async function verifyAccountStatus(userId: string) {
    const { data: profile } = await supabase
      .from("user_profiles")
      .select("status")
      .eq("id", userId)
      .maybeSingle();

    return profile?.status || "pendente";
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "in") {
        const { data: loginData, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;

        if (loginData.user) {
          const status = await verifyAccountStatus(loginData.user.id);
          if (status !== "ativo") {
            await supabase.auth.signOut();
            toast.error("Sua conta está aguardando ativação pelo administrador.");
            setBusy(false);
            return;
          }
          window.location.href = "/pdv";
        }
      } else {
        const { data: signUpData, error } = await supabase.auth.signUp({
          email, password, options: { emailRedirectTo: `${window.location.origin}/pdv` },
        });
        if (error) throw error;

        if (signUpData.user) {
          await new Promise((resolve) => setTimeout(resolve, 400));
          
          const status = await verifyAccountStatus(signUpData.user.id);
          if (status !== "ativo") {
            await supabase.auth.signOut();
            toast.warning("Conta criada com sucesso! Aguarde a liberação do administrador NexaPDV.");
            setMode("in");
            setEmail("");
            setPassword("");
            setBusy(false);
            
            setTimeout(() => { window.location.href = "/auth"; }, 500);
            return;
          }
          window.location.href = "/pdv";
        } else {
          toast.success("Conta criada! Aguarde a liberação do administrador NexaPDV para acessar.");
          setMode("in");
          window.location.href = "/auth";
        }
      }
    } catch (err) {
      toast.error(errMsg(err));
    } finally { // <-- Corrigido o erro de escrita para "finally" com dois LL
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4 bg-[#0a192f]">
      <form onSubmit={submit} className="w-full max-w-sm space-y-5 rounded-xl border border-slate-800 bg-[#0d1e3d] p-8 text-white shadow-2xl">
        <div className="text-center">
          <Store className="mx-auto h-12 w-12 text-[#10b981]" />
          <h1 className="mt-2 text-4xl font-black uppercase tracking-wider text-white">Nexa<span className="text-[#10b981]">PDV</span></h1>
          <p className="text-xs font-light text-slate-400 mt-1">{mode === "in" ? "Entre para abrir o ponto de venda" : "Cadastrar novo estabelecimento"}</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="email" className="text-slate-300">E-mail Comercial</Label>
          <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="bg-[#071329] border-slate-800 text-white placeholder-slate-500 focus:border-[#10b981]" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="pw" className="text-slate-300">Senha de Acesso</Label>
          <Input id="pw" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} className="bg-[#071329] border-slate-800 text-white placeholder-slate-500 focus:border-[#10b981]" />
        </div>
        <Button type="submit" className="w-full bg-[#10b981] hover:bg-[#0d9488] text-white font-bold uppercase transition-colors" disabled={busy}>
          {mode === "in" ? "Acessar Sistema" : "Registrar Empresa"}
        </Button>
        <button type="button" className="w-full text-xs text-slate-400 hover:text-white transition-colors" onClick={() => setMode(mode === "in" ? "up" : "in")}>
          {mode === "in" ? "Primeiro acesso? Cadastre seu comércio" : "Já possuo uma licença ativa"}
        </button>
      </form>
    </div>
  );
}