import { r as __toESM } from "../_runtime.mjs";
import { r as supabase, t as appEnv } from "./client-DFD_BGiH.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { K as redirect, S as useRouter, _ as lazyRouteComponent, b as Link, d as Scripts, f as HeadContent, g as Outlet, h as createRouter, p as useRouterState, v as createFileRoute, y as createRootRouteWithContext } from "../_libs/@tanstack/react-router+[...].mjs";
import { t as Toaster } from "../_libs/sonner.mjs";
import { r as QueryClientProvider } from "../_libs/tanstack__react-query.mjs";
import { t as QueryClient } from "../_libs/tanstack__query-core.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/router-CTjYoakQ.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
var Toaster$1 = ({ ...props }) => {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Toaster, {
		className: "toaster group",
		toastOptions: { classNames: {
			toast: "group toast group-[.toaster]:bg-background group-[.toaster]:text-foreground group-[.toaster]:border-border group-[.toaster]:shadow-lg",
			description: "group-[.toast]:text-muted-foreground",
			actionButton: "group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
			cancelButton: "group-[.toast]:bg-muted group-[.toast]:text-muted-foreground"
		} },
		...props
	});
};
var styles_default = "/assets/styles-BCquKXbH.css";
function NotFoundComponent() {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "flex min-h-screen items-center justify-center bg-background px-4",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "max-w-md text-center",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "text-7xl font-bold text-foreground",
					children: "404"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
					className: "mt-4 text-xl font-semibold text-foreground",
					children: "Página não encontrada"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "mt-6",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Link, {
						to: "/",
						className: "inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground",
						children: "Voltar ao início"
					})
				})
			]
		})
	});
}
function ErrorComponent({ error, reset }) {
	console.error(error);
	const router = useRouter();
	(0, import_react.useEffect)(() => {}, [error]);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "flex min-h-screen items-center justify-center bg-background px-4",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "max-w-md text-center",
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h1", {
					className: "text-xl font-semibold text-foreground",
					children: "Esta página não carregou"
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
					className: "mt-2 text-sm text-muted-foreground",
					children: "Algo deu errado. Tente novamente."
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					onClick: () => {
						router.invalidate();
						reset();
					},
					className: "mt-6 inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground",
					children: "Tentar de novo"
				})
			]
		})
	});
}
var Route$22 = createRootRouteWithContext()({
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{
				name: "viewport",
				content: "width=device-width, initial-scale=1"
			},
			{ title: "NexaPDV — Sistema de Caixa e Gestão" },
			{
				name: "description",
				content: "Sistema completo de PDV, estoque e gestão comercial."
			},
			{
				property: "og:type",
				content: "website"
			},
			{
				name: "twitter:card",
				content: "summary"
			}
		],
		links: [
			{
				rel: "stylesheet",
				href: styles_default
			},
			{
				rel: "icon",
				href: "/favicon.ico",
				type: "image/x-icon"
			},
			{
				rel: "preconnect",
				href: "https://googleapis.com"
			},
			{
				rel: "preconnect",
				href: "https://gstatic.com",
				crossOrigin: "anonymous"
			},
			{
				rel: "stylesheet",
				href: "https://googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Barlow+Condensed:wght@600;700&family=JetBrains+Mono:wght@500;700&display=swap"
			}
		]
	}),
	shellComponent: RootShell,
	component: RootComponent,
	notFoundComponent: NotFoundComponent,
	errorComponent: ErrorComponent
});
function RootShell({ children }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("html", {
		lang: "pt-BR",
		children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("head", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(HeadContent, {}) }), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("body", { children: [children, /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Scripts, {})] })]
	});
}
function RootComponent() {
	const { queryClient } = Route$22.useRouteContext();
	const [, setUser] = (0, import_react.useState)(null);
	const [authReady, setAuthReady] = (0, import_react.useState)(false);
	const pathname = useRouterState({ select: (s) => s.location.pathname });
	const isPublicRoute = pathname === "/" || pathname.startsWith("/site") || pathname.startsWith("/auth") || pathname.startsWith("/download");
	(0, import_react.useEffect)(() => {
		let cancelled = false;
		const initAuth = async () => {
			try {
				const { data: { session } } = await supabase.auth.getSession();
				if (!cancelled) setUser(session?.user ?? null);
			} catch (err) {
				console.warn("[NexaPDV] Erro ao verificar sessão:", err);
			} finally {
				if (!cancelled) setAuthReady(true);
			}
		};
		initAuth();
		const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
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
	if (!authReady && !isPublicRoute) return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "min-h-screen flex items-center justify-center bg-background text-foreground",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "flex flex-col items-center gap-3",
			children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "text-sm text-muted-foreground",
				children: "Carregando NexaPDV..."
			})]
		})
	});
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(QueryClientProvider, {
		client: queryClient,
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
			className: "min-h-screen bg-background text-foreground",
			children: [
				!appEnv.isProduction && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "bg-amber-500/95 text-slate-950 text-xs font-semibold text-center py-1 px-3",
					children: [
						"AMBIENTE DE ",
						appEnv.label.toUpperCase(),
						" — Dados isolados de produção (v",
						appEnv.version,
						")"
					]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Outlet, {}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Toaster$1, {
					position: "top-right",
					richColors: true,
					closeButton: true
				})
			]
		})
	});
}
var Route$21 = createFileRoute("/")({ beforeLoad: () => {
	throw redirect({ to: "/site" });
} });
var $$splitComponentImporter$20 = () => import("./route-C6s-V23X.mjs");
var Route$20 = createFileRoute("/_authenticated")({ component: lazyRouteComponent($$splitComponentImporter$20, "component") });
var $$splitComponentImporter$19 = () => import("./auth-Bt_ysoKG.mjs");
var Route$19 = createFileRoute("/auth")({
	head: () => ({ meta: [
		{ title: "Entrar — NexaPDV" },
		{
			name: "description",
			content: "Acesso ao sistema de caixa comercial NexaPDV."
		},
		{
			property: "og:title",
			content: "Entrar — NexaPDV"
		},
		{
			property: "og:description",
			content: "Acesso ao sistema de caixa comercial NexaPDV."
		}
	] }),
	component: lazyRouteComponent($$splitComponentImporter$19, "component")
});
var $$splitComponentImporter$18 = () => import("./download-DlkUVC4B.mjs");
var Route$18 = createFileRoute("/download")({ component: lazyRouteComponent($$splitComponentImporter$18, "component") });
var $$splitComponentImporter$17 = () => import("./site-B0TBCJiE.mjs");
var Route$17 = createFileRoute("/site")({ component: lazyRouteComponent($$splitComponentImporter$17, "component") });
var $$splitComponentImporter$16 = () => import("./caixa-BCmKGWYE.mjs");
var Route$16 = createFileRoute("/_authenticated/caixa")({
	head: () => ({ meta: [{ title: "Controle de Caixa Profissional — NexaPDV" }] }),
	component: lazyRouteComponent($$splitComponentImporter$16, "component")
});
var $$splitComponentImporter$15 = () => import("./clientes-DvisbhAE.mjs");
var Route$15 = createFileRoute("/_authenticated/clientes")({
	head: () => ({ meta: [{ title: "Clientes & Fidelização — NexaPDV" }] }),
	component: lazyRouteComponent($$splitComponentImporter$15, "component")
});
var $$splitComponentImporter$14 = () => import("./compras-CI4uAB8M.mjs");
var Route$14 = createFileRoute("/_authenticated/compras")({
	head: () => ({ meta: [{ title: "Compras & Fornecedores — NexaPDV" }] }),
	component: lazyRouteComponent($$splitComponentImporter$14, "component")
});
var $$splitComponentImporter$13 = () => import("./dashboard-DZq4G2gO.mjs");
var Route$13 = createFileRoute("/_authenticated/dashboard")({
	head: () => ({ meta: [{ title: "Dashboard Administrativo — NexaPDV" }] }),
	component: lazyRouteComponent($$splitComponentImporter$13, "component")
});
var $$splitComponentImporter$12 = () => import("./financeiro-DfYsWzNo.mjs");
var Route$12 = createFileRoute("/_authenticated/financeiro")({
	head: () => ({ meta: [{ title: "Financeiro & Conciliação — NexaPDV" }] }),
	component: lazyRouteComponent($$splitComponentImporter$12, "component")
});
var $$splitComponentImporter$11 = () => import("./fiscal-BQX9_iPo.mjs");
var Route$11 = createFileRoute("/_authenticated/fiscal")({ component: lazyRouteComponent($$splitComponentImporter$11, "component") });
var $$splitComponentImporter$10 = () => import("./integracoes-BBN_44Pl.mjs");
var Route$10 = createFileRoute("/_authenticated/integracoes")({ component: lazyRouteComponent($$splitComponentImporter$10, "component") });
var $$splitComponentImporter$9 = () => import("./minha-assinatura-tYQUQwQG.mjs");
var Route$9 = createFileRoute("/_authenticated/minha-assinatura")({ component: lazyRouteComponent($$splitComponentImporter$9, "component") });
var $$splitComponentImporter$8 = () => import("./onboarding-DmvUvmBl.mjs");
var Route$8 = createFileRoute("/_authenticated/onboarding")({ component: lazyRouteComponent($$splitComponentImporter$8, "component") });
var $$splitComponentImporter$7 = () => import("./operacao-q23yT6Ty.mjs");
var Route$7 = createFileRoute("/_authenticated/operacao")({
	head: () => ({ meta: [{ title: "Operação do Segmento — NexaPDV" }] }),
	component: lazyRouteComponent($$splitComponentImporter$7, "component")
});
var $$splitComponentImporter$6 = () => import("./pdv-DcCLm__s.mjs");
var Route$6 = createFileRoute("/_authenticated/pdv")({
	head: () => ({ meta: [{ title: "PDV 2.0 — NexaPDV" }, {
		name: "description",
		content: "Frente de caixa."
	}] }),
	component: lazyRouteComponent($$splitComponentImporter$6, "component")
});
var $$splitComponentImporter$5 = () => import("./produtos-CpP2VHFr.mjs");
var Route$5 = createFileRoute("/_authenticated/produtos")({
	head: () => ({ meta: [{ title: "Produtos & Estoque 2.0 — NexaPDV" }] }),
	component: lazyRouteComponent($$splitComponentImporter$5, "component")
});
var $$splitComponentImporter$4 = () => import("./relatorios-XsM1e3_d.mjs");
var Route$4 = createFileRoute("/_authenticated/relatorios")({
	head: () => ({ meta: [{ title: "Relatórios Inteligentes — NexaPDV" }] }),
	component: lazyRouteComponent($$splitComponentImporter$4, "component")
});
var $$splitComponentImporter$3 = () => import("./superadmin-DAKeaDFf.mjs");
var Route$3 = createFileRoute("/_authenticated/superadmin")({ component: lazyRouteComponent($$splitComponentImporter$3, "component") });
var $$splitComponentImporter$2 = () => import("./suporte-I6Hsm-s4.mjs");
var Route$2 = createFileRoute("/_authenticated/suporte")({ component: lazyRouteComponent($$splitComponentImporter$2, "component") });
var $$splitComponentImporter$1 = () => import("./usuarios-C0zYnEsW.mjs");
var Route$1 = createFileRoute("/_authenticated/usuarios")({
	head: () => ({ meta: [{ title: "Equipe e Permissões — NexaPDV" }] }),
	component: lazyRouteComponent($$splitComponentImporter$1, "component")
});
var $$splitComponentImporter = () => import("./vendas-_OoDTkyZ.mjs");
var Route = createFileRoute("/_authenticated/vendas")({
	head: () => ({ meta: [{ title: "Histórico de Vendas — NexaPDV" }, {
		name: "description",
		content: "Histórico de vendas."
	}] }),
	component: lazyRouteComponent($$splitComponentImporter, "component")
});
var IndexRoute = Route$21.update({
	id: "/",
	path: "/",
	getParentRoute: () => Route$22
});
var AuthenticatedRouteRoute = Route$20.update({
	id: "/_authenticated",
	getParentRoute: () => Route$22
});
var AuthRoute = Route$19.update({
	id: "/auth",
	path: "/auth",
	getParentRoute: () => Route$22
});
var DownloadRoute = Route$18.update({
	id: "/download",
	path: "/download",
	getParentRoute: () => Route$22
});
var SiteRoute = Route$17.update({
	id: "/site",
	path: "/site",
	getParentRoute: () => Route$22
});
var AuthenticatedRouteRouteChildren = {
	AuthenticatedCaixaRoute: Route$16.update({
		id: "/caixa",
		path: "/caixa",
		getParentRoute: () => AuthenticatedRouteRoute
	}),
	AuthenticatedClientesRoute: Route$15.update({
		id: "/clientes",
		path: "/clientes",
		getParentRoute: () => AuthenticatedRouteRoute
	}),
	AuthenticatedComprasRoute: Route$14.update({
		id: "/compras",
		path: "/compras",
		getParentRoute: () => AuthenticatedRouteRoute
	}),
	AuthenticatedDashboardRoute: Route$13.update({
		id: "/dashboard",
		path: "/dashboard",
		getParentRoute: () => AuthenticatedRouteRoute
	}),
	AuthenticatedFinanceiroRoute: Route$12.update({
		id: "/financeiro",
		path: "/financeiro",
		getParentRoute: () => AuthenticatedRouteRoute
	}),
	AuthenticatedFiscalRoute: Route$11.update({
		id: "/fiscal",
		path: "/fiscal",
		getParentRoute: () => AuthenticatedRouteRoute
	}),
	AuthenticatedIntegracoesRoute: Route$10.update({
		id: "/integracoes",
		path: "/integracoes",
		getParentRoute: () => AuthenticatedRouteRoute
	}),
	AuthenticatedMinhaAssinaturaRoute: Route$9.update({
		id: "/minha-assinatura",
		path: "/minha-assinatura",
		getParentRoute: () => AuthenticatedRouteRoute
	}),
	AuthenticatedOnboardingRoute: Route$8.update({
		id: "/onboarding",
		path: "/onboarding",
		getParentRoute: () => AuthenticatedRouteRoute
	}),
	AuthenticatedOperacaoRoute: Route$7.update({
		id: "/operacao",
		path: "/operacao",
		getParentRoute: () => AuthenticatedRouteRoute
	}),
	AuthenticatedPdvRoute: Route$6.update({
		id: "/pdv",
		path: "/pdv",
		getParentRoute: () => AuthenticatedRouteRoute
	}),
	AuthenticatedProdutosRoute: Route$5.update({
		id: "/produtos",
		path: "/produtos",
		getParentRoute: () => AuthenticatedRouteRoute
	}),
	AuthenticatedRelatoriosRoute: Route$4.update({
		id: "/relatorios",
		path: "/relatorios",
		getParentRoute: () => AuthenticatedRouteRoute
	}),
	AuthenticatedSuperadminRoute: Route$3.update({
		id: "/superadmin",
		path: "/superadmin",
		getParentRoute: () => AuthenticatedRouteRoute
	}),
	AuthenticatedSuporteRoute: Route$2.update({
		id: "/suporte",
		path: "/suporte",
		getParentRoute: () => AuthenticatedRouteRoute
	}),
	AuthenticatedUsuariosRoute: Route$1.update({
		id: "/usuarios",
		path: "/usuarios",
		getParentRoute: () => AuthenticatedRouteRoute
	}),
	AuthenticatedVendasRoute: Route.update({
		id: "/vendas",
		path: "/vendas",
		getParentRoute: () => AuthenticatedRouteRoute
	})
};
var rootRouteChildren = {
	IndexRoute,
	AuthenticatedRouteRoute: AuthenticatedRouteRoute._addFileChildren(AuthenticatedRouteRouteChildren),
	AuthRoute,
	DownloadRoute,
	SiteRoute
};
var routeTree = Route$22._addFileChildren(rootRouteChildren)._addFileTypes();
var getRouter = () => {
	const queryClient = new QueryClient();
	return createRouter({
		routeTree,
		context: { queryClient },
		scrollRestoration: true,
		defaultPreloadStaleTime: 0
	});
};
//#endregion
export { getRouter };
