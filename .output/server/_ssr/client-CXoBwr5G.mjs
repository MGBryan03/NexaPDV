import { t as createClient } from "../_libs/supabase__supabase-js.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/client-CXoBwr5G.mjs
"production".toLowerCase();
var normalizedEnv = "production";
var labels = {
	development: "Desenvolvimento",
	staging: "Homologação",
	production: "Produção"
};
var supabaseUrl = "https://egfnckltqroptiefzacz.supabase.co";
var supabaseAnonKey = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVnZm5ja2x0cXJvcHRpZWZ6YWN6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYyMTY4MjEsImV4cCI6MjExMTc5MjgyMX0.xkx6bLRTdTnu1cAFnLRb1J7via36xrzADUKxdovIzJM";
var env = {
	appEnv: normalizedEnv,
	label: labels[normalizedEnv],
	version: "1.20.0",
	isDevelopment: false,
	isStaging: false,
	isProduction: true,
	supabaseUrl,
	supabaseAnonKey
};
var appEnv = {
	name: normalizedEnv,
	label: labels[normalizedEnv],
	version: env.version,
	isDevelopment: env.isDevelopment,
	isStaging: env.isStaging,
	isProduction: env.isProduction,
	supabaseUrl,
	supabaseAnonKey
};
var supabase = createClient(env.supabaseUrl, env.supabaseAnonKey, { auth: {
	persistSession: true,
	autoRefreshToken: true
} });
async function getCurrentCompanyId() {
	try {
		const { data: { session } } = await supabase.auth.getSession();
		if (!session?.user) return localStorage.getItem("nexapdv_cached_company_id");
		const { data, error } = await supabase.from("user_profiles").select("company_id").eq("id", session.user.id).maybeSingle();
		if (!error && data?.company_id) {
			localStorage.setItem("nexapdv_cached_company_id", data.company_id);
			return data.company_id;
		}
	} catch {}
	return localStorage.getItem("nexapdv_cached_company_id");
}
//#endregion
export { supabase as i, env as n, getCurrentCompanyId as r, appEnv as t };
