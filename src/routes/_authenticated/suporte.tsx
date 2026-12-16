import { useState, useMemo, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { errMsg } from "@/utils/format";
import {
  BookOpen,
  Search,
  ChevronDown,
  ChevronUp,
  MessageSquarePlus,
  Send,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Sparkles,
  Headphones,
  AlertCircle,
} from "lucide-react";
import {
  NEXAPDV_MANUAL_ARTICLES,
  canUserReadArticle,
  type ManualArticle,
} from "@/config/manual-articles";

export const Route = createFileRoute("/_authenticated/suporte")({
  component: SuportePage,
});

// Campos lidos na listagem, incluindo aliases legados que podem vir no registro.
type SupportTicketView = {
  id?: string;
  _id?: string;
  category?: string;
  subject?: string;
  status?: string;
  description?: string;
  message?: string;
  admin_reply?: string | null;
  adminReply?: string | null;
};

function SuportePage() {
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState<"manuais" | "chamados">("manuais");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("TODOS");
  const [openArticleId, setOpenArticleId] = useState<string | null>(null);

  // Estados do formulário de novo chamado
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("Dúvida Operacional");
  const [message, setMessage] = useState("");

  // Lê parâmetros vindos de links rápidos (ex: Solicitar Alteração de Segmento)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get("tab");
    const catParam = params.get("categoria");
    const assuntoParam = params.get("assunto");

    if (tabParam === "chamados") setActiveTab("chamados");
    if (catParam === "segmento") setCategory("segmento");
    if (assuntoParam) setSubject(assuntoParam);
  }, []);

  // Busca dados de perfil, plano e módulos da empresa no Supabase
  const { data: accessState } = useQuery({
    queryKey: ["support-access-state"],
    queryFn: async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user) {
        return {
          isSuperadmin: false,
          planCode: "essencial",
          hasSegmentOps: false,
          fiscalIncluded: false,
        };
      }

      const [{ data: profile }, { data: nexaAdmin }] = await Promise.all([
        supabase.from("user_profiles").select("company_id").eq("id", session.user.id).maybeSingle(),
        // Superadmin só via platform_staff (Revisão 3 §6.1).
        supabase.rpc("is_nexa_admin"),
      ]);

      const isSuperadmin = Boolean(nexaAdmin);
      if (!profile?.company_id) {
        return {
          isSuperadmin,
          planCode: "essencial",
          hasSegmentOps: false,
          fiscalIncluded: false,
        };
      }

      // companies não tem plan_code/fiscal_enabled: plano vem da
      // assinatura e fiscal só é acessível ao superadmin (política
      // única). Selecionar coluna inexistente quebrava esta leitura.
      const [{ data: comp }, { data: sub }] = await Promise.all([
        supabase
          .from("companies")
          .select("enabled_modules")
          .eq("id", profile.company_id)
          .maybeSingle(),
        supabase
          .from("saas_subscriptions")
          .select("plan_code")
          .eq("company_id", profile.company_id)
          .maybeSingle(),
      ]);

      const mods: string[] = Array.isArray(comp?.enabled_modules)
        ? (comp.enabled_modules as string[])
        : [];

      return {
        isSuperadmin,
        planCode: String(sub?.plan_code || "essencial").toLowerCase(),
        hasSegmentOps: mods.includes("segment_ops") || mods.includes("operacoes"),
        fiscalIncluded: isSuperadmin,
      };
    },
  });

  // Lista chamados da empresa na tabela oficial saas_support_tickets
  const { data: tickets = [] } = useQuery({
    queryKey: ["my-support-tickets"],
    queryFn: async () => {
      const companyId = await getCurrentCompanyId();
      if (!companyId) return [];

      const { data, error } = await supabase
        .from("saas_support_tickets")
        .select("*")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false });

      if (error) {
        console.warn("Erro ao carregar chamados:", error.message);
        return [];
      }
      return data || [];
    },
  });

  // Cria novo chamado na tabela oficial saas_support_tickets
  const createTicketMutation = useMutation({
    mutationFn: async () => {
      const companyId = await getCurrentCompanyId();
      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!companyId || !session?.user) {
        throw new Error("Sessão ou empresa não identificada.");
      }

      const { error } = await supabase.from("saas_support_tickets").insert({
        company_id: companyId,
        user_email: session.user.email || "",
        category,
        subject: subject.trim(),
        description: message.trim(),
        status: "aberto",
      });

      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Chamado enviado com sucesso! Nossa equipe responderá em breve.");
      setSubject("");
      setMessage("");
      qc.invalidateQueries({ queryKey: ["my-support-tickets"] });
      qc.invalidateQueries({ queryKey: ["superadmin-all-tickets"] });
    },
    onError: (err) => {
      toast.error(errMsg(err));
    },
  });

  const isSuperadmin = Boolean(accessState?.isSuperadmin);
  const planCode = accessState?.planCode || "essencial";
  const hasSegmentOps = Boolean(accessState?.hasSegmentOps);
  const fiscalIncluded = Boolean(accessState?.fiscalIncluded);

  // Filtra apenas os manuais permitidos para o plano/perfil atual
  const allowedArticles = useMemo(() => {
    return NEXAPDV_MANUAL_ARTICLES.filter((article) =>
      canUserReadArticle(article, {
        isSuperadmin,
        planCode,
        hasSegmentOps,
        fiscalIncluded,
      }),
    );
  }, [isSuperadmin, planCode, hasSegmentOps, fiscalIncluded]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(allowedArticles.map((a) => a.category)));
    return ["TODOS", ...unique];
  }, [allowedArticles]);

  const filteredArticles = useMemo(() => {
    return allowedArticles.filter((article) => {
      const matchesCategory = selectedCategory === "TODOS" || article.category === selectedCategory;
      const q = searchTerm.trim().toLowerCase();
      if (!q) return matchesCategory;
      return (
        matchesCategory &&
        (article.title.toLowerCase().includes(q) ||
          article.summary.toLowerCase().includes(q) ||
          article.category.toLowerCase().includes(q) ||
          article.steps.some((s) => s.toLowerCase().includes(q)))
      );
    });
  }, [allowedArticles, selectedCategory, searchTerm]);

  const handleOpenTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) {
      toast.error("Preencha o assunto e a descrição do problema.");
      return;
    }
    createTicketMutation.mutate();
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      {/* Cabeçalho */}
      <div className="bg-[#0d1e3d] border border-slate-800 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Headphones className="w-6 h-6 text-[#10b981]" />
            <h1 className="text-2xl font-bold text-white">Central de Ajuda & Suporte</h1>
            {isSuperadmin ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                <ShieldCheck className="w-3.5 h-3.5" /> Modo SuperAdmin (Acesso Total)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#10b981]/15 text-[#10b981] border border-[#10b981]/30 uppercase">
                <Sparkles className="w-3.5 h-3.5" /> Plano {planCode}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-400">
            Consulte os manuais passo a passo liberados para o seu plano ou abra um chamado direto
            com nossa equipe.
          </p>
        </div>

        {/* Navegação de Abas */}
        <div className="flex bg-[#071329] p-1 rounded-xl border border-slate-800 self-start md:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab("manuais")}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
              activeTab === "manuais"
                ? "bg-[#10b981] text-white shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <BookOpen className="w-4 h-4" />
            Manuais & Tutoriais ({allowedArticles.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("chamados")}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
              activeTab === "chamados"
                ? "bg-[#10b981] text-white shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <MessageSquarePlus className="w-4 h-4" />
            Meus Chamados ({tickets.length})
          </button>
        </div>
      </div>
      {/* ==================== ABA 1: MANUAIS & TUTORIAIS ==================== */}
      {activeTab === "manuais" && (
        <div className="space-y-5">
          {/* Barra de Busca */}
          <div className="relative">
            <Search className="w-5 h-5 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Pesquisar dúvida, funcionalidade ou passo a passo (ex: caixa, PIX, NFC-e, fiado)..."
              className="w-full bg-[#0d1e3d] border border-slate-800 rounded-xl pl-12 pr-4 py-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#10b981]"
            />
          </div>

          {/* Chips de Categorias */}
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                  selectedCategory === cat
                    ? "bg-[#10b981]/20 border-[#10b981] text-[#10b981]"
                    : "bg-[#0d1e3d] border-slate-800 text-slate-400 hover:text-white hover:border-slate-700"
                }`}
              >
                {cat === "TODOS" ? "Todos os Manuais" : cat}
              </button>
            ))}
          </div>

          {/* Lista de Artigos */}
          {filteredArticles.length === 0 ? (
            <div className="bg-[#0d1e3d]/60 border border-slate-800 rounded-2xl p-10 text-center space-y-2">
              <AlertCircle className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="text-slate-300 font-medium">
                Nenhum manual encontrado para esse filtro.
              </p>
              <p className="text-xs text-slate-500">
                Tente buscar por outra palavra-chave ou abra um chamado na aba ao lado.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredArticles.map((article: ManualArticle) => {
                const isOpen = openArticleId === article.id;
                return (
                  <div
                    key={article.id}
                    className="bg-[#0d1e3d] border border-slate-800 rounded-xl overflow-hidden transition hover:border-slate-700"
                  >
                    <button
                      type="button"
                      onClick={() => setOpenArticleId(isOpen ? null : article.id)}
                      className="w-full p-5 text-left flex items-start justify-between gap-4 cursor-pointer"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-slate-800 text-[#10b981]">
                            {article.category}
                          </span>
                          {article.superadminOnly && (
                            <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              Exclusivo SuperAdmin
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-semibold text-white">{article.title}</h3>
                        <p className="text-sm text-slate-400">{article.summary}</p>
                      </div>
                      <div className="p-2 rounded-lg bg-[#071329] border border-slate-800 text-slate-400 shrink-0">
                        {isOpen ? (
                          <ChevronUp className="w-4 h-4 text-[#10b981]" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </div>
                    </button>

                    {isOpen && (
                      <div className="px-5 pb-5 pt-2 border-t border-slate-800/80 bg-[#071329]/60 space-y-3">
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Passo a Passo:
                        </p>
                        <ol className="space-y-2.5">
                          {article.steps.map((step, idx) => (
                            <li key={idx} className="flex items-start gap-3 text-sm text-slate-200">
                              <span className="w-6 h-6 rounded-full bg-[#10b981]/20 text-[#10b981] border border-[#10b981]/30 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                                {idx + 1}
                              </span>
                              <span className="leading-relaxed">{step}</span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      {/* ==================== ABA 2: MEUS CHAMADOS ==================== */}
      {activeTab === "chamados" && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Formulário de Novo Chamado */}
          <form
            onSubmit={handleOpenTicket}
            className="lg:col-span-5 bg-[#0d1e3d] border border-slate-800 rounded-2xl p-6 space-y-4 self-start"
          >
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <MessageSquarePlus className="w-5 h-5 text-[#10b981]" />
                Abrir Novo Chamado
              </h2>
              <p className="text-xs text-slate-400">
                Precisa de ajuda técnica, financeiro ou alteração cadastral? Envie para nossa
                equipe.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Categoria</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-[#071329] border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#10b981]"
              >
                <option value="operacional">Dúvida Operacional</option>
                <option value="segmento">Alteração de Segmento</option>
                <option value="tecnico">Suporte Técnico / Erro</option>
                <option value="financeiro">Financeiro & Assinatura</option>
                <option value="fiscal">Módulo Fiscal (NFC-e)</option>
                <option value="melhoria">Sugestão de Melhoria</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Assunto</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Ex: Dúvida na configuração da impressora 80mm"
                className="w-full bg-[#071329] border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-[#10b981]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">Descrição detalhada</label>
              <textarea
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Explique o que aconteceu ou o que você precisa..."
                className="w-full bg-[#071329] border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-[#10b981] resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={createTicketMutation.isPending}
              className="w-full bg-[#10b981] hover:bg-[#0d9488] disabled:opacity-50 text-white font-semibold py-2.5 px-4 rounded-xl text-sm flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Send className="w-4 h-4" />
              {createTicketMutation.isPending ? "Enviando..." : "Enviar Chamado"}
            </button>
          </form>

          {/* Histórico de Chamados */}
          <div className="lg:col-span-7 space-y-3">
            <h2 className="text-lg font-bold text-white">
              Histórico de Solicitações ({tickets.length})
            </h2>

            {tickets.length === 0 ? (
              <div className="bg-[#0d1e3d]/60 border border-slate-800 rounded-2xl p-10 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-slate-600 mx-auto" />
                <p className="text-sm text-slate-300 font-medium">
                  Você ainda não abriu nenhum chamado.
                </p>
                <p className="text-xs text-slate-500">
                  Use o formulário ao lado sempre que precisar falar com o suporte.
                </p>
              </div>
            ) : (
              tickets.map((t: SupportTicketView) => {
                const isResolved = t.status === "resolved" || t.status === "resolvido";
                return (
                  <div
                    key={t.id || t._id}
                    className="bg-[#0d1e3d] border border-slate-800 rounded-xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                          {t.category || "Suporte"}
                        </span>
                        <h3 className="text-base font-semibold text-white">{t.subject}</h3>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold shrink-0 ${
                          isResolved
                            ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                            : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                        }`}
                      >
                        {isResolved ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5" /> Resolvido
                          </>
                        ) : (
                          <>
                            <Clock className="w-3.5 h-3.5" /> Em Análise
                          </>
                        )}
                      </span>
                    </div>

                    <p className="text-sm text-slate-300 whitespace-pre-line">
                      {t.description || t.message}
                    </p>

                    {(t.admin_reply || t.adminReply) && (
                      <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-xl p-4 space-y-1">
                        <p className="text-xs font-semibold text-[#10b981] flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4" /> Resposta do Suporte NexaPDV:
                        </p>
                        <p className="text-sm text-slate-200 whitespace-pre-line">
                          {t.admin_reply || t.adminReply}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
