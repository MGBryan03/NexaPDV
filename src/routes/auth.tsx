import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Beer } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errMsg } from "@/lib/format";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — Bar do Naldo" },
      { name: "description", content: "Acesso ao sistema de caixa do Bar do Naldo." },
      { property: "og:title", content: "Entrar — Bar do Naldo" },
      { property: "og:description", content: "Acesso ao sistema de caixa do Bar do Naldo." },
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

  // Função interna para checar se a conta criada ou logada está liberada por você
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
        // 1. Tenta efetuar o login tradicional
        const { data: loginData, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;

        if (loginData.user) {
          const status = await verifyAccountStatus(loginData.user.id);
          if (status !== "ativo") {
            await supabase.auth.signOut(); // Desloga imediatamente
            toast.error("Sua conta está aguardando ativação pelo administrador.");
            setBusy(false);
            return;
          }
          window.location.href = "/pdv";
        }
      } else {
        // 2. Tenta efetuar a criação de uma nova conta
        const { data: signUpData, error } = await supabase.auth.signUp({
          email, password, options: { emailRedirectTo: `${window.location.origin}/pdv` },
        });
        if (error) throw error;

        if (signUpData.user) {
          // Força uma pequena espera de 400ms para dar tempo do gatilho do banco criar o perfil como pendente
          await new Promise((resolve) => setTimeout(resolve, 400));
          
          const status = await verifyAccountStatus(signUpData.user.id);
          if (status !== "ativo") {
            await supabase.auth.signOut(); // Destrói o login automático
            toast.warning("Conta criada com sucesso! Aguarde a liberação do administrador.");
            setMode("in");
            setEmail("");
            setPassword("");
            setBusy(false);
            
            // Força a página a recarregar limpando qualquer cache de rota preso
            setTimeout(() => { window.location.href = "/auth"; }, 500);
            return;
          }
          window.location.href = "/pdv";
        } else {
          toast.success("Conta criada! Aguarde a liberação do administrador para acessar.");
          setMode("in");
          window.location.href = "/auth";
        }
      }
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-5 rounded-xl border bg-card p-8">
        <div className="text-center">
          <Beer className="mx-auto h-10 w-10 text-primary" />
          <h1 className="mt-2 text-4xl font-bold uppercase text-primary">Bar do Naldo</h1>
          <p className="text-sm text-muted-foreground">{mode === "in" ? "Entre para abrir o caixa" : "Criar conta do proprietário"}</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">E-mail</Label>
          <Input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="pw">Senha</Label>
          <Input id="pw" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <Button type="submit" className="w-full" disabled={busy}>{mode === "in" ? "Entrar" : "Criar conta"}</Button>
        <button type="button" className="w-full text-sm text-muted-foreground hover:text-foreground" onClick={() => setMode(mode === "in" ? "up" : "in")}>
          {mode === "in" ? "Primeiro acesso? Criar conta" : "Já tenho conta"}
        </button>
      </form>
    </div>
  );
}