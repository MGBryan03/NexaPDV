import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { m as TriangleAlert, z as RefreshCw } from "../_libs/lucide-react.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/PageFeedback-CnFJH5BT.mjs
var import_jsx_runtime = require_jsx_runtime();
function NexaSkeleton({ className = "" }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		"aria-hidden": "true",
		className: `animate-pulse rounded-lg bg-muted/70 ${className}`
	});
}
function PageLoadingSkeleton({ rows = 5, cards = 4 }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		className: "space-y-5 nexa-animate-in",
		role: "status",
		"aria-label": "Carregando conteúdo",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
				className: "flex items-center justify-between gap-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(NexaSkeleton, { className: "h-8 w-56" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(NexaSkeleton, { className: "h-4 w-80 max-w-full" })]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(NexaSkeleton, { className: "h-10 w-36" })]
			}),
			cards > 0 && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "grid grid-cols-2 gap-3 lg:grid-cols-4",
				children: Array.from({ length: cards }).map((_, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "rounded-xl border bg-card p-4 space-y-2.5",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(NexaSkeleton, { className: "h-3.5 w-24" }), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(NexaSkeleton, { className: "h-7 w-32" })]
				}, idx))
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "rounded-xl border bg-card p-4 space-y-3",
				children: Array.from({ length: rows }).map((_, idx) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "flex items-center justify-between gap-4",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(NexaSkeleton, { className: "h-5 w-1/3" }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(NexaSkeleton, { className: "h-5 w-1/4" }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(NexaSkeleton, { className: "h-5 w-20" })
					]
				}, idx))
			})
		]
	});
}
function PageErrorState({ title = "Não foi possível carregar os dados", message = "Verifique sua conexão e tente novamente.", onRetry }) {
	return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
		role: "alert",
		className: "flex flex-col items-center justify-center rounded-xl border border-destructive/30 bg-destructive/10 p-8 text-center nexa-animate-in",
		children: [
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
				className: "mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/20 text-destructive",
				children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(TriangleAlert, { className: "h-6 w-6" })
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", {
				className: "text-lg font-bold",
				children: title
			}),
			/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
				className: "mt-1 max-w-md text-sm text-muted-foreground",
				children: message
			}),
			onRetry && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
				type: "button",
				variant: "outline",
				onClick: onRetry,
				className: "mt-4",
				children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(RefreshCw, { className: "h-4 w-4 mr-2" }), "Tentar Novamente"]
			})
		]
	});
}
//#endregion
export { PageLoadingSkeleton as n, PageErrorState as t };
