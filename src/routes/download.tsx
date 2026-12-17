import { createFileRoute } from "@tanstack/react-router";
import {
  Download,
  Monitor,
  ShieldCheck,
  WifiOff,
  Printer,
  RefreshCw,
  CheckCircle2,
  Cpu,
  HardDrive,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { env } from "@/lib/env";

export const Route = createFileRoute("/download")({
  component: DownloadDesktopPage,
});

const APP_VERSION = env.version;
const INSTALLER_URL = "https://github.com";

const CHANGELOG = [
  {
    version: APP_VERSION,
    date: "Dezembro 2026",
    highlights: [
      "Instalador Windows 10/11 (x64). Atualizações são baixadas em segundo plano e instaladas somente com confirmação do operador, nunca durante uma venda.",
      "Banco local embutido para operação offline no caixa após o provisionamento (sujeito à homologação física do terminal).",
      "Impressão silenciosa em impressoras térmicas 80mm e 58mm — compatibilidade por modelo depende de homologação física; nenhum modelo é anunciado como compatível sem teste.",
      "Inicialização automática opcional junto com o Windows e diagnóstico da estação.",
    ],
  },
];

function DownloadDesktopPage() {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-4xl px-4 py-12 space-y-10">
        {/* Hero */}
        <div className="rounded-3xl border bg-card p-8 md:p-10 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="gap-1.5">
              <Monitor className="h-3.5 w-3.5" />
              Windows 10 / 11 (64-bit)
            </Badge>
            <Badge variant="secondary">Versão {APP_VERSION}</Badge>
            <Badge variant="outline">Modo Offline + Nuvem</Badge>
          </div>

          <div className="space-y-3">
            <h1 className="text-3xl md:text-4xl font-extrabold tracking-tight">
              Baixe o NexaPDV Desktop para Windows
            </h1>
            <p className="text-muted-foreground text-base max-w-2xl">
              Instale o aplicativo oficial no computador do caixa para vender mesmo sem internet,
              imprimir cupons e comandas direto na impressora térmica e receber atualizações
              automáticas.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <a href={INSTALLER_URL} download>
              <Button size="lg" className="gap-2 text-base px-6 h-12 rounded-xl">
                <Download className="h-5 w-5" />
                Baixar Instalador Windows (.exe)
              </Button>
            </a>
            <span className="text-xs text-muted-foreground">
              Arquivo: <code className="font-mono">NexaPDV-Setup-{APP_VERSION}.exe</code> • ~95 MB
            </span>
          </div>
        </div>

        {/* Diferenciais da Versão Desktop */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border bg-card p-5 space-y-2">
            <WifiOff className="h-5 w-5 text-primary" />
            <h2 className="text-sm font-bold">Offline Homologado (Piloto)</h2>
            <p className="text-xs text-muted-foreground">
              Banco local embutido mantém vendas, mesas e estoque funcionando se a internet cair.
            </p>
          </div>
          <div className="rounded-2xl border bg-card p-5 space-y-2">
            <Printer className="h-5 w-5 text-primary" />
            <h2 className="text-sm font-bold">Impressão Silenciosa</h2>
            <p className="text-xs text-muted-foreground">
              Emissão de comprovantes não fiscais em bobinas 58mm, 80mm ou A4 via driver Windows.
            </p>
          </div>
          <div className="rounded-2xl border bg-card p-5 space-y-2">
            <RefreshCw className="h-5 w-5 text-primary" />
            <h2 className="text-sm font-bold">Auto-Update</h2>
            <p className="text-xs text-muted-foreground">
              Novas versões são baixadas automaticamente e aplicadas ao reiniciar o PDV.
            </p>
          </div>
          <div className="rounded-2xl border bg-card p-5 space-y-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            <h2 className="text-sm font-bold">Estação Segura</h2>
            <p className="text-xs text-muted-foreground">
              Inicialização automática com o Windows, logs locais e diagnóstico rápido do terminal.
            </p>
          </div>
        </div>

        {/* Requisitos Mínimos e Recomendados */}
        <div className="grid gap-6 md:grid-cols-2">
          <div className="rounded-2xl border bg-card p-6 space-y-3">
            <div className="flex items-center gap-2 font-bold text-sm">
              <Cpu className="h-4 w-4 text-primary" />
              Requisitos do Sistema
            </div>
            <ul className="space-y-2 text-xs text-muted-foreground">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                <span>
                  <strong>Sistema:</strong> Windows 10 ou Windows 11 (64 bits)
                </span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                <span>
                  <strong>Processador:</strong> Intel Core i3 / AMD Ryzen 3 ou superior
                </span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                <span>
                  <strong>Memória RAM:</strong> Mínimo 4 GB (8 GB recomendado)
                </span>
              </li>
              <li className="flex items-center gap-2">
                <HardDrive className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                <span>
                  <strong>Armazenamento:</strong> 500 MB livres em SSD/HD
                </span>
              </li>
            </ul>
          </div>

          {/* Changelog */}
          <div className="rounded-2xl border bg-card p-6 space-y-3">
            <div className="font-bold text-sm">Notas de Versão (Changelog)</div>
            {CHANGELOG.map((rel) => (
              <div key={rel.version} className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-primary">Versão {rel.version}</span>
                  <span className="text-muted-foreground">{rel.date}</span>
                </div>
                <ul className="space-y-1.5 text-xs text-muted-foreground list-disc pl-4">
                  {rel.highlights.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
