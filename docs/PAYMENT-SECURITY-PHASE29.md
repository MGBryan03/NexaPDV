# Arquitetura de Segurança de Pagamentos, Pix Dinâmico & Conciliação — Fase 29 (NexaPDV v1.20.0)

## 1. Separação de Entidades Financeiras
- **Venda (`sales`) / Pedido (`omnichannel_orders`):** Documento comercial da operação presencial ou online.
- **Cobrança (`pix_charges`):** Intenção de pagamento gerada com `txid` único, expiração (`expires_at`) e `verified_by_provider = false` até confirmação válida. Gerar cobrança **nunca** equivale a pagamento confirmado.
- **Transação de Pagamento (`payment_transactions`):** Execução individual por modalidade (dinheiro, Pix, crédito, débito, crediário), com distinção explícita entre `capture_mode = 'manual'` e `capture_mode IN ('gateway_api', 'tef_pos')`.
- **Histórico de Estados (`payment_state_history`):** Registro imutável com hierarquia de estados (`pending` < `processing` < `expired`/`cancelled`/`failed` < `paid` < `partially_refunded` < `refunded`), bloqueando regressão por eventos antigos fora de ordem.
- **Estorno Financeiro (`payment_refunds`):** Operação separada do cancelamento comercial, exigindo autorização, chave de idempotência, trava contra valor acima do recebido (`gross_amount - refunded_amount`) e lançamento compensatório em `financial_entries`.
- **Conciliação (`payment_reconciliations`):** Cruzamento periódico por canal (`pos`, `online`, `delivery`) entre vendas, cobranças, pagamentos confirmados, taxas, estornos e divergências.

---

## 2. Política de Pix Dinâmico & Homologação de Provedores
- **Bloqueio Seguro por Padrão:** Enquanto não houver provedor contratado e segredo configurado (`PIX_WEBHOOK_SECRET_<PROVIDER>` + `payment_providers.auto_confirm_enabled = true`), qualquer confirmação automática via webhook é rejeitada (`503 PROVIDER_NOT_CONFIGURED` ou `403 PROVIDER_DISABLED`).
- **Proibição de Simulação em Produção:** Identificadores bancários (`txid`, `endToEndId`) não são forjados no frontend.
- **Validação de Integridade no Webhook (`/v1/webhooks/pix-confirm`):**
  1. Verificação de assinatura `HMAC-SHA256` do corpo bruto (`rawBody`).
  2. Idempotência estrita por `(scope, provider_code, provider_event_id)` em `payment_webhook_events`.
  3. Validação de existência do `txid`, moeda (`BRL`) e valor exato (divergências > R$ 0,01 são registradas em `divergence_amount` e rejeitadas).

---

## 3. Cartões & Conformidade PCI-DSS
- **Zero Armazenamento de Dados Sensíveis:** O banco de dados não possui colunas para PAN (número completo do cartão), CVV/CVC ou trilha magnética. Apenas `card_brand`, `card_last4` (exatamente 4 dígitos) e `installments` são armazenados.
- **Transparência Operacional:** Pagamentos digitados no terminal sem integração TEF/Gateway permanecem marcados como `capture_mode = 'manual'` e `verified_by_provider = false`.

---

## 4. Separação de Assinaturas SaaS do Próprio NexaPDV
- Os eventos de cobrança das licenças SaaS chegam exclusivamente em `/v1/webhooks/saas-billing` (assinados com `SAAS_BILLING_WEBHOOK_SECRET` e registrados com `scope = 'saas_billing'`), completamente isolados dos recebimentos comerciais dos estabelecimentos (`scope = 'tenant_payment'`).

---

## 5. Checklist de Homologação Sandbox (Pendente de Credenciais do Provedor)
Como não há credenciais de sandbox de PSP Pix configuradas neste ambiente, os recursos automáticos permanecem desabilitados até a conclusão dos passos abaixo:
1. Configurar `PIX_WEBHOOK_SECRET_<PROVIDER>` nos Secrets das Edge Functions do Supabase.
2. Cadastrar o provedor em `payment_providers` com `environment = 'sandbox'` e `auto_confirm_enabled = true`.
3. Executar disparo real de cobrança e liquidação Pix no ambiente sandbox do provedor validando `txid`, assinatura HMAC e conciliação.
