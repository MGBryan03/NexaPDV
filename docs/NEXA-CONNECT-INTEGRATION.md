# Arquitetura Nexa Connect API & Integração Omnichannel (White Label)

Contrato de responsabilidades dos dois lados (Fase 38.9/38.10/38.11).
Este documento e o código (`supabase/functions/nexapdv-api`, RPCs
`create_omnichannel_order_tx`, `transition_omnichannel_order_tx`,
`confirm_omnichannel_payment_tx`, `adjust_stock_external_tx`) descrevem o
mesmo comportamento; divergência entre os dois é bug.

## 1. Fonte oficial da verdade (responsabilidades)

| Dado / operação                           | Fonte oficial                                      | Observação                                                                                                                                                           |
| ----------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cadastro comercial, SKU, código de barras | NexaERP                                            | A loja referencia por `product_id`, `sku` ou `barcode` do ERP                                                                                                        |
| Custo                                     | NexaERP                                            | Nunca exposto à loja; snapshot no item do pedido p/ CMV                                                                                                              |
| Estoque físico, reservado, disponível     | NexaERP                                            | Disponível = físico − reservado − avariado; só o ERP baixa/reserva                                                                                                   |
| Preço presencial                          | NexaERP                                            | `products.price`                                                                                                                                                     |
| Preço online                              | Regra por canal definida no ERP                    | `channel_price` (mapping da integração) → `online_price` → `price`; `unit_price` declarado pela loja é só conferência e divergência é rejeitada (`PRICE_DIVERGENCE`) |
| Imagens e descrição online                | E-commerce                                         | Vitrine, banners, SEO, checkout, frete                                                                                                                               |
| Pedido online                             | Origem e-commerce, registro integrado no ERP       | Baixa/reserva de estoque e financeiro são do ERP; a loja nunca baixa estoque por conta própria (sem desconto duplo)                                                  |
| Pagamento online                          | Provedor de pagamento, evidência registrada no ERP | Ver §4                                                                                                                                                               |
| Entrega                                   | Módulo de logística / operação                     | Dimensão `delivery_status` do pedido                                                                                                                                 |
| Consolidação financeira                   | NexaERP                                            | Venda online paga gera recebimento do canal online; nunca dinheiro no caixa físico                                                                                   |

Produto com `sync_online=false` não aparece em `GET /v1/products`, não
aceita pedido nem ajuste externo e gera `product.channel_disabled` no
outbox para a vitrine remover o item.

## 2. Integração desativada

- Chave revogada/inativa/expirada → `401`. Licença sem módulo → `403`.
- Conexão de integração desativada no ERP (tela Integrações & API) bloqueia
  as rotas de e-commerce (`/v1/products`, `/v1/stock/sync`, `/v1/orders*`)
  com `403 INTEGRATION_DISABLED`. Vale o vínculo explícito da chave
  (`api_keys.integration_connection_id`) ou, no legado, a conexão
  `ecommerce_generic` da empresa.
- Com a integração desativada, a loja White Label usa gestão própria
  conforme a arquitetura dela; o PDV presencial segue operando e os
  eventos permanecem enfileirados no outbox. Pedidos já registrados
  continuam operáveis pelo ERP (tela Pedidos Online); reservas de pedidos
  aguardando pagamento expiram e cancelam o pedido.

## 3. Estoque: leitura e ajuste auditado com CAS

- `GET /v1/products` (escopo `products:read`): catálogo sincronizado com
  físico/reservado/avariado/disponível, `stock_revision`, preço presencial
  e `effective_online_price` (regra do canal já aplicada). Suporta
  `updated_since` para sincronização incremental; sincronização antiga não
  sobrescreve recente porque toda movimentação incrementa
  `stock_revision` no núcleo.
- `POST /v1/stock/sync` (escopo `stock:write`): **ajuste auditado**, não
  escrita absoluta silenciosa. Cada item exige `expected_revision` (a
  revisão lida no catálogo — compare-and-swap conferido sob lock no
  banco), `reason` e o estoque alvo; a diferença vira movimentação
  `adjustment` no `stock_ledger` com a integração de origem. Revisão
  defasada/forjada → item com `conflict: "stale_revision"`; sem revisão →
  `expected_revision_required`; sem motivo → `reason_required`; produto
  fora do canal → `not_synced`. `idempotency_key` por item evita ajuste
  duplicado em retry.

## 4. Pedidos: idempotência, pagamento e ciclo de vida

### Idempotência (38.10)

- Envie `x-idempotency-key` estável por tentativa de pedido (sem o
  cabeçalho, vale `order:<external_order_id>`). Chave + hash canônico do
  payload + resultado são gravados **na mesma transação** do pedido.
- Reenvio com a mesma chave e o mesmo payload retorna o resultado anterior
  com `idempotent_replay: true` (HTTP 200) — inclusive no cenário "pedido
  registrado, e-commerce sem resposta": estoque e pagamento não duplicam.
- Mesma chave com payload diferente → `409 IDEMPOTENCY_CONFLICT`.
- Mesmo `external_order_id` com dados diferentes → `409
EXTERNAL_ORDER_CONFLICT`; com os mesmos dados, retorna o pedido
  existente como replay.
- A identidade da integração (`key:<integration_id>`) é estável na rotação
  da API key: rotacionar a credencial não duplica pedidos nem perde
  chaves de idempotência.
- Janela de replay da chave: 30 dias. Depois dela, o `external_order_id`
  continua protegendo o pedido contra duplicidade.

### Pagamento honesto (38.11)

- `payment_status: "paid"` declaratório **não** é aceito sem evidência:
  a criação rejeita com `422 PAYMENT_EVIDENCE_REQUIRED`.
- Para registrar já pago, envie `payment_evidence: { provider, reference,
amount, method }`; o valor é conferido com o total calculado pelo ERP
  (`PAYMENT_EVIDENCE_AMOUNT_MISMATCH` em divergência).
- Pedido pendente reserva estoque; a confirmação posterior é
  `POST /v1/orders/:id/payment-confirm` com a mesma evidência. Confirmar
  converte reserva/comprometido em baixa e gera o recebimento do canal
  online uma única vez (replay pela mesma referência não contabiliza 2x;
  referência diferente sobre pedido pago → `409
PAYMENT_ALREADY_CONFIRMED`).
- O operador do ERP pode confirmar manualmente (tela Pedidos Online);
  fica registrado como `manual_registered` com o ator, nunca como
  confirmação de provedor.
- Venda online paga gera lançamento em `financial_entries`
  (`source=omnichannel_order`, pago, categoria "Vendas online —
  e-commerce"), fora do caixa físico. Cancelamento de pedido pago gera
  estorno devido (`source=omnichannel_refund`, `paid=false`) até haver
  evidência de devolução do provedor — o ERP não finge que o dinheiro
  voltou.

### Ciclo de vida — 4 dimensões (38.11)

- **Pedido:** `received → awaiting_payment → confirmed → preparing →
ready → out_for_delivery → completed` | `cancelled` | `refunded`
  (legado: cancelado com estorno total).
- **Pagamento:** `pending → authorized → paid → partially_refunded →
refunded` | `failed`.
- **Estoque:** `reserved → committed` (confirmado em separação, reserva
  firme sem expiração) `→ deducted → partially_returned → returned` |
  `released`.
- **Entrega:** `pending → packing → ready → dispatched → delivered` |
  `returned` | `cancelled`.

Transições só pela máquina de estados (`POST /v1/orders/:id/status`,
`POST /v1/orders/:id/cancel` ou tela Pedidos Online), com compensações:
confirmar **não** declara pago; despachar e concluir exigem pagamento
confirmado + estoque baixado; cancelar após despacho é proibido (vira
devolução); cancelamento parcial (`items: [{product_id|sku, quantity}]`)
libera reserva/baixa proporcional, recalcula o total, gera estorno
parcial e rejeita item inválido com erro (`INVALID_CANCEL_ITEM`).
Transição inválida → `422 INVALID_TRANSITION` com o motivo. Envie
`x-idempotency-key` nas transições para retry seguro (cancelamento
parcial não cancela 2x). Toda resposta traz as 4 dimensões; histórico e
outbox registram as 4 dimensões a cada evento.

`segment_orders` (comanda de marmita/cozinha/produção) é operação interna
do segmento, fora deste contrato e do motor comercial.

## 5. Escopos de segurança (`api_keys.scopes`)

- `products:read`: catálogo sincronizado e preços do canal.
- `stock:write`: ajuste externo auditado com CAS (não é escrita livre).
- `orders:read` / `orders:write` / `orders:cancel`: pedidos da própria
  integração (criar, confirmar pagamento, transicionar, cancelar).
- `sales:read`: exportação de vendas presenciais para ERPs/contabilidade.
- `webhooks:manage`: cadastro de endpoints e disparo da fila Outbox.

Erros de negócio das RPCs retornam `{ error, code }` com HTTP consistente:
`409` para conflitos de idempotência/pedido/pagamento/revisão, `404` para
pedido/produto inexistente, `422` para validação de negócio.

## 6. Assinatura de Webhooks (HMAC-SHA256)

- Toda entrega envia os cabeçalhos `X-Nexa-Event` e
  `X-Nexa-Signature: sha256=<HMAC_HEX>`.
- O sistema receptor deve calcular `HMAC-SHA256(secret, rawBody)` e
  comparar em tempo constante antes de processar o evento.
- Eventos de pedido: `order.created`, `order.updated`,
  `order.payment_confirmed`, `order.cancelled` (payload com as 4
  dimensões). Eventos de catálogo: `product.created`, `product.updated`,
  `product.channel_disabled`, `stock.updated`, `price.updated`.
