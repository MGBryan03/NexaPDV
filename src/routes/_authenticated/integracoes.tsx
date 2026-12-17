import { useState } from "react";
import { FeatureGate } from "@/components/FeatureGate";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "qrcode";
import {
  Plug,
  Key,
  Webhook,
  ShoppingBag,
  QrCode,
  Scale,
  BookOpen,
  Copy,
  Check,
  Plus,
  Trash2,
  RefreshCw,
  Send,
  DollarSign,
  MessageSquare,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { supabase, getCurrentCompanyId } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  listApiKeys,
  createApiKey,
  revokeApiKey,
  listWebhookEndpoints,
  createWebhookEndpoint,
  toggleWebhookEndpoint,
  enqueueOutboxTestEvent,
  getOutboxQueueHealth,
  listOutboxRecentEvents,
  reprocessOutboxEvent,
  listIntegrationConnections,
  saveIntegrationConnection,
  type IntegrationConnectionRecord,
} from "@/services/integrations.service";
import { createStaticPixCharge, type StaticPixCharge } from "@/services/pix-static.service";
import {
  getHardwareProfile,
  saveHardwareProfile,
  parseScaleBarcode,
  triggerCashDrawerPulse,
  type HardwareProfile,
} from "@/services/peripherals.service";
import { toast } from "sonner";
import { brl, enumLabel, formatPhoneBR, plural } from "@/utils/format";
import { usePermissions } from "@/hooks/usePermissions";

const EVENT_LABELS: Record<string, string> = {
  "sale.created": "Venda criada",
  "sale.cancelled": "Venda cancelada",
  "sale.returned": "Venda devolvida",
  "sale.refunded": "Venda estornada",
  "stock.updated": "Estoque atualizado",
  "order.created": "Pedido criado",
  "order.updated": "Pedido atualizado",
  "order.cancelled": "Pedido cancelado",
  "order.payment_confirmed": "Pagamento do pedido confirmado",
  "product.created": "Produto criado",
  "product.updated": "Produto atualizado",
  "product.channel_disabled": "Produto desativado no canal",
  "price.updated": "Preço atualizado",
  "webhook.test": "Teste de webhook",
};

export const Route = createFileRoute("/_authenticated/integracoes")({
  head: () => ({ meta: [{ title: "Integrações & API — NexaPDV" }] }),
  component: () => (
    <FeatureGate module="nexa_connect">
      <IntegracoesApiPage />
    </FeatureGate>
  ),
});

type TabId = "connectors" | "apikeys" | "webhooks" | "pix" | "hardware" | "docs";

function IntegracoesApiPage() {
  const { licenseCanWrite } = usePermissions();
  const { data: company } = useQuery({
    queryKey: ["current-company-integracoes"],
    queryFn: async () => {
      const id = await getCurrentCompanyId();
      if (!id) return null;
      const { data } = await supabase
        .from("companies")
        .select("id, name")
        .eq("id", id)
        .maybeSingle();
      return data;
    },
  });
  const companyId = company?.id || "";
  const qc = useQueryClient();

  const [tab, setTab] = useState<TabId>("connectors");
  const [copiedText, setCopiedText] = useState<string | null>(null);

  // API Keys state
  const [newKeyName, setNewKeyName] = useState("");
  const [generatedRawKey, setGeneratedRawKey] = useState<string | null>(null);
  const [creatingKey, setCreatingKey] = useState(false);

  // Webhooks state
  const [whName, setWhName] = useState("");
  const [whUrl, setWhUrl] = useState("");
  const [creatingWh, setCreatingWh] = useState(false);
  const [generatedWhSecret, setGeneratedWhSecret] = useState<string | null>(null);
  const [testingWh, setTestingWh] = useState(false);
  const [reprocessingId, setReprocessingId] = useState<string | null>(null);

  // E-commerce Próprio & Comercial Connectors state
  const [matosUrl, setMatosUrl] = useState("");
  const [matosToken, setMatosToken] = useState("");
  const [erpProvider, setErpProvider] = useState("Bling / Tiny ERP");
  const [erpToken, setErpToken] = useState("");
  const [whatsPhone, setWhatsPhone] = useState("");
  const [deliveryHubUrl, setDeliveryHubUrl] = useState("");

  // Pix Estático (teste) state
  const [pixKeyTest, setPixKeyTest] = useState("");
  const [pixAmountTest, setPixAmountTest] = useState("15.00");
  const [activePixTest, setActivePixTest] = useState<StaticPixCharge | null>(null);
  const [pixQrDataUrl, setPixQrDataUrl] = useState<string>("");

  // Balança & Gaveta state
  const [scaleSampleBarcode, setScaleSampleBarcode] = useState("2001200045005");
  const [hwDraft, setHwDraft] = useState<HardwareProfile | null>(null);

  const { data: apiKeys = [] } = useQuery({
    queryKey: ["api-keys", companyId],
    queryFn: () => listApiKeys(companyId),
    enabled: Boolean(companyId),
  });

  const { data: webhooks = [] } = useQuery({
    queryKey: ["webhook-endpoints", companyId],
    queryFn: () => listWebhookEndpoints(companyId),
    enabled: Boolean(companyId),
  });

  const { data: outboxHealth } = useQuery({
    queryKey: ["outbox-health", companyId],
    queryFn: () => getOutboxQueueHealth(),
    enabled: Boolean(companyId) && tab === "webhooks",
    refetchInterval: tab === "webhooks" ? 30_000 : false,
  });

  const { data: outboxEvents = [] } = useQuery({
    queryKey: ["outbox-events", companyId],
    queryFn: () => listOutboxRecentEvents(30),
    enabled: Boolean(companyId) && tab === "webhooks",
    refetchInterval: tab === "webhooks" ? 30_000 : false,
  });

  const { data: connections = [] } = useQuery({
    queryKey: ["integration-connections", companyId],
    queryFn: async () => {
      const list = await listIntegrationConnections(companyId);
      const ecom = list.find((c) => c.provider === "ecommerce_generic");
      if (ecom?.config?.store_url) setMatosUrl(ecom.config.store_url);
      if (ecom?.config?.webhook_secret) setMatosToken(ecom.config.webhook_secret);
      const erp = list.find((c) => c.provider === "erp_bling_tiny");
      if (erp?.config?.erp_name) setErpProvider(erp.config.erp_name);
      if (erp?.config?.api_token) setErpToken(erp.config.api_token);
      const wa = list.find((c) => c.provider === "whatsapp_business");
      if (wa?.config?.phone) setWhatsPhone(wa.config.phone);
      const deliv = list.find((c) => c.provider === "delivery_hub");
      if (deliv?.config?.webhook_url) setDeliveryHubUrl(deliv.config.webhook_url);
      return list;
    },
    enabled: Boolean(companyId),
  });

  const { data: hwProfile } = useQuery({
    queryKey: ["hardware-profile", companyId],
    queryFn: async () => {
      const p = await getHardwareProfile(companyId);
      setHwDraft(p);
      return p;
    },
    enabled: Boolean(companyId),
  });

  const currentHw = hwDraft || hwProfile;

  function copyValue(label: string, val: string) {
    navigator.clipboard.writeText(val);
    setCopiedText(label);
    toast.success(`${label} copiado!`);
    setTimeout(() => setCopiedText(null), 2000);
  }

  async function handleGenerateKey() {
    if (!companyId) return;
    setCreatingKey(true);
    try {
      const { rawKey } = await createApiKey(companyId, newKeyName || "Integração Comercial", [
        "products:read",
        "stock:write",
        "orders:write",
        "sales:read",
      ]);
      setGeneratedRawKey(rawKey);
      setNewKeyName("");
      qc.invalidateQueries({ queryKey: ["api-keys", companyId] });
      toast.success("Chave de API gerada! Copie agora antes de fechar.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar chave.");
    } finally {
      setCreatingKey(false);
    }
  }

  async function handleAddWebhook() {
    if (!companyId || !whUrl.trim()) {
      toast.error("Informe a URL do endpoint de webhook.");
      return;
    }
    setCreatingWh(true);
    try {
      const created = await createWebhookEndpoint({
        name: whName || "Webhook Externo",
        url: whUrl,
        events: [
          "sale.created",
          "sale.cancelled",
          "sale.returned",
          "sale.refunded",
          "stock.updated",
          "order.created",
          "order.updated",
          "order.cancelled",
          "order.payment_confirmed",
          "product.created",
          "product.updated",
          "product.channel_disabled",
          "price.updated",
          "webhook.test",
        ],
      });
      setGeneratedWhSecret(created.secret);
      setWhName("");
      setWhUrl("");
      qc.invalidateQueries({ queryKey: ["webhook-endpoints", companyId] });
      toast.success("Webhook registrado! Copie o segredo agora: ele não será exibido de novo.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao criar webhook.");
    } finally {
      setCreatingWh(false);
    }
  }

  async function handleTestWebhook() {
    setTestingWh(true);
    try {
      const result = await enqueueOutboxTestEvent();
      qc.invalidateQueries({ queryKey: ["outbox-health", companyId] });
      qc.invalidateQueries({ queryKey: ["outbox-events", companyId] });
      toast.success(
        result.status === "no_subscriber"
          ? "Evento de teste enfileirado, mas nenhum endpoint ativo assina webhook.test."
          : "Evento de teste enfileirado: o processador entrega assinado e o resultado aparece na fila abaixo.",
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao enfileirar teste.");
    } finally {
      setTestingWh(false);
    }
  }

  async function handleReprocessEvent(eventId: string) {
    setReprocessingId(eventId);
    try {
      const result = await reprocessOutboxEvent(eventId);
      qc.invalidateQueries({ queryKey: ["outbox-health", companyId] });
      qc.invalidateQueries({ queryKey: ["outbox-events", companyId] });
      toast.success(
        result.status === "no_subscriber"
          ? "Evento continua sem destinatário: cadastre/ative um endpoint assinante e reprocesse."
          : "Evento reenfileirado para quem ainda não confirmou.",
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao reprocessar evento.");
    } finally {
      setReprocessingId(null);
    }
  }

  async function handleSaveConnector(conn: Omit<IntegrationConnectionRecord, "company_id">) {
    if (!licenseCanWrite) return void toast.error("Licença em modo consulta: escrita bloqueada.");
    if (!companyId) return;
    try {
      await saveIntegrationConnection({ company_id: companyId, ...conn });
      qc.invalidateQueries({ queryKey: ["integration-connections", companyId] });
      toast.success(`Integração "${conn.display_name}" salva!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao salvar conexão.");
    }
  }

  async function handleGenerateTestPix() {
    if (!companyId || !pixKeyTest.trim()) {
      toast.error("Informe uma chave Pix da loja para testar.");
      return;
    }
    try {
      const charge = await createStaticPixCharge({
        companyId,
        pixKey: pixKeyTest,
        merchantName: company?.name || "NEXAPDV",
        amount: parseFloat(pixAmountTest) || 15,
      });
      const qrUrl = await QRCode.toDataURL(charge.copy_paste, { width: 220, margin: 1 });
      setPixQrDataUrl(qrUrl);
      setActivePixTest(charge);
      toast.success("Cobrança Pix estática gerada (aguardando confirmação manual)!");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao gerar Pix.");
    }
  }
  const scalePreview = parseScaleBarcode(
    scaleSampleBarcode,
    currentHw?.scale_barcode_mode || "weight",
  );

  const apiBaseUrl = `${import.meta.env.VITE_SUPABASE_URL || "https://supabase.co"}/functions/v1/nexapdv-api`;

  const TABS: Array<{ id: TabId; label: string; icon: LucideIcon }> = [
    { id: "connectors", label: "Canais & E-commerce", icon: ShoppingBag },
    { id: "apikeys", label: "Chaves de API", icon: Key },
    { id: "webhooks", label: "Webhooks", icon: Webhook },
    { id: "pix", label: "Pix Estático", icon: QrCode },
    { id: "hardware", label: "Balança & Gaveta", icon: Scale },
    { id: "docs", label: "Documentação API", icon: BookOpen },
  ];

  return (
    <div className="space-y-6 p-4 md:p-6 max-w-6xl mx-auto">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Plug className="h-6 w-6 text-primary" />
            <h1 className="text-2xl font-bold tracking-tight">Integrações Comerciais & API</h1>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Conecte sua loja virtual, ERPs, gateways Pix, WhatsApp Business, plataformas de delivery
            e periféricos do caixa com isolamento total por estabelecimento.
          </p>
        </div>
        <Badge variant="outline" className="font-mono text-xs">
          API v1 Ativa
        </Badge>
      </div>

      {/* Navegação por Abas */}
      <div className="flex flex-wrap gap-2 border-b pb-3">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <Button
              key={t.id}
              type="button"
              size="sm"
              variant={active ? "default" : "outline"}
              onClick={() => setTab(t.id)}
              className="gap-1.5"
            >
              <Icon className="h-4 w-4" />
              {t.label}
            </Button>
          );
        })}
      </div>

      {/* ABA 1: CANAIS COMERCIAIS (E-COMMERCE, ERP, WHATSAPP, DELIVERY) */}
      {tab === "connectors" && (
        <div className="grid gap-5 md:grid-cols-2">
          {/* E-commerce Próprio / Loja Virtual (White-label) */}
          <div className="rounded-2xl border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold">
                <ShoppingBag className="h-5 w-5 text-primary" />
                E-commerce Próprio / Loja Virtual
              </div>
              <Badge
                variant={
                  connections.find((c) => c.provider === "ecommerce_generic")?.active
                    ? "default"
                    : "secondary"
                }
              >
                {connections.find((c) => c.provider === "ecommerce_generic")?.active
                  ? "Conectado"
                  : "Opcional"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Sincronize catálogo, preços e saldo de estoque em tempo real entre este caixa e uma
              loja virtual exclusiva deste estabelecimento.
            </p>
            <div className="space-y-2">
              <Label className="text-xs">URL da Loja Virtual</Label>
              <Input
                value={matosUrl}
                type="url"
                autoComplete="off"
                onChange={(e) => setMatosUrl(e.target.value)}
                placeholder="https://sualojavirtual.com.br"
                className="h-9 text-xs"
              />
              <Label className="text-xs">Token / Segredo de Sincronização</Label>
              <Input
                type="password"
                autoComplete="off"
                value={matosToken}
                onChange={(e) => setMatosToken(e.target.value)}
                placeholder="Token exclusivo desta loja"
                className="h-9 text-xs"
              />
            </div>
            <Button
              size="sm"
              disabled={!licenseCanWrite}
              onClick={() =>
                handleSaveConnector({
                  provider: "ecommerce_generic",
                  category: "ecommerce",
                  display_name: "E-commerce Próprio / Loja Virtual",
                  config: { store_url: matosUrl, webhook_secret: matosToken },
                  active: Boolean(matosUrl.trim()),
                })
              }
            >
              Salvar Conexão E-commerce
            </Button>
          </div>

          {/* Integração com Sistemas ERP */}
          <div className="rounded-2xl border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold">
                <RefreshCw className="h-5 w-5 text-primary" />
                Sistemas ERP (Bling, Tiny, Omie)
              </div>
              <Badge
                variant={
                  connections.find((c) => c.provider === "erp_bling_tiny")?.active
                    ? "default"
                    : "secondary"
                }
              >
                {connections.find((c) => c.provider === "erp_bling_tiny")?.active
                  ? "Ativo"
                  : "Inativo"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Exporte vendas concluídas e importe atualizações cadastrais e de estoque
              automaticamente.
            </p>
            <div className="space-y-2">
              <Label className="text-xs">Plataforma ERP</Label>
              <Input
                value={erpProvider}
                onChange={(e) => setErpProvider(e.target.value)}
                placeholder="Ex: Bling ERP, Tiny ERP"
                className="h-9 text-xs"
              />
              <Label className="text-xs">API Token do ERP</Label>
              <Input
                type="password"
                autoComplete="off"
                value={erpToken}
                onChange={(e) => setErpToken(e.target.value)}
                placeholder="Cole o token gerado no painel do ERP"
                className="h-9 text-xs"
              />
            </div>
            <Button
              size="sm"
              disabled={!licenseCanWrite}
              onClick={() =>
                handleSaveConnector({
                  provider: "erp_bling_tiny",
                  category: "erp",
                  display_name: erpProvider || "ERP Externo",
                  config: { erp_name: erpProvider, api_token: erpToken },
                  active: Boolean(erpToken.trim()),
                })
              }
            >
              Salvar Integração ERP
            </Button>
          </div>

          {/* WhatsApp Business */}
          <div className="rounded-2xl border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold">
                <MessageSquare className="h-5 w-5 text-emerald-500" />
                WhatsApp Business
              </div>
              <Badge
                variant={
                  connections.find((c) => c.provider === "whatsapp_business")?.active
                    ? "default"
                    : "secondary"
                }
              >
                {connections.find((c) => c.provider === "whatsapp_business")?.active
                  ? "Ativo"
                  : "Inativo"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Envio rápido de comprovantes digitais, status de pedidos e cobranças Pix direto para o
              WhatsApp do cliente.
            </p>
            <div className="space-y-2">
              <Label className="text-xs">Número WhatsApp Comercial (com DDD)</Label>
              <Input
                value={formatPhoneBR(whatsPhone)}
                inputMode="tel"
                autoComplete="tel"
                onChange={(e) => setWhatsPhone(e.target.value.replace(/\D/g, ""))}
                placeholder="(11) 99999-8888"
                className="h-9 text-xs"
              />
            </div>
            <Button
              size="sm"
              disabled={!licenseCanWrite}
              onClick={() =>
                handleSaveConnector({
                  provider: "whatsapp_business",
                  category: "messaging",
                  display_name: "WhatsApp Business",
                  config: { phone: whatsPhone },
                  active: Boolean(whatsPhone.trim()),
                })
              }
            >
              Salvar WhatsApp
            </Button>
          </div>

          {/* Plataformas de Delivery */}
          <div className="rounded-2xl border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-bold">
                <Truck className="h-5 w-5 text-primary" />
                Plataformas de Delivery (iFood / Hub)
              </div>
              <Badge
                variant={
                  connections.find((c) => c.provider === "delivery_hub")?.active
                    ? "default"
                    : "secondary"
                }
              >
                {connections.find((c) => c.provider === "delivery_hub")?.active
                  ? "Ativo"
                  : "Inativo"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Receba pedidos externos via endpoint{" "}
              <code className="font-mono">POST /v1/orders</code> com baixa automática de estoque.
            </p>
            <div className="space-y-2">
              <Label className="text-xs">URL de Retorno de Status (Callback)</Label>
              <Input
                value={deliveryHubUrl}
                type="url"
                autoComplete="off"
                onChange={(e) => setDeliveryHubUrl(e.target.value)}
                placeholder="https://hub-delivery.com"
                className="h-9 text-xs"
              />
            </div>
            <Button
              size="sm"
              disabled={!licenseCanWrite}
              onClick={() =>
                handleSaveConnector({
                  provider: "delivery_hub",
                  category: "delivery",
                  display_name: "Hub de Delivery",
                  config: { webhook_url: deliveryHubUrl },
                  active: Boolean(deliveryHubUrl.trim()),
                })
              }
            >
              Salvar Configuração Delivery
            </Button>
          </div>
        </div>
      )}
      {/* ABA 2: CHAVES DE API OFICIAL */}
      {tab === "apikeys" && (
        <div className="rounded-2xl border bg-card p-5 space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-bold">Chaves de Acesso da API Oficial (x-api-key)</h2>
            <p className="text-xs text-muted-foreground">
              Cada chave dá acesso exclusivo apenas aos dados desta empresa. Nunca compartilhe sua
              chave privada.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Input
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              placeholder="Nome da integração (ex: Loja Virtual, ERP Bling)"
              className="max-w-sm h-9 text-xs"
            />
            <Button
              size="sm"
              disabled={creatingKey || !licenseCanWrite}
              onClick={handleGenerateKey}
              className="gap-1.5"
            >
              <Plus className="h-4 w-4" />
              Gerar Nova Chave
            </Button>
          </div>

          {generatedRawKey && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-2">
              <div className="text-xs font-bold text-emerald-500">
                Copie sua chave agora — por segurança, ela não será exibida novamente:
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 rounded bg-background px-3 py-2 font-mono text-xs break-all">
                  {generatedRawKey}
                </code>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => copyValue("Chave API", generatedRawKey)}
                >
                  {copiedText === "Chave API" ? (
                    <Check className="h-4 w-4" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </Button>
              </div>
            </div>
          )}

          <div className="divide-y rounded-xl border">
            {apiKeys.length === 0 ? (
              <div className="p-4 text-xs text-muted-foreground">
                Nenhuma chave de API criada ainda.
              </div>
            ) : (
              apiKeys.map((k) => (
                <div
                  key={k.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs"
                >
                  <div>
                    <div className="font-bold flex items-center gap-2">
                      {k.name}
                      <Badge variant={k.active ? "default" : "secondary"}>
                        {k.active ? "Ativa" : "Revogada"}
                      </Badge>
                    </div>
                    <div className="font-mono text-muted-foreground mt-0.5">{k.key_prefix}</div>
                  </div>
                  {k.active && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      onClick={async () => {
                        await revokeApiKey(k.id);
                        qc.invalidateQueries({ queryKey: ["api-keys", companyId] });
                        toast.success("Chave revogada.");
                      }}
                    >
                      <Trash2 className="h-4 w-4 mr-1" />
                      Revogar
                    </Button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
      {/* ABA 3: WEBHOOKS + FILA OUTBOX (38.12) */}
      {tab === "webhooks" && (
        <div className="space-y-5">
          <div className="rounded-2xl border bg-card p-5 space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-bold">
                Webhooks de Saída (Fila Outbox com Entrega Garantida)
              </h2>
              <p className="text-xs text-muted-foreground">
                Eventos <code className="font-mono">sale.created</code>,{" "}
                <code className="font-mono">sale.cancelled/returned/refunded</code>,{" "}
                <code className="font-mono">order.*</code>,{" "}
                <code className="font-mono">product.*</code>,{" "}
                <code className="font-mono">stock.updated</code> e{" "}
                <code className="font-mono">price.updated</code> são gravados na mesma transação da
                operação e entregues pelo processador automático, assinados com{" "}
                <code className="font-mono">X-Nexa-Signature</code> (HMAC-SHA256). O id do evento
                vai em <code className="font-mono">X-Nexa-Event-Id</code>/
                <code className="font-mono">Idempotency-Key</code> para o receptor deduplicar
                retries. Falha agenda nova tentativa com backoff; quem já confirmou nunca recebe de
                novo.
              </p>
            </div>

            <div className="grid gap-2 sm:grid-cols-3">
              <Input
                value={whName}
                onChange={(e) => setWhName(e.target.value)}
                placeholder="Nome (ex: Sync E-commerce)"
                className="h-9 text-xs"
              />
              <Input
                value={whUrl}
                onChange={(e) => setWhUrl(e.target.value)}
                placeholder="https://seu-sistema.com/webhooks/nexapdv"
                className="h-9 text-xs"
              />
              <Button
                size="sm"
                disabled={creatingWh || !licenseCanWrite}
                onClick={handleAddWebhook}
                className="gap-1.5"
              >
                <Plus className="h-4 w-4" />
                Cadastrar Webhook
              </Button>
            </div>

            {generatedWhSecret && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 space-y-2">
                <div className="text-xs font-bold text-emerald-500">
                  Copie o segredo HMAC agora — por segurança, ele não será exibido novamente:
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded bg-background px-3 py-2 font-mono text-xs break-all">
                    {generatedWhSecret}
                  </code>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => copyValue("Segredo do webhook", generatedWhSecret)}
                  >
                    {copiedText === "Segredo do webhook" ? (
                      <Check className="h-4 w-4" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </div>
            )}

            <div className="divide-y rounded-xl border">
              {webhooks.length === 0 ? (
                <div className="p-4 text-xs text-muted-foreground">
                  Nenhum endpoint de webhook cadastrado. Eventos gerados sem destinatário ficam
                  visíveis na fila abaixo como &quot;sem destinatário&quot; — nunca são marcados
                  como entregues.
                </div>
              ) : (
                webhooks.map((wh) => (
                  <div
                    key={wh.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="font-bold flex items-center gap-2">
                        {wh.name}
                        <Badge variant={wh.active ? "default" : "secondary"}>
                          {wh.active ? "Ativo" : "Pausado"}
                        </Badge>
                        {wh.failure_count > 0 && (
                          <Badge variant="destructive">
                            {plural(wh.failure_count, "falha seguida", "falhas seguidas")}
                          </Badge>
                        )}
                      </div>
                      <div className="font-mono text-muted-foreground">{wh.url}</div>
                      <div className="text-[11px] text-muted-foreground">
                        Eventos: {wh.events.join(", ")} · Segredo HMAC guardado no servidor (não
                        legível nesta tela)
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={testingWh || !licenseCanWrite}
                        onClick={handleTestWebhook}
                      >
                        <Send className="h-3.5 w-3.5 mr-1" />
                        Testar pela fila
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          await toggleWebhookEndpoint(wh.id, !wh.active);
                          qc.invalidateQueries({ queryKey: ["webhook-endpoints", companyId] });
                          qc.invalidateQueries({ queryKey: ["outbox-health", companyId] });
                        }}
                      >
                        {wh.active ? "Pausar" : "Ativar"}
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Monitoramento da fila */}
          <div className="rounded-2xl border bg-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold">Saúde da fila de entregas</h3>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  qc.invalidateQueries({ queryKey: ["outbox-health", companyId] });
                  qc.invalidateQueries({ queryKey: ["outbox-events", companyId] });
                }}
              >
                <RefreshCw className="h-3.5 w-3.5 mr-1" />
                Atualizar
              </Button>
            </div>
            {outboxHealth ? (
              <div className="grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-4 lg:grid-cols-7">
                {[
                  ["Pendentes", outboxHealth.events_by_status.pending ?? 0],
                  ["Processando", outboxHealth.events_by_status.processing ?? 0],
                  ["Aguardando nova tentativa", outboxHealth.events_by_status.failed ?? 0],
                  ["Falha permanente", outboxHealth.dead_letter_events],
                  ["Sem destinatário", outboxHealth.no_subscriber_events],
                  ["Entregues", outboxHealth.events_by_status.delivered ?? 0],
                  ["Endpoints ativos", outboxHealth.active_endpoints],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-xl border p-3">
                    <div className="text-lg font-bold">{value}</div>
                    <div className="text-[11px] text-muted-foreground">{label}</div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Carregando saúde da fila…</p>
            )}
            {outboxHealth?.oldest_pending_age_seconds != null && (
              <p className="text-[11px] text-muted-foreground">
                Evento aguardando há mais tempo:{" "}
                {Math.floor(outboxHealth.oldest_pending_age_seconds / 60)} min. Se esse número só
                cresce, o processador automático não está rodando (agendamento pendente de
                infraestrutura — ver documentação da Outbox).
              </p>
            )}

            <div className="divide-y rounded-xl border">
              {outboxEvents.length === 0 ? (
                <div className="p-4 text-xs text-muted-foreground">
                  Nenhum evento na fila ainda.
                </div>
              ) : (
                outboxEvents.map((ev) => (
                  <div key={ev.id} className="space-y-1.5 p-3.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold flex items-center gap-2">
                        <span>{EVENT_LABELS[ev.event_type] || enumLabel(ev.event_type)}</span>
                        <code className="font-mono text-[10px] text-muted-foreground">
                          {ev.event_type}
                        </code>
                        <Badge
                          variant={
                            ev.status === "delivered"
                              ? "default"
                              : ev.status === "dead_letter" || ev.status === "no_subscriber"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {ev.status === "delivered"
                            ? "Entregue"
                            : ev.status === "dead_letter"
                              ? "Falha permanente"
                              : ev.status === "no_subscriber"
                                ? "Sem destinatário"
                                : ev.status === "processing"
                                  ? "Processando"
                                  : ev.status === "failed"
                                    ? "Aguardando nova tentativa"
                                    : "Pendente"}
                        </Badge>
                        <span className="font-normal text-muted-foreground">
                          #{ev.event_sequence} · {new Date(ev.created_at).toLocaleString("pt-BR")}
                        </span>
                      </div>
                      {(ev.status === "dead_letter" ||
                        ev.status === "failed" ||
                        ev.status === "no_subscriber") && (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={reprocessingId === ev.id || !licenseCanWrite}
                          onClick={() => handleReprocessEvent(ev.id)}
                        >
                          Reprocessar
                        </Button>
                      )}
                    </div>
                    {ev.deliveries.length > 0 ? (
                      <ul className="space-y-0.5 text-[11px] text-muted-foreground">
                        {ev.deliveries.map((d) => (
                          <li key={d.delivery_id}>
                            {d.endpoint_name}: {enumLabel(d.status)} · tentativas {d.attempts}/
                            {d.max_attempts}
                            {d.last_response_status != null && ` · HTTP ${d.last_response_status}`}
                            {d.last_error && ` · ${d.last_error}`}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[11px] text-muted-foreground">
                        Nenhum endpoint assinante no momento da geração; o evento aguarda um
                        destinatário (reavaliação automática por 7 dias, depois reprocessamento
                        manual).
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ABA 4: PIX ESTÁTICO COM CONFIRMAÇÃO MANUAL */}
      {tab === "pix" && (
        <div className="rounded-2xl border bg-card p-5 space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-bold flex items-center gap-2">
              <DollarSign className="h-5 w-5 text-emerald-500" />
              Pix Estático com Confirmação Manual
            </h2>
            <p className="text-xs text-muted-foreground">
              Gera BR Code EMV local a partir da chave da loja e do valor (
              <code className="font-mono">txid</code> de referência). Não é cobrança dinâmica de
              provedor e não há confirmação automática: o operador confere o recebimento no banco e
              confirma manualmente na venda, registrado como confirmação manual — nunca como
              confirmado pelo provedor.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <Input
              value={pixKeyTest}
              onChange={(e) => setPixKeyTest(e.target.value)}
              placeholder="Chave Pix da loja (CNPJ, E-mail, Celular ou Aleatória)"
              className="h-9 text-xs"
            />
            <Input
              type="number"
              step="0.01"
              value={pixAmountTest}
              onChange={(e) => setPixAmountTest(e.target.value)}
              placeholder="Valor R$"
              className="h-9 text-xs"
            />
            <Button size="sm" disabled={!licenseCanWrite} onClick={handleGenerateTestPix}>
              Gerar Cobrança Pix Teste
            </Button>
          </div>

          {activePixTest && (
            <div className="rounded-xl border bg-muted/30 p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <div>
                  TXID: <code className="font-mono font-bold">{activePixTest.txid}</code>
                </div>
                <Badge variant={activePixTest.status === "paid" ? "default" : "secondary"}>
                  {activePixTest.status === "paid"
                    ? "CONFIRMADO PELO PROVEDOR"
                    : "COBRANÇA GERADA — AGUARDANDO CONFIRMAÇÃO MANUAL"}
                </Badge>
              </div>

              <div className="flex flex-col sm:flex-row items-center gap-4 pt-1">
                {pixQrDataUrl && (
                  <div className="rounded-xl bg-white p-2.5 shadow-sm shrink-0">
                    <img
                      src={pixQrDataUrl}
                      alt="QR Code Pix Estático"
                      className="h-40 w-40 object-contain"
                    />
                  </div>
                )}

                <div className="flex-1 w-full space-y-2">
                  <Label className="text-[11px]">Pix Copia e Cola (EMV Oficial):</Label>
                  <div className="flex gap-2">
                    <Input
                      readOnly
                      value={activePixTest.copy_paste}
                      className="font-mono text-[11px] h-8"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => copyValue("Pix Copia e Cola", activePixTest.copy_paste)}
                    >
                      Copiar
                    </Button>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Aponte a câmera do aplicativo do banco para ler o QR Code no valor exato de{" "}
                    <strong>{brl(activePixTest.amount || 0)}</strong>.
                  </p>
                </div>
              </div>

              {activePixTest.status !== "paid" && (
                <p className="text-[11px] text-muted-foreground">
                  Para registrar o recebimento, confira o valor no aplicativo do banco e confirme
                  manualmente no fechamento da venda. Não existe botão de confirmação bancária: só
                  um provedor integrado, via webhook assinado, pode marcar esta cobrança como paga.
                </p>
              )}
            </div>
          )}
        </div>
      )}
      {/* ABA 5: BALANÇAS E GAVETA DE DINHEIRO */}
      {tab === "hardware" && currentHw && (
        <div className="grid gap-5 md:grid-cols-2">
          {/* Balanças */}
          <div className="rounded-2xl border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="font-bold flex items-center gap-2">
                <Scale className="h-5 w-5 text-primary" />
                Integração com Balanças (Toledo / Filizola / Urano)
              </div>
              <input
                type="checkbox"
                checked={currentHw.scale_enabled}
                onChange={(e) => setHwDraft({ ...currentHw, scale_enabled: e.target.checked })}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2 text-xs">
              <div className="space-y-1">
                <Label className="text-xs">Protocolo Serial</Label>
                <select
                  className="w-full rounded-md border bg-background px-2.5 py-2 text-xs"
                  value={currentHw.scale_protocol}
                  onChange={(e) =>
                    setHwDraft({
                      ...currentHw,
                      scale_protocol: e.target.value as HardwareProfile["scale_protocol"],
                    })
                  }
                >
                  <option value="toledo_prix">Toledo Prix</option>
                  <option value="filizola">Filizola</option>
                  <option value="urano">Urano</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Etiqueta EAN-13 (Prefixo 2)</Label>
                <select
                  className="w-full rounded-md border bg-background px-2.5 py-2 text-xs"
                  value={currentHw.scale_barcode_mode}
                  onChange={(e) =>
                    setHwDraft({
                      ...currentHw,
                      scale_barcode_mode: e.target.value as HardwareProfile["scale_barcode_mode"],
                    })
                  }
                >
                  <option value="weight">Peso (2CCCCPPPPPPD)</option>
                  <option value="price">Valor Total (2CCCCVVVVVVD)</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5 rounded-xl bg-muted/40 p-3 text-xs">
              <Label className="text-[11px]">Simulador de Leitura de Etiqueta da Balança:</Label>
              <Input
                value={scaleSampleBarcode}
                onChange={(e) => setScaleSampleBarcode(e.target.value)}
                maxLength={13}
                className="h-8 font-mono text-xs"
              />
              {scalePreview.isScaleBarcode ? (
                <div className="text-emerald-500 font-medium">
                  Cód. Produto: <strong>{scalePreview.productCode}</strong> •{" "}
                  {scalePreview.weightKg !== undefined
                    ? `Peso: ${scalePreview.weightKg} kg`
                    : `Valor: ${brl(scalePreview.totalPrice ?? 0)}`}
                </div>
              ) : (
                <div className="text-muted-foreground">Digite 13 dígitos iniciando com 2.</div>
              )}
            </div>

            <Button
              size="sm"
              onClick={async () => {
                await saveHardwareProfile(currentHw);
                toast.success("Configuração da balança salva!");
              }}
            >
              Salvar Balança
            </Button>
          </div>

          {/* Gaveta de Dinheiro */}
          <div className="rounded-2xl border bg-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="font-bold">Gaveta de Dinheiro (Pulso RJ11 / ESC-POS)</div>
              <input
                type="checkbox"
                checked={currentHw.drawer_enabled}
                onChange={(e) => setHwDraft({ ...currentHw, drawer_enabled: e.target.checked })}
              />
            </div>

            <p className="text-xs text-muted-foreground">
              Aciona automaticamente a abertura da gaveta conectada à impressora térmica ao
              finalizar vendas em dinheiro ou sangria/suprimento.
            </p>

            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={currentHw.drawer_open_on_cash}
                onChange={(e) =>
                  setHwDraft({ ...currentHw, drawer_open_on_cash: e.target.checked })
                }
              />
              Abrir gaveta automaticamente em pagamentos em Dinheiro
            </label>

            <div className="flex flex-wrap gap-2 pt-2">
              <Button
                size="sm"
                onClick={async () => {
                  await saveHardwareProfile(currentHw);
                  toast.success("Configuração da gaveta salva!");
                }}
              >
                Salvar Gaveta
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  await triggerCashDrawerPulse();
                  toast.success("Pulso de abertura enviado para a gaveta!");
                }}
              >
                Testar Abertura Agora
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ABA 6: DOCUMENTAÇÃO TÉCNICA DA API */}
      {tab === "docs" && (
        <div className="rounded-2xl border bg-card p-5 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold">Documentação Técnica — NexaPDV REST API v1</h2>
            <Button size="sm" variant="outline" onClick={() => copyValue("Base URL", apiBaseUrl)}>
              Copiar Base URL
            </Button>
          </div>

          <div className="rounded-lg bg-muted p-3 font-mono text-[11px] break-all">
            Base URL: {apiBaseUrl}
            <br />
            Header obrigatório: x-api-key: nxp_live_sua_chave_aqui
          </div>

          <div className="space-y-3">
            <div className="rounded-xl border p-3.5 space-y-1">
              <div className="font-bold text-primary">GET /v1/products</div>
              <p className="text-muted-foreground">
                Lista o catálogo de produtos ativos, preços, SKU, código de barras e estoque atual
                para sincronização com loja virtual ou ERP.
              </p>
            </div>
            <div className="rounded-xl border p-3.5 space-y-1">
              <div className="font-bold text-primary">POST /v1/stock/sync</div>
              <p className="text-muted-foreground">
                Atualiza o saldo de estoque em lote pelo SKU ou ID. Body:{" "}
                <code className="font-mono">{`{"items":[{"sku":"BEB-001","stock":42}]}`}</code>
              </p>
            </div>
            <div className="rounded-xl border p-3.5 space-y-1">
              <div className="font-bold text-primary">POST /v1/orders</div>
              <p className="text-muted-foreground">
                Envia pedidos vindos de e-commerce ou plataformas de delivery para o caixa e realiza
                a baixa automática de estoque (<code className="font-mono">deduct_stock: true</code>
                ).
              </p>
            </div>
            <div className="rounded-xl border p-3.5 space-y-1">
              <div className="font-bold text-primary">GET /v1/sales?since=2026-01-01T00:00:00Z</div>
              <p className="text-muted-foreground">
                Consulta vendas concluídas no PDV para importação contábil ou fechamento em ERP
                externo.
              </p>
            </div>
            <div className="rounded-xl border p-3.5 space-y-1">
              <div className="font-bold text-emerald-500">POST /v1/webhooks/pix-confirm</div>
              <p className="text-muted-foreground">
                Callback público para o gateway bancário confirmar o pagamento de uma cobrança Pix
                dinâmica via <code className="font-mono">{`{"txid":"NXP..."}`}</code>.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
