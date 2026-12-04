import { r as __toESM } from "../_runtime.mjs";
import { i as supabase } from "./client-CXoBwr5G.mjs";
import { c as sendPasswordRecoveryEmail, u as updateOwnPassword } from "./team.repository-uJN1J16B.mjs";
import { i as errMsg } from "./format-DnxzoqY8.mjs";
import { u as require_react } from "../_libs/@floating-ui/react-dom+[...].mjs";
import { o as require_jsx_runtime } from "../_libs/@radix-ui/react-collection+[...].mjs";
import { t as Button } from "./button-DRsC1qZi.mjs";
import { t as Input } from "./input-DUWl3pXP.mjs";
import { t as Label } from "./label-CCzcfsNp.mjs";
import { n as getSegmentDefinition, t as BUSINESS_SEGMENT_LIST } from "./business-segments-BZthBkrh.mjs";
import { y as Link } from "../_libs/@tanstack/react-router+[...].mjs";
import { n as toast } from "../_libs/sonner.mjs";
import { S as Store, gn as ArrowLeft } from "../_libs/lucide-react.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/auth-WAw5bmpV.mjs
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_jsx_runtime = require_jsx_runtime();
function AuthPage() {
	const [mode, setMode] = (0, import_react.useState)("in");
	const [email, setEmail] = (0, import_react.useState)("");
	const [password, setPassword] = (0, import_react.useState)("");
	const [confirmPassword, setConfirmPassword] = (0, import_react.useState)("");
	const [companyName, setCompanyName] = (0, import_react.useState)("");
	const [businessSegment, setBusinessSegment] = (0, import_react.useState)("general_retail");
	const [busy, setBusy] = (0, import_react.useState)(false);
	(0, import_react.useEffect)(() => {
		const urlMode = new URLSearchParams(window.location.search).get("mode");
		if (urlMode === "reset") setMode("reset");
		else if (urlMode === "up") setMode("up");
		const { data: sub } = supabase.auth.onAuthStateChange((event) => {
			if (event === "PASSWORD_RECOVERY") setMode("reset");
		});
		return () => sub.subscription.unsubscribe();
	}, []);
	async function verifyAccountStatus(userId) {
		const { data: profile } = await supabase.from("user_profiles").select("status").eq("id", userId).maybeSingle();
		return profile?.status || "pendente";
	}
	async function submit(e) {
		e.preventDefault();
		setBusy(true);
		try {
			if (mode === "forgot") {
				await sendPasswordRecoveryEmail(email);
				toast.success("Link de recuperação enviado! Verifique sua caixa de entrada e spam.");
				setMode("in");
				return;
			}
			if (mode === "reset") {
				if (password.length < 6) {
					toast.error("A nova senha deve ter no mínimo 6 caracteres.");
					return;
				}
				if (password !== confirmPassword) {
					toast.error("As senhas não coincidem.");
					return;
				}
				await updateOwnPassword(password);
				toast.success("Senha redefinida com sucesso! Faça login com sua nova senha.");
				await supabase.auth.signOut();
				setPassword("");
				setConfirmPassword("");
				setMode("in");
				return;
			}
			if (mode === "in") {
				const { data: loginData, error } = await supabase.auth.signInWithPassword({
					email,
					password
				});
				if (error) throw error;
				if (loginData.user) {
					const status = await verifyAccountStatus(loginData.user.id);
					if (status === "bloqueado") {
						await supabase.auth.signOut();
						toast.error("Seu acesso foi bloqueado pelo gestor da empresa.");
						return;
					}
					if (status !== "ativo") {
						await supabase.auth.signOut();
						toast.error("Sua conta está aguardando ativação pelo administrador.");
						return;
					}
					window.location.href = "/pdv";
				}
			} else {
				const segDef = getSegmentDefinition(businessSegment);
				const { data: signUpData, error } = await supabase.auth.signUp({
					email,
					password,
					options: {
						emailRedirectTo: `${window.location.origin}/pdv`,
						data: {
							company_name: companyName.trim() || void 0,
							business_segment: segDef.id,
							enabled_modules: segDef.defaultModules
						}
					}
				});
				if (error) throw error;
				if (signUpData.user) {
					await new Promise((resolve) => setTimeout(resolve, 400));
					if (await verifyAccountStatus(signUpData.user.id) !== "ativo") {
						await supabase.auth.signOut();
						toast.warning("Conta criada com sucesso! Aguarde a liberação do administrador NexaPDV.");
						setMode("in");
						setEmail("");
						setPassword("");
						setCompanyName("");
						setTimeout(() => {
							window.location.href = "/auth";
						}, 500);
						return;
					}
					toast.success("Convite aceito! Bem-vindo ao NexaPDV.");
					window.location.href = "/pdv";
				} else {
					toast.success("Conta criada! Aguarde a liberação do administrador NexaPDV para acessar.");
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
	const currentSegDef = getSegmentDefinition(businessSegment);
	return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
		className: "flex min-h-screen items-center justify-center p-4 bg-[#0a192f]",
		children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", {
			onSubmit: submit,
			className: `w-full ${mode === "up" ? "max-w-md" : "max-w-sm"} space-y-5 rounded-xl border border-slate-800 bg-[#0d1e3d] p-8 text-white shadow-2xl`,
			children: [
				/* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
					className: "flex items-center justify-between",
					children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Link, {
						to: "/site",
						className: "inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-[#10b981] transition-colors",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(ArrowLeft, { className: "h-3.5 w-3.5" }), "Voltar para o site"]
					})
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "text-center",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Store, { className: "mx-auto h-12 w-12 text-[#10b981]" }),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("h1", {
							className: "mt-2 text-4xl font-black uppercase tracking-wider text-white",
							children: ["Nexa", /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
								className: "text-[#10b981]",
								children: "PDV"
							})]
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", {
							className: "text-xs font-light text-slate-400 mt-1",
							children: [
								mode === "in" && "Entre para abrir o ponto de venda",
								mode === "up" && "Cadastrar novo estabelecimento ou aceitar convite",
								mode === "forgot" && "Recuperar senha de acesso",
								mode === "reset" && "Defina sua nova senha de acesso"
							]
						})
					]
				}),
				mode === "up" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
						htmlFor: "companyName",
						className: "text-slate-300",
						children: "Nome do Estabelecimento (Opcional se for convite)"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
						id: "companyName",
						type: "text",
						placeholder: "Ex: Marmitaria Sabor & Fit, Bar do Naldo...",
						value: companyName,
						onChange: (e) => setCompanyName(e.target.value),
						className: "bg-[#071329] border-slate-800 text-white placeholder-slate-500 focus:border-[#10b981]"
					})]
				}), /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-2",
					children: [
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
							htmlFor: "businessSegment",
							className: "text-slate-300",
							children: "Segmento Comercial"
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsx)("select", {
							id: "businessSegment",
							value: businessSegment,
							onChange: (e) => setBusinessSegment(e.target.value),
							className: "w-full rounded-md bg-[#071329] border border-slate-800 text-white px-3 h-10 text-sm focus:border-[#10b981] outline-none",
							children: BUSINESS_SEGMENT_LIST.map((seg) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("option", {
								value: seg.id,
								children: seg.label
							}, seg.id))
						}),
						/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
							className: "rounded-lg bg-[#071329] border border-slate-800 p-2.5 text-[11px] text-slate-300 space-y-1",
							children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", {
								className: "text-slate-400",
								children: currentSegDef.description
							}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", {
								className: "flex flex-wrap gap-1 pt-1",
								children: currentSegDef.highlights.map((tag) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", {
									className: "rounded bg-slate-800/90 px-2 py-0.5 text-[10px] text-[#10b981]",
									children: tag
								}, tag))
							})]
						})
					]
				})] }),
				mode !== "reset" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
						htmlFor: "email",
						className: "text-slate-300",
						children: "E-mail Comercial"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
						id: "email",
						type: "email",
						required: true,
						value: email,
						onChange: (e) => setEmail(e.target.value),
						className: "bg-[#071329] border-slate-800 text-white placeholder-slate-500 focus:border-[#10b981]"
					})]
				}),
				(mode === "in" || mode === "up" || mode === "reset") && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
						className: "flex items-center justify-between",
						children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
							htmlFor: "pw",
							className: "text-slate-300",
							children: mode === "reset" ? "Nova Senha" : "Senha de Acesso"
						}), mode === "in" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
							type: "button",
							onClick: () => setMode("forgot"),
							className: "text-[11px] text-[#10b981] hover:underline",
							children: "Esqueci minha senha"
						})]
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
						id: "pw",
						type: "password",
						required: true,
						minLength: 6,
						value: password,
						onChange: (e) => setPassword(e.target.value),
						className: "bg-[#071329] border-slate-800 text-white placeholder-slate-500 focus:border-[#10b981]"
					})]
				}),
				mode === "reset" && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ (0, import_jsx_runtime.jsx)(Label, {
						htmlFor: "pw-confirm",
						className: "text-slate-300",
						children: "Confirmar Nova Senha"
					}), /* @__PURE__ */ (0, import_jsx_runtime.jsx)(Input, {
						id: "pw-confirm",
						type: "password",
						required: true,
						minLength: 6,
						value: confirmPassword,
						onChange: (e) => setConfirmPassword(e.target.value),
						className: "bg-[#071329] border-slate-800 text-white placeholder-slate-500 focus:border-[#10b981]"
					})]
				}),
				/* @__PURE__ */ (0, import_jsx_runtime.jsxs)(Button, {
					type: "submit",
					className: "w-full bg-[#10b981] hover:bg-[#0d9488] text-white font-bold uppercase transition-colors",
					disabled: busy,
					children: [
						mode === "in" && "Acessar Sistema",
						mode === "up" && "Registrar / Aceitar Convite",
						mode === "forgot" && "Enviar Link de Recuperação",
						mode === "reset" && "Salvar Nova Senha"
					]
				}),
				mode === "forgot" || mode === "reset" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					className: "w-full text-xs text-slate-400 hover:text-white transition-colors",
					onClick: () => setMode("in"),
					children: "Voltar para o login"
				}) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", {
					type: "button",
					className: "w-full text-xs text-slate-400 hover:text-white transition-colors",
					onClick: () => setMode(mode === "in" ? "up" : "in"),
					children: mode === "in" ? "Primeiro acesso ou recebeu convite? Cadastre-se" : "Já possuo uma conta ativa"
				})
			]
		})
	});
}
//#endregion
export { AuthPage as component };
