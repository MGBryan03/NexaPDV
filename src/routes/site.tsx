import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { fetchActiveSaasPlans } from "@/services/superadmin.service";
import {
  Check,
  MonitorDown,
  Play,
  ShieldCheck,
  Store,
  Zap,
  Sparkles,
  ShoppingCart,
  Trash2,
  Activity,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/site")({
  component: NexaCommercialSitePage,
});

interface CommercialPlan {
  code: string;
  name: string;
  priceLabel: string;
  priceSuffix: string;
  setupFeeLabel: string;
  badge?: string;
  idealFor: string;
  features: string[];
}

const COMMERCIAL_PLANS: CommercialPlan[] = [
  {
    code: "essencial",
    name: "NexaPDV Essencial",
    priceLabel: "R$ 100,00",
    priceSuffix: "/mês",
    setupFeeLabel: "Implantação: R$ 400,00",
    idealFor: "Ideal para pequenos bares, adegas e comércios de bairro.",
    features: [
      "1 terminal de caixa",
      "Frente de caixa completa",
      "Cadastro de produtos",
      "Controle de estoque básico",
      "Histórico de vendas",
      "Abertura e fechamento de caixa",
      "Comprovantes não fiscais",
      "Hospedagem e manutenção",
      "Atualizações de segurança",
      "Suporte básico",
    ],
  },
  {
    code: "pro",
    name: "NexaPDV Pro",
    priceLabel: "R$ 159,90",
    priceSuffix: "/mês",
    setupFeeLabel: "Implantação: R$ 700,00",
    badge: "Principal oferta",
    idealFor: "Ideal para estabelecimentos que precisam de maior controle operacional.",
    features: [
      "Tudo do plano Essencial",
      "Até 3 terminais de caixa",
      "Múltiplos operadores",
      "Cargos e permissões",
      "PDV 2.0",
      "Pagamentos divididos",
      "Estoque avançado",
      "Inventário de produtos",
      "Dashboard administrativo",
      "Relatórios avançados",
      "Personalização de comprovantes",
    ],
  },
  {
    code: "business",
    name: "NexaPDV Business",
    priceLabel: "R$ 229,90",
    priceSuffix: "/mês",
    setupFeeLabel: "Implantação: R$ 1.000,00",
    idealFor: "Ideal para empresas que desejam centralizar toda a gestão do estabelecimento.",
    features: [
      "Tudo do plano Pro",
      "Até 5 terminais de caixa",
      "Gestão financeira completa",
      "Contas a pagar e receber",
      "Controle de fiado",
      "Cadastro de fornecedores",
      "Gestão de compras",
      "CRM de clientes",
      "Programa de fidelidade",
      "Controle de lucratividade",
      "Módulo específico do segmento",
      "Suporte prioritário",
    ],
  },
  {
    code: "enterprise",
    name: "NexaPDV Enterprise",
    priceLabel: "R$ 349,90",
    priceSuffix: "/mês, a partir de",
    setupFeeLabel: "Implantação: a partir de R$ 1.800,00",
    idealFor: "Ideal para empresas maiores, com integrações personalizadas sob orçamento.",
    features: [
      "Tudo do plano Business",
      "Múltiplas filiais",
      "Terminais adicionais conforme contrato",
      "Modo offline em piloto acompanhado (homologação)",
      "Aplicativo desktop avançado",
      "Acesso à API",
      "Integração com e-commerce",
      "Sincronização de estoque",
      "Integrações comerciais",
      "Treinamento especializado",
      "Suporte prioritário com prazo contratual",
    ],
  },
];

const DEMO_CATALOG = [
  { id: "1", name: "Combo X-Burger + Refri", price: 32.9 },
  { id: "2", name: "Cerveja Lata 350ml", price: 6.5 },
  { id: "3", name: "Marmitex Executiva G", price: 24.0 },
  { id: "4", name: "Água Mineral 500ml", price: 4.0 },
];

function NexaCommercialSitePage() {
  const [demoCart, setDemoCart] = useState<
    { id: string; name: string; price: number; qty: number }[]
  >([{ id: "1", name: "Combo X-Burger + Refri", price: 32.9, qty: 1 }]);
  const [legalModal, setLegalModal] = useState<"terms" | "privacy" | null>(null);

  const { data: dbPlans } = useQuery({
    queryKey: ["public-saas-plans"],
    queryFn: fetchActiveSaasPlans,
    staleTime: 30_000,
  });

  const displayedPlans: CommercialPlan[] =
    dbPlans && dbPlans.length > 0
      ? dbPlans.map((p) => ({
          code: p.code,
          name: p.name,
          priceLabel: `R$ ${Number(p.monthly_price).toFixed(2).replace(".", ",")}`,
          priceSuffix: p.price_suffix || "/mês",
          setupFeeLabel:
            p.setup_fee_label ||
            `Implantação: R$ ${Number(p.setup_fee || 0)
              .toFixed(2)
              .replace(".", ",")}`,
          badge: p.badge_label || undefined,
          idealFor: p.ideal_for || "",
          features: p.features || [],
        }))
      : COMMERCIAL_PLANS;

  const demoTotal = demoCart.reduce((acc, item) => acc + item.price * item.qty, 0);

  function addDemoItem(item: { id: string; name: string; price: number }) {
    setDemoCart((prev) => {
      const found = prev.find((p) => p.id === item.id);
      if (found) return prev.map((p) => (p.id === item.id ? { ...p, qty: p.qty + 1 } : p));
      return [...prev, { ...item, qty: 1 }];
    });
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Barra Superior */}
      <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 font-bold text-lg">
            <Store className="h-6 w-6 text-emerald-500" />
            <span>NexaPDV</span>
          </div>

          <nav className="hidden lg:flex items-center gap-6 text-xs font-medium text-muted-foreground">
            <a href="#funcionalidades" className="hover:text-foreground">
              Funcionalidades
            </a>
            <a href="#demo" className="hover:text-foreground">
              Demonstração
            </a>
            <a href="#planos" className="hover:text-foreground">
              Planos & Preços
            </a>
            <a href="#comparativo" className="hover:text-foreground">
              Comparativo
            </a>
            <a href="#status" className="hover:text-foreground flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              Status: 100% Online
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <a href="/auth">
              <Button size="sm" variant="outline">
                Entrar no Sistema
              </Button>
            </a>
            <a href="/auth?mode=up" className="hidden sm:block">
              <Button size="sm">Cadastrar Empresa</Button>
            </a>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 py-14 md:py-20 text-center space-y-6">
        <Badge variant="outline" className="border-emerald-500/40 text-emerald-500">
          Sistema Completo de PDV, Estoque, Financeiro & Gestão Comercial
        </Badge>
        <h1 className="text-3xl md:text-5xl font-extrabold tracking-tight max-w-3xl mx-auto">
          Venda rápido no balcão e controle toda a sua loja em um único sistema
        </h1>
        <p className="text-sm md:text-base text-muted-foreground max-w-2xl mx-auto">
          Do pequeno comércio de bairro às operações com múltiplos caixas e filiais. PDV ágil,
          controle de estoque, fiado, financeiro, CRM e aplicativo desktop para Windows.
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <a href="/auth?mode=up">
            <Button size="lg" className="gap-2">
              <Sparkles className="h-4 w-4" />
              Criar Conta da Minha Empresa
            </Button>
          </a>
          <a href="#demo">
            <Button size="lg" variant="outline" className="gap-2">
              <Play className="h-4 w-4" />
              Testar Demonstração Interativa
            </Button>
          </a>
          <Link to="/download">
            <Button size="lg" variant="secondary" className="gap-2">
              <MonitorDown className="h-4 w-4" />
              Baixar App Windows (.exe)
            </Button>
          </Link>
        </div>
      </section>
      {/* Funcionalidades Principais */}
      <section
        id="funcionalidades"
        className="max-w-7xl mx-auto px-4 py-10 grid gap-4 md:grid-cols-3"
      >
        <div className="rounded-xl border bg-card p-5 space-y-2">
          <Zap className="h-5 w-5 text-emerald-500" />
          <h3 className="font-bold text-sm">Frente de Caixa Ultra-Rápido</h3>
          <p className="text-xs text-muted-foreground">
            Atalhos de teclado, leitor HID, etiquetas de balança, venda suspensa, pagamentos
            divididos e impressão térmica 58mm/80mm (sujeito à homologação do hardware).
          </p>
        </div>
        <div className="rounded-xl border bg-card p-5 space-y-2">
          <ShieldCheck className="h-5 w-5 text-emerald-500" />
          <h3 className="font-bold text-sm">Estoque, Financeiro & Fiado</h3>
          <p className="text-xs text-muted-foreground">
            Controle de entradas, inventário, contas a pagar/receber, fluxo de caixa, lucratividade
            real e caderneta de fiado por cliente.
          </p>
        </div>
        <div className="rounded-xl border bg-card p-5 space-y-2">
          <Activity className="h-5 w-5 text-emerald-500" />
          <h3 className="font-bold text-sm">Multi-empresa & App Windows</h3>
          <p className="text-xs text-muted-foreground">
            Acesse pelo navegador ou instale o executável nativo no Windows, com operação
            acompanhada em piloto conforme homologação.
          </p>
        </div>
      </section>

      {/* Demonstração Interativa do PDV */}
      <section id="demo" className="max-w-5xl mx-auto px-4 py-12">
        <div className="rounded-2xl border bg-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
            <div>
              <h2 className="text-lg font-bold flex items-center gap-2">
                <ShoppingCart className="h-5 w-5 text-emerald-500" />
                Demonstração Interativa — Simulador de Caixa NexaPDV
              </h2>
              <p className="text-xs text-muted-foreground">
                Clique nos produtos abaixo para simular uma venda instantânea no balcão.
              </p>
            </div>
            <Badge variant="outline">Modo Demonstração</Badge>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-muted-foreground">Catálogo Rápido</div>
              <div className="grid grid-cols-2 gap-2">
                {DEMO_CATALOG.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => addDemoItem(item)}
                    className="rounded-lg border p-3 text-left hover:border-emerald-500 transition text-xs space-y-1 bg-background"
                  >
                    <div className="font-semibold">{item.name}</div>
                    <div className="text-emerald-500 font-bold">
                      R$ {item.price.toFixed(2).replace(".", ",")}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border bg-background p-4 flex flex-col justify-between space-y-3 text-xs">
              <div className="space-y-2">
                <div className="font-semibold flex items-center justify-between">
                  <span>Cupom da Venda</span>
                  {demoCart.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setDemoCart([])}
                      className="text-destructive flex items-center gap-1 hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Limpar
                    </button>
                  )}
                </div>

                {demoCart.length === 0 ? (
                  <div className="text-muted-foreground py-6 text-center">
                    Clique em um produto ao lado para iniciar a venda.
                  </div>
                ) : (
                  <div className="divide-y max-h-36 overflow-y-auto">
                    {demoCart.map((c) => (
                      <div key={c.id} className="py-1.5 flex items-center justify-between">
                        <span>
                          {c.qty}x {c.name}
                        </span>
                        <strong>R$ {(c.price * c.qty).toFixed(2).replace(".", ",")}</strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border-t pt-3 flex items-center justify-between">
                <div>
                  <div className="text-muted-foreground">Total a Pagar</div>
                  <div className="text-xl font-extrabold text-emerald-500">
                    R$ {demoTotal.toFixed(2).replace(".", ",")}
                  </div>
                </div>
                <Button
                  size="sm"
                  disabled={demoCart.length === 0}
                  onClick={() => {
                    toast.success(
                      `Venda demo de R$ ${demoTotal.toFixed(2).replace(".", ",")} finalizada em menos de 1 segundo!`,
                    );
                    setDemoCart([]);
                  }}
                >
                  Finalizar Venda (PIX / Dinheiro)
                </Button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Cards dos 4 Planos (Idênticos às 5 imagens) */}
      <section id="planos" className="max-w-7xl mx-auto px-4 py-12 space-y-6">
        <div className="text-center space-y-2">
          <h2 className="text-2xl md:text-3xl font-bold">Planos e Preços Transparentes</h2>
          <p className="text-xs md:text-sm text-muted-foreground">
            Escolha o plano ideal para o tamanho da sua operação e evolua quando precisar.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {displayedPlans.map((plan) => (
            <div
              key={plan.code}
              className={`rounded-2xl border bg-card p-5 flex flex-col justify-between ${
                plan.badge ? "border-emerald-500 ring-1 ring-emerald-500/40" : ""
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-bold">{plan.name}</h3>
                  {plan.badge && <Badge variant="secondary">{plan.badge}</Badge>}
                </div>

                <div className="mt-3">
                  <span className="text-3xl font-extrabold text-emerald-600 dark:text-emerald-400">
                    {plan.priceLabel}
                  </span>
                  <span className="text-xs text-muted-foreground ml-1">{plan.priceSuffix}</span>
                  <div className="text-xs font-medium mt-1">{plan.setupFeeLabel}</div>
                </div>

                <hr className="my-4 border-border" />

                <ul className="space-y-2 text-xs">
                  {plan.features.map((feat, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <Check className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                <p className="text-[11px] text-muted-foreground mt-4">{plan.idealFor}</p>
              </div>

              <a href="/auth?mode=up" className="mt-6 block">
                <Button className="w-full" size="sm" variant={plan.badge ? "default" : "outline"}>
                  Contratar {plan.name.replace("NexaPDV ", "")}
                </Button>
              </a>
            </div>
          ))}
        </div>
      </section>
      {/* Tabela Comparativa dos Planos (Idêntica à 5ª imagem) */}
      <section id="comparativo" className="max-w-6xl mx-auto px-4 py-12 space-y-4">
        <h2 className="text-2xl font-bold">Comparativo dos planos</h2>

        <div className="rounded-xl border bg-card overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b text-left">
                <th className="p-3.5 font-semibold">Funcionalidade</th>
                <th className="p-3.5 text-center font-semibold">Essencial</th>
                <th className="p-3.5 text-center font-semibold">Pro</th>
                <th className="p-3.5 text-center font-semibold">Business</th>
                <th className="p-3.5 text-center font-semibold">Enterprise</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {[
                { label: "PDV", values: [true, true, true, true] },
                { label: "Estoque básico", values: [true, true, true, true] },
                { label: "Controle de caixa", values: [true, true, true, true] },
                { label: "Estoque avançado", values: [false, true, true, true] },
                { label: "Múltiplos caixas", values: [false, true, true, true] },
                { label: "Permissões avançadas", values: [false, true, true, true] },
                { label: "Dashboard", values: [false, true, true, true] },
                { label: "Relatórios avançados", values: [false, true, true, true] },
                { label: "CRM", values: [false, false, true, true] },
                { label: "Fornecedores", values: [false, false, true, true] },
                { label: "Financeiro", values: [false, false, true, true] },
                { label: "Fidelização", values: [false, false, true, true] },
                { label: "Offline", values: [false, false, false, true] },
                { label: "API", values: [false, false, false, true] },
                { label: "E-commerce integrado", values: [false, false, false, true] },
                { label: "Múltiplas filiais", values: [false, false, false, true] },
              ].map((row) => (
                <tr key={row.label} className="hover:bg-muted/30">
                  <td className="p-3.5 font-medium">{row.label}</td>
                  {row.values.map((has, idx) => (
                    <td key={idx} className="p-3.5 text-center">
                      {has ? (
                        <Check className="h-4 w-4 text-emerald-500 mx-auto" />
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="font-semibold bg-muted/20">
                <td className="p-3.5">Implantação</td>
                <td className="p-3.5 text-center">R$ 400</td>
                <td className="p-3.5 text-center">R$ 700</td>
                <td className="p-3.5 text-center">R$ 1.000</td>
                <td className="p-3.5 text-center">R$ 1.800+</td>
              </tr>
              <tr className="font-bold bg-muted/20">
                <td className="p-3.5">Mensalidade</td>
                <td className="p-3.5 text-center">R$ 100</td>
                <td className="p-3.5 text-center">R$ 159,90</td>
                <td className="p-3.5 text-center">R$ 229,90</td>
                <td className="p-3.5 text-center">R$ 349,90+</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Página de Status do Serviço */}
      <section id="beneficios" className="max-w-6xl mx-auto px-4 py-10 space-y-6">
        <div className="text-center space-y-2">
          <Badge variant="outline">Solu??o Completa para o Com?rcio</Badge>
          <h2 className="text-2xl font-bold">
            Benef?cios pr?ticos para o dia a dia do seu estabelecimento
          </h2>
          <p className="text-xs text-muted-foreground max-w-2xl mx-auto">
            Valores apresentados como refer?ncia preliminar. M?dulos como emiss?o fiscal
            (NFC-e/NF-e), pagamentos autom?ticos e e-commerce White Label s?o disponibilizados
            somente ap?s homologa??o.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          {[
            { area: "PDV", benefit: "Agilidade no atendimento e fechamento de caixa sem filas." },
            {
              area: "Estoque",
              benefit: "Controle de mercadorias, entradas, sa?das e alertas de reposi??o.",
            },
            {
              area: "Financeiro",
              benefit: "Visibilidade clara sobre receitas, despesas e contas a pagar/receber.",
            },
            {
              area: "Compras",
              benefit: "Controle de fornecedores e entrada organizada de mercadorias.",
            },
            {
              area: "CRM",
              benefit: "Relacionamento com clientes, hist?rico de compras e credi?rio.",
            },
            {
              area: "Relat?rios",
              benefit: "Informa??es consolidadas para tomada de decis?o segura.",
            },
            {
              area: "E-commerce",
              benefit: "Vendas pela internet (m?dulo em homologa??o / sob consulta).",
            },
            {
              area: "Integra??es",
              benefit: "Redu??o de trabalho manual com importa??o validada e pedidos externos.",
            },
            {
              area: "Offline homologado",
              benefit: "Continuidade operacional dentro dos limites autorizados.",
            },
          ].map((item) => (
            <div key={item.area} className="rounded-xl border bg-card p-4 space-y-1">
              <div className="font-bold text-sm text-primary">{item.area}</div>
              <p className="text-muted-foreground">{item.benefit}</p>
            </div>
          ))}
        </div>

        <div
          id="contato-comercial"
          className="rounded-xl border bg-card p-5 grid gap-4 md:grid-cols-2 text-xs"
        >
          <div className="space-y-2">
            <h3 className="font-bold text-sm">Atendimento, Demonstra??o e Or?amento</h3>
            <p className="text-muted-foreground">
              Solicite uma apresenta??o guiada no ambiente demonstrativo (dados simulados) ou pe?a
              um or?amento personalizado conforme a quantidade de caixas e usu?rios da sua loja.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Link to="/auth">
                <Button size="sm">Acessar Demonstra??o / Entrar</Button>
              </Link>
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  toast.info(
                    "Entre em contato pelo canal comercial oficial para solicitar seu or?amento.",
                  )
                }
              >
                Solicitar Or?amento
              </Button>
            </div>
          </div>
          <div className="space-y-1.5 border-t md:border-t-0 md:border-l pt-3 md:pt-0 md:pl-5">
            <h3 className="font-bold text-sm">Pol?tica de Suporte T?cnico</h3>
            <p className="text-muted-foreground">
              ? Atendimento padr?o: Segunda a sexta, das 08h ?s 18h (Bras?lia).
            </p>
            <p className="text-muted-foreground">
              ? Plant?o cr?tico (caixa parado - P1): S?bados, das 08h ?s 14h.
            </p>
            <p className="text-muted-foreground">
              ? Canais: Central de Chamados no sistema e WhatsApp comercial.
            </p>
          </div>
        </div>
      </section>

      <section id="status" className="max-w-5xl mx-auto px-4 py-8">
        <div className="rounded-xl border bg-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-sm">Status dos Serviços NexaPDV</h3>
            <Badge className="bg-emerald-500/15 text-emerald-500 border-emerald-500/30">
              Infraestrutura Monitorada ? Suporte Seg-Sex 08h-18h
            </Badge>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-4 text-xs">
            {[
              { name: "API & Autenticação", status: "Online", online: true },
              { name: "Frente de Caixa Web", status: "Online", online: true },
              { name: "Banco de Dados & Backup", status: "Online", online: true },
              { name: "Emissão Fiscal (NFC-e / NF-e)", status: "Em homologação", online: false },
            ].map((srv) => (
              <div
                key={srv.name}
                className="rounded-lg border p-2.5 flex items-center justify-between"
              >
                <span>{srv.name}</span>
                <span
                  className={
                    srv.online ? "text-emerald-500 font-semibold" : "text-amber-500 font-semibold"
                  }
                >
                  {srv.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Rodapé com Termos de Uso e Política de Privacidade */}
      <footer className="border-t mt-12 py-8 text-xs text-muted-foreground">
        <div className="max-w-7xl mx-auto px-4 flex flex-wrap items-center justify-between gap-4">
          <div>© {new Date().getFullYear()} NexaPDV Tecnologia. Todos os direitos reservados.</div>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setLegalModal("terms")}
              className="hover:text-foreground underline"
            >
              Termos de Uso
            </button>
            <button
              type="button"
              onClick={() => setLegalModal("privacy")}
              className="hover:text-foreground underline"
            >
              Política de Privacidade (LGPD)
            </button>
            <Link to="/auth" className="hover:text-foreground underline">
              Área do Cliente
            </Link>
          </div>
        </div>
      </footer>

      {/* Modal de Termos de Uso / Política de Privacidade */}
      {legalModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-xl border bg-card p-6 space-y-4 max-h-[80vh] overflow-y-auto text-xs">
            <div className="flex items-center justify-between border-b pb-3">
              <h3 className="text-base font-bold">
                {legalModal === "terms"
                  ? "Termos de Uso — NexaPDV SaaS"
                  : "Política de Privacidade e Proteção de Dados (LGPD)"}
              </h3>
              <Button size="sm" variant="ghost" onClick={() => setLegalModal(null)}>
                Fechar
              </Button>
            </div>

            {legalModal === "terms" ? (
              <div className="space-y-3 text-muted-foreground leading-relaxed">
                <p>
                  <strong className="text-foreground">1. Objeto:</strong> O NexaPDV concede licença
                  de uso não exclusiva e intransferível do software de gestão comercial e frente de
                  caixa conforme o plano contratado (Essencial, Pro, Business ou Enterprise).
                </p>
                <p>
                  <strong className="text-foreground">2. Assinatura e Implantação:</strong> A taxa
                  de implantação cobre a liberação do ambiente, configuração inicial e
                  parametrização básica. As mensalidades são pré-pagas e renovadas conforme a
                  periodicidade escolhida.
                </p>
                <p>
                  <strong className="text-foreground">3. Responsabilidade Fiscal:</strong> O cliente
                  é responsável pela guarda do certificado digital A1, preenchimento correto de
                  NCM/CFOP/CSOSN e conferência das obrigações tributárias junto à sua contabilidade.
                </p>
                <p>
                  <strong className="text-foreground">4. Disponibilidade e Suporte:</strong> O
                  NexaPDV mantém rotina automatizada de backup diário e canais de atendimento
                  conforme o nível de SLA do plano contratado.
                </p>
              </div>
            ) : (
              <div className="space-y-3 text-muted-foreground leading-relaxed">
                <p>
                  <strong className="text-foreground">1. Controlador e Operador:</strong> Os dados
                  operacionais de vendas, clientes e estoque inseridos no NexaPDV pertencem
                  exclusivamente à empresa contratante, atuando o NexaPDV como operador tecnológico
                  nos termos da Lei nº 13.709/2018 (LGPD).
                </p>
                <p>
                  <strong className="text-foreground">2. Coleta e Finalidade:</strong> Coletamos
                  apenas dados necessários para autenticação, faturamento da assinatura, emissão
                  fiscal e suporte técnico.
                </p>
                <p>
                  <strong className="text-foreground">3. Segurança e Isolamento:</strong> Cada
                  empresa opera em ambiente lógico isolado com controle de permissões por cargo,
                  criptografia em trânsito (HTTPS/TLS) e trilha de auditoria.
                </p>
                <p>
                  <strong className="text-foreground">4. Direitos do Titular:</strong> O
                  administrador da empresa pode exportar seus dados cadastrais e financeiros a
                  qualquer momento pelo painel do sistema.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
