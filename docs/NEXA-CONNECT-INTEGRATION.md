# Arquitetura Nexa Connect API & Integração Omnichannel (White Label)

## 1. Fonte Oficial da Verdade (Source of Truth)
- **NexaERP / NexaPDV (Fonte Oficial de Estoque e Operação):** Detém a autoridade sobre `physical_stock`, `reserved_stock`, `available_stock = physical_stock - reserved_stock`, `stock_revision`, custos e vendas presenciais.
- **E-commerce White Label / Delivery (Canal Comercial):** Responsável por vitrine, banners, descrições estendidas, checkout online, cálculo de frete e experiência do comprador.
- **Independência Operacional:** Caso a integração seja desativada ou o e-commerce fique indisponível, o PDV presencial continua operando normalmente e os eventos permanecem enfileirados em `integration_outbox_events` para entrega posterior.
- **Isolamento Financeiro de Caixa:** Pedidos recebidos via `POST /v1/orders` gravam em `omnichannel_orders` e **nunca** entram automaticamente como suprimento de dinheiro em espécie no `cash_sessions` físico.

## 2. Escopos de Segurança (`api_keys.scopes`)
- `products:read` / `products:write`: Leitura e sincronização de catálogo.
- `stock:read` / `stock:write`: Consulta e ajuste versionado de estoque.
- `orders:read` / `orders:write` / `orders:cancel`: Consulta, criação e cancelamento de pedidos.
- `sales:read`: Exportação de vendas presenciais para ERPs/Contabilidade.
- `prices:read`: Consulta de preços presenciais e online.
- `webhooks:manage`: Cadastro de endpoints e disparo da fila Outbox.

## 3. Ciclo de Vida dos Pedidos Omnichannel
`received` -> `awaiting_payment` (estoque reservado) -> `confirmed` (pagamento pago, reserva convertida em baixa física) -> `preparing` -> `ready` -> `out_for_delivery` -> `completed` | `cancelled` | `refunded`.

## 4. Assinatura de Webhooks (HMAC-SHA256)
- Toda entrega envia os cabeçalhos `X-Nexa-Event` e `X-Nexa-Signature: sha256=<HMAC_HEX>`.
- O sistema receptor deve calcular `HMAC-SHA256(secret, rawBody)` e comparar em tempo constante antes de processar o evento.
