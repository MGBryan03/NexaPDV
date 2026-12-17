import { createFileRoute, Link } from "@tanstack/react-router";
import { Monitor, ShieldCheck, WifiOff, Printer, RefreshCw, Clock, Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { env } from "@/lib/env";

export const Route = createFileRoute("/download")({
  head: () => ({ meta: [{ title: "Aplicativo Desktop — NexaPDV" }] }),
  component: DownloadDesktopPage,
});

const APP_VERSION = env.version;

/**
 * Página honesta do desktop: ainda NÃO há instalador público
 * homologado (assinatura, feed de atualização e checklist físico
 * Windows/periféricos pendentes). Nada aqui promete download .exe,
 * atualização automática ou offline homologado; o acesso atual é a
 * versão web, e o desktop entra em piloto acompanhado.
 */
function DownloadDesktopPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-4xl px-4 py-12 space-y-10">
        <div className="rounded-3xl border bg-card p-8 md:p-10 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="gap-1.5">
              <Monitor className="h-3.5 w-3.5" />
              Windows 10 / 11 (64-bit)
            </Badge>
            <Badge variant="secondary">Versão web {APP_VERSION}</Badge>
            <Badge variant="outline" className="gap-1.5">
              <Clock className="h-3.5 w-3.5" />
              Desktop em breve — piloto acompanhado
            </Badge>
          </div>

          <div className="space-y-3">
            <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight">
              NexaPDV Desktop: em homologação
            </h1>
            <p className="text-muted-foreground text-base max-w-2xl">
              O aplicativo instalável para Windows ainda não está disponível para download: ele está
              em homologação física (impressoras, gaveta e operação offline no terminal) e será
              liberado primeiro para clientes em piloto acompanhado, com instalação assistida pela
              equipe Nexa. Enquanto isso, o sistema funciona normalmente pelo navegador, sem
              instalar nada.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <Link to="/auth">
              <Button size="lg" className="gap-2 text-base px-6 h-12 rounded-xl">
                <Globe className="h-5 w-5" />
                Acessar a versão web
              </Button>
            </Link>
            <span className="text-xs text-muted-foreground">
              Sem instalador público no momento — desconfie de qualquer arquivo oferecido em nosso
              nome fora dos canais oficiais.
            </span>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border bg-card p-5 space-y-2">
            <WifiOff className="h-5 w-5 text-primary" />
            <h2 className="text-sm font-bold">Offline: somente em piloto</h2>
            <p className="text-xs text-muted-foreground">
              A operação offline no caixa depende de provisionamento e homologação física do
              terminal. Não é um recurso liberado para qualquer instalação hoje.
            </p>
          </div>
          <div className="rounded-2xl border bg-card p-5 space-y-2">
            <Printer className="h-5 w-5 text-primary" />
            <h2 className="text-sm font-bold">Impressão de comprovantes</h2>
            <p className="text-xs text-muted-foreground">
              Comprovantes não fiscais em bobinas 58mm, 80mm ou A4 pelo navegador.{" "}
              {"A compatibilidade por modelo depende de homologação física"}; nenhum modelo é
              anunciado como compatível sem teste.
            </p>
          </div>
          <div className="rounded-2xl border bg-card p-5 space-y-2">
            <RefreshCw className="h-5 w-5 text-primary" />
            <h2 className="text-sm font-bold">Atualizações</h2>
            <p className="text-xs text-muted-foreground">
              Na versão web, as atualizações chegam automaticamente ao recarregar a página. O
              desktop, quando liberado, terá atualização assistida — nada é instalado durante uma
              venda.
            </p>
          </div>
          <div className="rounded-2xl border bg-card p-5 space-y-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <h2 className="text-sm font-bold">Piloto acompanhado</h2>
            <p className="text-xs text-muted-foreground">
              Clientes do piloto recebem instalação e acompanhamento da equipe Nexa. Se você já é
              cliente e quer participar, fale com o suporte dentro do sistema.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
