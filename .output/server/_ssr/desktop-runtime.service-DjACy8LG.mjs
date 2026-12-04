//#region node_modules/.nitro/vite/services/ssr/assets/desktop-runtime.service-DjACy8LG.mjs
function isDesktopApp() {
	return typeof window !== "undefined" && Boolean(window.nexaDesktop?.isDesktop);
}
//#endregion
export { isDesktopApp as t };
