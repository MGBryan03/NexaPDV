import { useState, useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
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
} from "../../config/manual-articles";

export const Route = createFileRoute("/_authenticated/suporte")({
  component: SuportePage,
});

interface SupportTicket {
  _id: string;
  category: string;
  subject: string;
  message: string;
  status: "open" | "resolved";
  adminReply?: string;
}

function SuportePage() {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [activeTab, setActiveTab] = useState<"manuais" | "chamados">("manuais");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("TODOS");
  const [openArticleId, setOpenArticleId] = useState<string | null>(null);

  // Estados do formulário de novo chamado
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("Dúvida Operacional");
  const [message, setMessage] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Ajuste temporário até conectarmos ao seu contexto/store real do NexaPDV
  const isSuperadmin = true;
  const planCode = "enterprise";
  const hasSegmentOps = true;
  const fiscalIncluded = true;

  // Filtra apenas os manuais permitidos para o plano/perfil atual
  const allowedArticles = useMemo(() => {
    return NEXAPDV_MANUAL_ARTICLES.filter((article) =>
      canUserReadArticle(article, {
        isSuperadmin,
        planCode,
        hasSegmentOps,
        fiscalIncluded,
      })
    );
  }, [isSuperadmin, planCode, hasSegmentOps, fiscalIncluded]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(allowedArticles.map((a) => a.category)));
    return ["TODOS", ...unique];
  }, [allowedArticles]);

  const filteredArticles = useMemo(() => {
    return allowedArticles.filter((article) => {
      const matchesCategory =
        selectedCategory === "TODOS" || article.category === selectedCategory;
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

  const handleOpenTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !message.trim()) {
      toast.error("Preencha o assunto e a descrição do problema.");
      return;
    }

    setIsSubmitting(true);
    try {
      const newTicket: SupportTicket = {
        _id: crypto.randomUUID(),
        subject: subject.trim(),
        category,
        message: message.trim(),
        status: "open",
      };
      setTickets((prev) => [newTicket, ...prev]);
      toast.success("Chamado registrado! Nossa equipe responderá em breve.");
      setSubject("");
      setMessage("");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar chamado.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      {/* Cabeçalho */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Headphones className="w-6 h-6 text-emerald-400" />
            <h1 className="text-2xl font-bold text-white">
              Central de Ajuda & Suporte
            </h1>
            {isSuperadmin ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                <ShieldCheck className="w-3.5 h-3.5" /> Modo SuperAdmin (Acesso Total)
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 uppercase">
                <Sparkles className="w-3.5 h-3.5" /> Plano {planCode}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-400">
            Consulte os manuais passo a passo liberados para o seu plano ou abra um chamado direto com nossa equipe.
          </p>
        </div>

        {/* Navegação de Abas */}
        <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 self-start md:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab("manuais")}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition ${
              activeTab === "manuais"
                ? "bg-emerald-600 text-white shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            <BookOpen className="w-4 h-4" />
            Manuais & Tutoriais ({allowedArticles.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("chamados")}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition ${
              activeTab === "chamados"
                ? "bg-emerald-600 text-white shadow"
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
              className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-12 pr-4 py-3 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
            />
          </div>

          {/* Chips de Categorias */}
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                  selectedCategory === cat
                    ? "bg-emerald-500/20 border-emerald-500 text-emerald-300"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:text-white hover:border-slate-700"
                }`}
              >
                {cat === "TODOS" ? "Todos os Manuais" : cat}
              </button>
            ))}
          </div>

          {/* Lista de Artigos */}
          {filteredArticles.length === 0 ? (
            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-10 text-center space-y-2">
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
                    className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden transition hover:border-slate-700"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setOpenArticleId(isOpen ? null : article.id)
                      }
                      className="w-full p-5 text-left flex items-start justify-between gap-4"
                    >
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-slate-800 text-emerald-400">
                            {article.category}
                          </span>
                          {article.superadminOnly && (
                            <span className="text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30">
                              Exclusivo SuperAdmin
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-semibold text-white">
                          {article.title}
                        </h3>
                        <p className="text-sm text-slate-400">
                          {article.summary}
                        </p>
                      </div>
                      <div className="p-2 rounded-lg bg-slate-950 border border-slate-800 text-slate-400 shrink-0">
                        {isOpen ? (
                          <ChevronUp className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <ChevronDown className="w-4 h-4" />
                        )}
                      </div>
                    </button>

                    {isOpen && (
                      <div className="px-5 pb-5 pt-2 border-t border-slate-800/80 bg-slate-950/40 space-y-3">
                        <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          Passo a Passo:
                        </p>
                        <ol className="space-y-2.5">
                          {article.steps.map((step, idx) => (
                            <li
                              key={idx}
                              className="flex items-start gap-3 text-sm text-slate-200"
                            >
                              <span className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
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
            className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 self-start"
          >
            <div className="space-y-1">
              <h2 className="text-lg font-bold text-white flex items-center gap-2">
                <MessageSquarePlus className="w-5 h-5 text-emerald-400" />
                Abrir Novo Chamado
              </h2>
              <p className="text-xs text-slate-400">
                Precisa de ajuda técnica, financeiro ou alteração cadastral? Envie para nossa equipe.
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">
                Categoria
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
              >
                <option value="Dúvida Operacional">Dúvida Operacional</option>
                <option value="Suporte Técnico / Erro">Suporte Técnico / Erro</option>
                <option value="Financeiro & Assinatura">Financeiro & Assinatura</option>
                <option value="Módulo Fiscal (NFC-e)">Módulo Fiscal (NFC-e)</option>
                <option value="Sugestão de Melhoria">Sugestão de Melhoria</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">
                Assunto
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Ex: Dúvida na configuração da impressora 80mm"
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-300">
                Descrição detalhada
              </label>
              <textarea
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Explique o que aconteceu ou o que você precisa..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-emerald-500 resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold py-2.5 px-4 rounded-xl text-sm flex items-center justify-center gap-2 transition"
            >
              <Send className="w-4 h-4" />
              {isSubmitting ? "Enviando..." : "Enviar Chamado"}
            </button>
          </form>

          {/* Histórico de Chamados */}
          <div className="lg:col-span-7 space-y-3">
            <h2 className="text-lg font-bold text-white">
              Histórico de Solicitações ({tickets.length})
            </h2>

            {tickets.length === 0 ? (
              <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-10 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-slate-600 mx-auto" />
                <p className="text-sm text-slate-300 font-medium">
                  Você ainda não abriu nenhum chamado.
                </p>
                <p className="text-xs text-slate-500">
                  Use o formulário ao lado sempre que precisar falar com o suporte.
                </p>
              </div>
            ) : (
              tickets.map((t: any) => {
                const isResolved = t.status === "resolved" || t.status === "resolvido";
                return (
                  <div
                    key={t._id}
                    className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                          {t.category || "Suporte"}
                        </span>
                        <h3 className="text-base font-semibold text-white">
                          {t.subject}
                        </h3>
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
                      {t.message}
                    </p>

                    {t.adminReply && (
                      <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-xl p-4 space-y-1">
                        <p className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4" /> Resposta do Suporte NexaPDV:
                        </p>
                        <p className="text-sm text-slate-200 whitespace-pre-line">
                          {t.adminReply}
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