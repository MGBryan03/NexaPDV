import { useState, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  LifeBuoy,
  BookOpen,
  PlayCircle,
  MessageSquarePlus,
  Sparkles,
  History,
  ThumbsUp,
  Send,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/_authenticated/suporte")({
  component: SupportCenterPage,
});

const MANUAL_TOPICS = [
  {
    module: "Frente de Caixa (PDV)",
    title: "Como abrir o caixa e realizar a primeira venda",
    steps: "Acesse Operação > Caixa, informe o fundo de troco inicial e clique em Abrir Caixa. No PDV, bipe o código ou busque pelo nome, pressione F2/Finalizar e escolha a forma de pagamento (PIX, Dinheiro, Cartão ou Fiado).",
  },
  {
    module: "Produtos & Estoque",
    title: "Como cadastrar produtos ou importar via planilha CSV",
    steps: "Acesse Produtos > Novo Produto para cadastro unitário com margem de lucro automática, ou use o Assistente (/onboarding) para importar dezenas de itens de uma só vez via planilha CSV.",
  },
  {
    module: "Financeiro & Fiado",
    title: "Como controlar vendas no fiado e contas a pagar/receber",
    steps: "Cadastre o cliente em Clientes, finalize a venda no PDV na opção Fiado e acompanhe o saldo devedor e recebimentos parciais no módulo Financeiro.",
  },
  {
    module: "Assinatura & Planos",
    title: "Como renovar a mensalidade via PIX Copia e Cola",
    steps: "Acesse Minha Assinatura no menu, escolha o plano desejado (Essencial, Pro, Business ou Enterprise), gere o QR Code PIX e envie o comprovante para liberação.",
  },
];

const VIDEO_TUTORIALS = [
  {
    id: "v1",
    title: "Tour Completo pelo NexaPDV em 5 minutos",
    duration: "05:12",
    category: "Primeiros Passos",
    description: "Visão geral da tela de vendas, atalhos de teclado e fechamento de turno.",
  },
  {
    id: "v2",
    title: "Configurando Impressora Térmica 58mm e 80mm",
    duration: "03:40",
    category: "Configuração",
    description: "Como ajustar margens do navegador ou aplicativo Windows para impressão direta sem diálogo.",
  },
  {
    id: "v3",
    title: "Gestão de Estoque, Entradas e Inventário",
    duration: "04:25",
    category: "Estoque",
    description: "Como lançar notas de compra, atualizar preços de custo e evitar ruptura de estoque.",
  },
  {
    id: "v4",
    title: "Controle Financeiro, Lucratividade e Fiado",
    duration: "06:10",
    category: "Financeiro",
    description: "Acompanhe lucro bruto real, despesas fixas e cobrança de clientes.",
  },
];

function SupportCenterPage() {
  const [userEmail, setUserEmail] = useState<string>("cliente@nexapdv.com");
  const [activeTab, setActiveTab] = useState<"ajuda" | "videos" | "chamados" | "sugestoes" | "atualizacoes">("ajuda");
  const [companyId, setCompanyId] = useState<string>("");
  const [searchManual, setSearchManual] = useState("");

  // Chamados de Suporte
  const [tickets, setTickets] = useState<any[]>([]);
  const [ticketCategory, setTicketCategory] = useState("duvida");
  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketDesc, setTicketDesc] = useState("");
  const [sendingTicket, setSendingTicket] = useState(false);

  // Sugestões de Funcionalidades
  const [features, setFeatures] = useState<any[]>([]);
  const [featureTitle, setFeatureTitle] = useState("");
  const [featureDesc, setFeatureDesc] = useState("");
  const [sendingFeature, setSendingFeature] = useState(false);

  // Changelog
  const [changelog, setChangelog] = useState<any[]>([]);

  async function loadAllData(compId: string) {
    const [{ data: tks }, { data: feats }, { data: logs }] = await Promise.all([
      supabase
        .from("saas_support_tickets")
        .select("*")
        .eq("company_id", compId)
        .order("created_at", { ascending: false }),
      supabase
        .from("saas_feature_requests")
        .select("*")
        .order("votes", { ascending: false }),
      supabase
        .from("saas_changelog")
        .select("*")
        .order("published_at", { ascending: false }),
    ]);

    setTickets(tks || []);
    setFeatures(feats || []);
    setChangelog(logs || []);
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("tab") === "chamados") setActiveTab("chamados");
    if (params.get("categoria")) setTicketCategory(params.get("categoria") || "duvida");
    if (params.get("assunto")) setTicketSubject(params.get("assunto") || "");

    async function init() {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session?.user?.email) {
        setUserEmail(session.user.email);
      }

      const compId = await getCurrentCompanyId();
      if (compId) {
        setCompanyId(compId);
        await loadAllData(compId);
      }
    }
    init();
  }, []);

  async function handleCreateTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!companyId || !ticketSubject.trim() || !ticketDesc.trim()) return;
    setSendingTicket(true);
    try {
      const { error } = await supabase.from("saas_support_tickets").insert({
        company_id: companyId,
        user_email: userEmail,
        category: ticketCategory,
        subject: ticketSubject.trim(),
        description: ticketDesc.trim(),
      });
      if (error) throw error;
      toast.success("Chamado aberto com sucesso! Nossa equipe responderá em breve.");
      setTicketSubject("");
      setTicketDesc("");
      await loadAllData(companyId);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao abrir chamado.");
    } finally {
      setSendingTicket(false);
    }
  }

  async function handleCreateFeature(e: React.FormEvent) {
    e.preventDefault();
    if (!companyId || !featureTitle.trim() || !featureDesc.trim()) return;
    setSendingFeature(true);
    try {
      const { error } = await supabase.from("saas_feature_requests").insert({
        company_id: companyId,
        title: featureTitle.trim(),
        description: featureDesc.trim(),
      });
      if (error) throw error;
      toast.success("Sugestão enviada para o mural de melhorias do NexaPDV!");
      setFeatureTitle("");
      setFeatureDesc("");
      await loadAllData(companyId);
    } catch (err: any) {
      toast.error(err?.message || "Erro ao enviar sugestão.");
    } finally {
      setSendingFeature(false);
    }
  }

  async function handleVoteFeature(id: string, currentVotes: number) {
    const { error } = await supabase
      .from("saas_feature_requests")
      .update({ votes: currentVotes + 1 })
      .eq("id", id);

    if (!error && companyId) {
      toast.success("Voto registrado!");
      await loadAllData(companyId);
    }
  }

  const filteredManual = MANUAL_TOPICS.filter(
    (m) =>
      m.title.toLowerCase().includes(searchManual.toLowerCase()) ||
      m.module.toLowerCase().includes(searchManual.toLowerCase()) ||
      m.steps.toLowerCase().includes(searchManual.toLowerCase())
  );
  return (
    <div className="max-w-5xl mx-auto p-4 md:p-6 space-y-6">
      {/* Cabeçalho da Central de Ajuda */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <LifeBuoy className="h-6 w-6 text-emerald-500" />
            Central de Ajuda, Suporte & Novidades
          </h1>
          <p className="text-xs text-muted-foreground mt-1">
            Consulte o manual do sistema, assista aos tutoriais, abra chamados técnicos ou envie sugestões de melhorias.
          </p>
        </div>
        <Badge variant="outline" className="border-emerald-500/40 text-emerald-500">
          Status do Sistema: Online
        </Badge>
      </div>

      {/* Navegação em 5 Abas */}
      <div className="flex flex-wrap gap-2 border-b pb-3 text-xs">
        <Button
          size="sm"
          variant={activeTab === "ajuda" ? "default" : "outline"}
          onClick={() => setActiveTab("ajuda")}
          className="gap-1.5"
        >
          <BookOpen className="h-3.5 w-3.5" />
          Manual do Sistema
        </Button>

        <Button
          size="sm"
          variant={activeTab === "videos" ? "default" : "outline"}
          onClick={() => setActiveTab("videos")}
          className="gap-1.5"
        >
          <PlayCircle className="h-3.5 w-3.5" />
          Tutoriais em Vídeo
        </Button>

        <Button
          size="sm"
          variant={activeTab === "chamados" ? "default" : "outline"}
          onClick={() => setActiveTab("chamados")}
          className="gap-1.5"
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
          Chamados de Suporte ({tickets.length})
        </Button>

        <Button
          size="sm"
          variant={activeTab === "sugestoes" ? "default" : "outline"}
          onClick={() => setActiveTab("sugestoes")}
          className="gap-1.5"
        >
          <Sparkles className="h-3.5 w-3.5" />
          Canal de Sugestões ({features.length})
        </Button>

        <Button
          size="sm"
          variant={activeTab === "atualizacoes" ? "default" : "outline"}
          onClick={() => setActiveTab("atualizacoes")}
          className="gap-1.5"
        >
          <History className="h-3.5 w-3.5" />
          Histórico de Atualizações
        </Button>
      </div>

      {/* ABA 1: Manual do Sistema */}
      {activeTab === "ajuda" && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="h-4 w-4 absolute left-3 top-3 text-muted-foreground" />
            <Input
              value={searchManual}
              onChange={(e) => setSearchManual(e.target.value)}
              placeholder="Buscar dúvida no manual (ex: caixa, CSV, fiado, PIX)..."
              className="pl-9 text-xs"
            />
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {filteredManual.map((topic, idx) => (
              <div key={idx} className="rounded-xl border bg-card p-4 space-y-2">
                <Badge variant="secondary" className="text-[11px]">
                  {topic.module}
                </Badge>
                <h3 className="font-bold text-sm">{topic.title}</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{topic.steps}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ABA 2: Tutoriais em Vídeo */}
      {activeTab === "videos" && (
        <div className="grid gap-4 md:grid-cols-2">
          {VIDEO_TUTORIALS.map((vid) => (
            <div key={vid.id} className="rounded-xl border bg-card p-4 space-y-3">
              <div className="aspect-video rounded-lg bg-muted/50 border flex flex-col items-center justify-center gap-2 text-center p-4">
                <PlayCircle className="h-10 w-10 text-emerald-500" />
                <span className="text-xs font-semibold">{vid.title}</span>
                <Badge variant="outline" className="text-[10px]">
                  Duração: {vid.duration}
                </Badge>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Badge variant="secondary" className="text-[10px]">
                    {vid.category}
                  </Badge>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs"
                    onClick={() => toast.info("Player de treinamento: vincule seus links do YouTube/Vimeo aqui.")}
                  >
                    Assistir Aula
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">{vid.description}</p>
              </div>
            </div>
          ))}
        </div>
      )}
      {/* ABA 3: Chamados de Suporte */}
      {activeTab === "chamados" && (
        <div className="grid gap-6 md:grid-cols-2">
          <form onSubmit={handleCreateTicket} className="rounded-xl border bg-card p-5 space-y-4">
            <h2 className="font-bold text-sm">Abrir Novo Chamado Técnico</h2>

            <div className="space-y-1.5">
              <Label className="text-xs">Categoria</Label>
              <select
                value={ticketCategory}
                onChange={(e) => setTicketCategory(e.target.value)}
                className="w-full h-9 rounded-md border bg-background px-3 text-xs"
              >
                <option value="duvida">Dúvida Operacional</option>
                <option value="segmento">Alteração de Segmento / Módulos</option>
                <option value="tecnico">Problema Técnico / Impressora</option>
                <option value="financeiro">Assinatura / Pagamento PIX</option>
                <option value="fiscal">Emissão Fiscal (NFC-e / NF-e)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Assunto *</Label>
              <Input
                value={ticketSubject}
                onChange={(e) => setTicketSubject(e.target.value)}
                placeholder="Ex: Dúvida na configuração da impressora 80mm"
                required
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Descrição Detalhada *</Label>
              <textarea
                value={ticketDesc}
                onChange={(e) => setTicketDesc(e.target.value)}
                rows={4}
                required
                placeholder="Descreva o que aconteceu para nossa equipe ajudar rapidamente..."
                className="w-full rounded-md border bg-background p-2.5 text-xs"
              />
            </div>

            <Button type="submit" size="sm" disabled={sendingTicket} className="w-full gap-2">
              <Send className="h-3.5 w-3.5" />
              {sendingTicket ? "Enviando..." : "Enviar Chamado"}
            </Button>
          </form>

          <div className="space-y-3">
            <h2 className="font-bold text-sm">Meus Chamados Recentes</h2>
            {tickets.length === 0 ? (
              <div className="rounded-xl border bg-card p-6 text-center text-xs text-muted-foreground">
                Você ainda não abriu nenhum chamado de suporte.
              </div>
            ) : (
              tickets.map((t) => (
                <div key={t.id} className="rounded-xl border bg-card p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">{t.subject}</span>
                    <Badge variant={t.status === "resolvido" ? "default" : "secondary"}>
                      {t.status}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground">{t.description}</p>
                  {t.admin_reply && (
                    <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-2.5">
                      <strong className="text-emerald-500">Resposta do Suporte:</strong> {t.admin_reply}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ABA 4: Canal de Sugestões de Funcionalidades */}
      {activeTab === "sugestoes" && (
        <div className="grid gap-6 md:grid-cols-2">
          <form onSubmit={handleCreateFeature} className="rounded-xl border bg-card p-5 space-y-4">
            <h2 className="font-bold text-sm">Sugerir Nova Funcionalidade</h2>
            <p className="text-xs text-muted-foreground">
              Tem alguma ideia para deixar o NexaPDV ainda melhor para o seu negócio? Envie e vote nas ideias da comunidade.
            </p>

            <div className="space-y-1.5">
              <Label className="text-xs">Título da Ideia *</Label>
              <Input
                value={featureTitle}
                onChange={(e) => setFeatureTitle(e.target.value)}
                placeholder="Ex: Integração direta com balança Toledo Prix"
                required
                className="text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Como isso ajudaria no dia a dia? *</Label>
              <textarea
                value={featureDesc}
                onChange={(e) => setFeatureDesc(e.target.value)}
                rows={3}
                required
                placeholder="Explique brevemente como você gostaria que funcionasse..."
                className="w-full rounded-md border bg-background p-2.5 text-xs"
              />
            </div>

            <Button type="submit" size="sm" disabled={sendingFeature} className="w-full gap-2">
              <Sparkles className="h-3.5 w-3.5" />
              {sendingFeature ? "Publicando..." : "Publicar Sugestão"}
            </Button>
          </form>

          <div className="space-y-3">
            <h2 className="font-bold text-sm">Sugestões Mais Votadas</h2>
            {features.length === 0 ? (
              <div className="rounded-xl border bg-card p-6 text-center text-xs text-muted-foreground">
                Nenhuma sugestão cadastrada ainda. Seja o primeiro a sugerir!
              </div>
            ) : (
              features.map((feat) => (
                <div key={feat.id} className="rounded-xl border bg-card p-4 flex items-start justify-between gap-3 text-xs">
                  <div className="space-y-1">
                    <div className="font-bold">{feat.title}</div>
                    <p className="text-muted-foreground">{feat.description}</p>
                    <Badge variant="outline" className="text-[10px]">
                      {feat.status}
                    </Badge>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleVoteFeature(feat.id, feat.votes || 0)}
                    className="gap-1.5 shrink-0"
                  >
                    <ThumbsUp className="h-3.5 w-3.5 text-emerald-500" />
                    {feat.votes || 1}
                  </Button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ABA 5: Histórico de Atualizações (Changelog) */}
      {activeTab === "atualizacoes" && (
        <div className="space-y-3">
          {changelog.map((log) => (
            <div key={log.id} className="rounded-xl border bg-card p-4 space-y-1.5 text-xs">
              <div className="flex items-center gap-2">
                <Badge>{log.version}</Badge>
                <Badge variant="outline">{log.release_type}</Badge>
                <span className="font-bold text-sm">{log.title}</span>
              </div>
              <p className="text-muted-foreground leading-relaxed">{log.summary}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}