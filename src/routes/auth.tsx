import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Store, ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { sendPasswordRecoveryEmail, updateOwnPassword } from "@/repositories/team.repository";
import {
  BUSINESS_SEGMENT_LIST,
  BusinessSegmentId,
  getSegmentDefinition,
} from "@/config/business-segments";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errMsg } from "@/utils/format";
import { QRCodeSVG } from "qrcode.react";
import { buildPixCopyPastePayload } from "@/services/subscription.service";
import {
  getMyRegistrationPayment,
  submitRegistrationProof,
  type RegistrationPayment,
} from "@/services/registration-payment.service";

const brl = (v: number) =>
  Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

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
  const [mode, setMode] = useState<"in" | "up" | "forgot" | "reset" | "payment">("in");
  const [payment, setPayment] = useState<RegistrationPayment | null>(null);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofNote, setProofNote] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [ownerPhone, setOwnerPhone] = useState("");
  const [desiredPlan, setDesiredPlan] = useState("essencial");
  const [signupSource, setSignupSource] = useState("site");
  const [businessSegment, setBusinessSegment] = useState<BusinessSegmentId>("general_retail");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlMode = params.get("mode");
    const planParam = params.get("plan");
    if (planParam && ["essencial", "pro", "business", "enterprise"].includes(planParam))
      setDesiredPlan(planParam);
    const sourceParam = params.get("source");
    if (sourceParam) setSignupSource(sourceParam.slice(0, 40));
    if (urlMode === "reset") {
      setMode("reset");
    } else if (urlMode === "up") {
      setMode("up");
    } else if (urlMode === "payment") {
      // Link retomável do e-mail: logado cai no pagamento; sem sessão,
      // login pending redireciona para a mesma tela.
      supabase.auth.getSession().then(({ data }) => {
        if (data.session) void openPayment();
      });
    }

    // QA 17/12: já logado, "Entrar" caía no login preenchido.
    if (!urlMode) {
      supabase.auth.getSession().then(({ data }) => {
        if (data.session) window.location.href = "/pdv";
      });
    }
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setMode("reset");
      }
    });

    return () => sub.subscription.unsubscribe();
  }, []);

  async function verifyAccountStatus(userId: string) {
    const { data: profile } = await supabase
      .from("user_profiles")
      .select("status")
      .eq("id", userId)
      .maybeSingle();

    return profile?.status || "pendente";
  }

  async function openPayment(): Promise<boolean> {
    try {
      const data = await getMyRegistrationPayment();
      if (data.registration_status === "approved") return false;
      setPayment(data);
      setMode("payment");
      return true;
    } catch {
      return false;
    }
  }

  async function submitProof() {
    if (!payment || !proofFile) {
      toast.error("Selecione o comprovante do Pix.");
      return;
    }
    setBusy(true);
    try {
      await submitRegistrationProof({ payment, file: proofFile, note: proofNote });
      toast.success("Comprovante enviado! Aguardando conferência do administrador.");
      setProofFile(null);
      await openPayment();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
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
        const lockKey = "nexapdv_login_guard";
        const rawGuard = sessionStorage.getItem(lockKey);
        const guard = rawGuard ? JSON.parse(rawGuard) : { fails: 0, lockedUntil: 0 };
        if (guard.lockedUntil && Date.now() < guard.lockedUntil) {
          const secs = Math.ceil((guard.lockedUntil - Date.now()) / 1000);
          toast.error(`Muitas tentativas de login. Aguarde ${secs}s antes de tentar novamente.`);
          return;
        }

        const { data: loginData, error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) {
          const fails = (guard.fails || 0) + 1;
          const penaltyMs = fails >= 8 ? 300_000 : fails >= 5 ? 60_000 : fails >= 3 ? 15_000 : 0;
          sessionStorage.setItem(
            lockKey,
            JSON.stringify({ fails, lockedUntil: penaltyMs ? Date.now() + penaltyMs : 0 }),
          );
          throw error;
        }
        sessionStorage.removeItem(lockKey);

        if (loginData.user) {
          const status = await verifyAccountStatus(loginData.user.id);
          if (status === "desligado") {
            await supabase.auth.signOut();
            toast.error("Este vínculo de funcionário foi encerrado.");
            return;
          }
          if (status === "bloqueado" || status === "suspenso" || status === "inativo") {
            await supabase.auth.signOut();
            toast.error("Seu acesso foi suspenso pelo gestor da empresa.");
            return;
          }
          if (status !== "ativo") {
            if (await openPayment()) return;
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
              company_name: companyName.trim() || undefined,
              owner_name: ownerName.trim() || undefined,
              owner_phone: ownerPhone.trim() || undefined,
              desired_plan_code: desiredPlan,
              signup_source: signupSource,
              business_segment: segDef.id,
              enabled_modules: segDef.defaultModules,
            },
          },
        });
        if (error) throw error;

        if (signUpData.user) {
          await new Promise((resolve) => setTimeout(resolve, 400));

          const status = await verifyAccountStatus(signUpData.user.id);
          if (status !== "ativo") {
            toast.success("Conta criada! Finalize o pagamento para ativar.");
            if (await openPayment()) return;
            await supabase.auth.signOut();
            toast.warning("Aguarde a liberação do administrador NexaPDV.");
            setMode("in");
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

  if (mode === "payment" && payment) {
    const pixPayload = payment.pix_key
      ? buildPixCopyPastePayload({
          pixKey: payment.pix_key,
          receiverName: payment.receiver_name,
          receiverCity: payment.receiver_city,
          amount: Number(payment.total),
          txId: `NEXA${(payment.invoice_id || "").replace(/-/g, "").slice(0, 16)}`,
        })
      : "";
    return (
      <div className="flex min-h-screen items-center justify-center p-4 bg-[#0a192f]">
        <div className="w-full max-w-md space-y-4 rounded-xl border border-slate-800 bg-[#0d1e3d] p-8 text-white shadow-2xl">
          <h1 className="text-2xl font-black">Finalize para ativar</h1>
          <p className="text-sm text-slate-300">
            {payment.company_name} · Plano {payment.plan_name}
          </p>
          <div className="space-y-1 rounded-lg bg-[#071329] p-4 text-sm">
            <div className="flex justify-between">
              <span>Implantação</span>
              <strong>{brl(payment.setup_fee)}</strong>
            </div>
            <div className="flex justify-between">
              <span>Primeira mensalidade</span>
              <strong>{brl(payment.monthly_price)}</strong>
            </div>
            <div className="flex justify-between border-t border-slate-700 pt-2 text-base">
              <span>Total</span>
              <strong>{brl(payment.total)}</strong>
            </div>
          </div>
          {payment.payment_state === "awaiting_review" ? (
            <p className="rounded-lg bg-emerald-950 p-4 text-sm text-emerald-200">
              Comprovante enviado{payment.proof_file_name ? ` (${payment.proof_file_name})` : ""}.
              Aguardando conferência do administrador. Você recebe e-mail quando aprovar.
            </p>
          ) : payment.payment_state === "rejected" ? (
            <p className="rounded-lg bg-red-950 p-4 text-sm text-red-200">
              Cadastro não aprovado. {payment.rejection_reason || "Fale com o suporte NexaPDV."}
            </p>
          ) : (
            <>
              {pixPayload ? (
                <div className="flex flex-col items-center gap-3 rounded-lg bg-white p-4">
                  <QRCodeSVG value={pixPayload} size={190} level="M" />
                  <span className="text-xs text-slate-700">
                    Pix para {payment.receiver_name}
                    {payment.bank_name ? ` · ${payment.bank_name}` : ""}
                  </span>
                </div>
              ) : (
                <p className="rounded-lg bg-amber-950 p-4 text-sm text-amber-200">
                  Chave Pix ainda não configurada pelo administrador. Fale com o suporte.
                </p>
              )}
              {pixPayload && (
                <Button
                  type="button"
                  className="w-full"
                  onClick={() => {
                    navigator.clipboard.writeText(pixPayload);
                    toast.success("Pix copia e cola copiado!");
                  }}
                >
                  Copiar Pix copia e cola
                </Button>
              )}
              <div className="space-y-2">
                <Label className="text-slate-300">Comprovante do pagamento (PDF ou imagem)</Label>
                <Input
                  type="file"
                  accept=".pdf,image/png,image/jpeg,image/webp"
                  onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                  className="bg-[#071329] border-slate-800 text-white"
                />
                <Input
                  placeholder="Observação (opcional): ex. Pix pago às 14:32"
                  value={proofNote}
                  onChange={(e) => setProofNote(e.target.value)}
                  className="bg-[#071329] border-slate-800 text-white"
                />
              </div>
              <Button
                type="button"
                disabled={busy || !proofFile}
                className="w-full bg-[#10b981] hover:bg-[#0d9488] font-bold"
                onClick={submitProof}
              >
                Enviar comprovante
              </Button>
            </>
          )}
          <button
            type="button"
            className="w-full text-xs text-slate-400 hover:text-white"
            onClick={async () => {
              await supabase.auth.signOut();
              setMode("in");
            }}
          >
            Sair e voltar depois
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4 bg-[#0a192f]">
      <form
        onSubmit={submit}
        className={`w-full ${mode === "up" ? "max-w-md" : "max-w-sm"} space-y-5 rounded-xl border border-slate-800 bg-[#0d1e3d] p-8 text-white shadow-2xl`}
      >
        <div className="flex items-center justify-between">
          <Link
            to="/site"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-[#10b981] transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar para o site
          </Link>
        </div>

        <div className="text-center">
          <Store className="mx-auto h-12 w-12 text-[#10b981]" />
          <h1 className="mt-2 text-4xl font-black uppercase tracking-wider text-white">
            Nexa<span className="text-[#10b981]">PDV</span>
          </h1>
          <p className="text-xs font-light text-slate-400 mt-1">
            {mode === "in" && "Entre para abrir o ponto de venda"}
            {mode === "up" && "Cadastrar novo estabelecimento ou aceitar convite"}
            {mode === "forgot" && "Recuperar senha de acesso"}
            {mode === "reset" && "Defina sua nova senha de acesso"}
          </p>
        </div>

        {mode === "up" && (
          <>
            <div className="space-y-2">
              <Label htmlFor="companyName" className="text-slate-300">
                Nome do Estabelecimento (Opcional se for convite)
              </Label>
              <Input
                id="companyName"
                type="text"
                placeholder="Ex: Marmitaria Sabor & Fit, Mercado Central..."
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                className="bg-[#071329] border-slate-800 text-white placeholder-slate-500 focus:border-[#10b981]"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="businessSegment" className="text-slate-300">
                Segmento Comercial
              </Label>
              <select
                id="businessSegment"
                value={businessSegment}
                onChange={(e) => setBusinessSegment(e.target.value as BusinessSegmentId)}
                className="w-full rounded-md bg-[#071329] border border-slate-800 text-white px-3 h-10 text-sm focus:border-[#10b981] outline-none"
              >
                {BUSINESS_SEGMENT_LIST.map((seg) => (
                  <option key={seg.id} value={seg.id}>
                    {seg.label}
                  </option>
                ))}
              </select>
              <div className="rounded-lg bg-[#071329] border border-slate-800 p-2.5 text-[11px] text-slate-300 space-y-1">
                <p className="text-slate-400">{currentSegDef.description}</p>
                <div className="flex flex-wrap gap-1 pt-1">
                  {currentSegDef.highlights.map((tag) => (
                    <span
                      key={tag}
                      className="rounded bg-slate-800/90 px-2 py-0.5 text-[10px] text-[#10b981]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {mode === "up" && (
          <>
            <div className="space-y-2">
              <Label htmlFor="ownerName" className="text-slate-300">
                Seu nome
              </Label>
              <Input
                id="ownerName"
                type="text"
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="bg-[#071329] border-slate-800 text-white placeholder-slate-500 focus:border-[#10b981]"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ownerPhone" className="text-slate-300">
                WhatsApp
              </Label>
              <Input
                id="ownerPhone"
                type="tel"
                value={ownerPhone}
                onChange={(e) => setOwnerPhone(e.target.value)}
                className="bg-[#071329] border-slate-800 text-white placeholder-slate-500 focus:border-[#10b981]"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="desiredPlan" className="text-slate-300">
                Plano desejado
              </Label>
              <select
                id="desiredPlan"
                value={desiredPlan}
                onChange={(e) => setDesiredPlan(e.target.value)}
                className="w-full rounded-md bg-[#071329] border border-slate-800 text-white px-3 h-10 text-sm focus:border-[#10b981] outline-none"
              >
                <option value="essencial">Essencial — R$ 100/mês</option>
                <option value="pro">Pro — R$ 159,90/mês</option>
                <option value="business">Business — R$ 229,90/mês</option>
                <option value="enterprise">Enterprise — a partir de R$ 349,90/mês</option>
              </select>
              <p className="text-[11px] text-slate-400">
                Cadastro passa por aprovação do administrador NexaPDV antes da liberação.
              </p>
            </div>
          </>
        )}

        {mode !== "reset" && (
          <div className="space-y-2">
            <Label htmlFor="email" className="text-slate-300">
              E-mail Comercial
            </Label>
            <Input
              id="email"
              name="email"
              autoComplete="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="bg-[#071329] border-slate-800 text-white placeholder-slate-500 focus:border-[#10b981]"
            />
          </div>
        )}

        {(mode === "in" || mode === "up" || mode === "reset") && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="pw" className="text-slate-300">
                {mode === "reset" ? "Nova Senha" : "Senha de Acesso"}
              </Label>
              {mode === "in" && (
                <button
                  type="button"
                  onClick={() => setMode("forgot")}
                  className="text-[11px] text-[#10b981] hover:underline"
                >
                  Esqueci minha senha
                </button>
              )}
            </div>
            <Input
              id="pw"
              name="password"
              autoComplete={mode === "in" ? "current-password" : "new-password"}
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="bg-[#071329] border-slate-800 text-white placeholder-slate-500 focus:border-[#10b981]"
            />
          </div>
        )}

        {mode === "reset" && (
          <div className="space-y-2">
            <Label htmlFor="pw-confirm" className="text-slate-300">
              Confirmar Nova Senha
            </Label>
            <Input
              id="pw-confirm"
              name="password-confirm"
              autoComplete="new-password"
              type="password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="bg-[#071329] border-slate-800 text-white placeholder-slate-500 focus:border-[#10b981]"
            />
          </div>
        )}

        <Button
          type="submit"
          className="w-full bg-[#10b981] hover:bg-[#0d9488] text-white font-bold uppercase transition-colors"
          disabled={busy}
        >
          {mode === "in" && "Acessar Sistema"}
          {mode === "up" && "Registrar / Aceitar Convite"}
          {mode === "forgot" && "Enviar Link de Recuperação"}
          {mode === "reset" && "Salvar Nova Senha"}
        </Button>

        {mode === "forgot" || mode === "reset" ? (
          <button
            type="button"
            className="w-full text-xs text-slate-400 hover:text-white transition-colors"
            onClick={() => setMode("in")}
          >
            Voltar para o login
          </button>
        ) : (
          <button
            type="button"
            className="w-full text-xs text-slate-400 hover:text-white transition-colors"
            onClick={() => setMode(mode === "in" ? "up" : "in")}
          >
            {mode === "in"
              ? "Primeiro acesso ou recebeu convite? Cadastre-se"
              : "Já possuo uma conta ativa"}
          </button>
        )}
      </form>
    </div>
  );
}
