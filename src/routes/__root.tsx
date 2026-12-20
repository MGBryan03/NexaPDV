import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useEffect, type ReactNode, useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import { supabase } from "@/integrations/supabase/client";
import { appEnv } from "@/lib/env";
import { isChunkLoadError, reloadOnceForChunkError } from "@/lib/chunk-reload";

import type { User } from "@supabase/supabase-js";

import appCss from "../styles.css?url";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Página não encontrada</h2>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
          >
            Voltar ao início
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: ErrorComponentProps) {
  console.error(error);
  const router = useRouter();
  // Janela aberta antes de um deploy tenta baixar chunk da release antiga
  // (404). Recarregar o documento uma vez busca a release atual sozinho.
  useEffect(() => {
    reloadOnceForChunkError(error, {
      storage: window.sessionStorage,
      reload: () => window.location.reload(),
    });
  }, [error]);
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold text-foreground">Esta página não carregou</h1>
        <p className="mt-2 text-sm text-muted-foreground">Algo deu errado. Tente novamente.</p>
        <button
          onClick={() => {
            if (isChunkLoadError(error)) {
              window.location.reload();
              return;
            }
            router.invalidate();
            reset();
          }}
          className="mt-6 inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          Tentar de novo
        </button>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "NexaPDV — Sistema de Caixa e Gestão" },
      { name: "description", content: "Sistema completo de PDV, estoque e gestão comercial." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Barlow+Condensed:wght@600;700&family=JetBrains+Mono:wght@500;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const [, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isPublicRoute =
    pathname === "/" ||
    pathname.startsWith("/site") ||
    pathname.startsWith("/auth") ||
    pathname.startsWith("/download");

  useEffect(() => {
    let cancelled = false;
    const initAuth = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!cancelled) {
          setUser(session?.user ?? null);
        }
      } catch (err) {
        console.warn("[NexaPDV] Erro ao verificar sessão:", err);
      } finally {
        if (!cancelled) {
          setAuthReady(true);
        }
      }
    };
    initAuth();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!cancelled) {
        setUser(session?.user ?? null);
        setAuthReady(true);
      }
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  if (!authReady && !isPublicRoute) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
          <p className="text-sm text-muted-foreground">Carregando NexaPDV...</p>
        </div>
      </div>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <div className="min-h-screen bg-background text-foreground">
        {/* Fail-safe: faixa só com sinal positivo de dev/homologação
            (shouldShowEnvironmentBanner); produção ou variável
            ausente/desconhecida nunca exibem a faixa. */}
        {appEnv.showEnvironmentBanner && (
          <div className="sticky top-0 z-[60] bg-amber-500/95 text-slate-950 text-xs font-semibold text-center py-1.5 px-3 leading-snug">
            {`AMBIENTE DE ${appEnv.label.toUpperCase()} — Dados isolados de produção (v${appEnv.version})`}
          </div>
        )}
        <Outlet />
        <Toaster position="top-right" richColors closeButton />
      </div>
    </QueryClientProvider>
  );
}
