# Fase 39 — Unidade 2 (39.5 testes unitários ampliados + 39.3/39.4 achados pontuais)

Data: 14/12/2026. Base: main `9214108` (Unidade 1). Vitest antes: **191/191 em 16 arquivos**.
Depois: ver seção Verificação (arquivo novo `src/test/phase39-unit-edge-cases.test.ts`, 56 testes).

## Inventário do que já existia (antes desta unidade)

| Arquivo | Testes | Área |
|---|---|---|
| business-rules | 8 | carrinho PDV, schemas venda/estorno, resumo, erros |
| permissions-matrix | 5 | permissões/cargos |
| phase33-commercial-rules | 11 | dinheiro, rateio, custo médio, estoque, cupom/pontos, offline dedupe, logs |
| phase35-e2e-homologation | 4 | homologação |
| phase38-cash-financial | 10 | caixa esperado, transferência, DRE, projeção |
| phase38-checkout-payments | 17 | troco líquido, divididos, estados, taxas/parcelas, operação idempotente |
| phase38-fiscal | 12 | bloqueio fiscal, máquina de estados, NCM/CFOP |
| phase38-homologation | 1 | cenário completo em Postgres embarcado |
| phase38-offline | 21 | lease, estoque offline, limites, sessão em cache |
| phase38-omnichannel | 22 | estados, idempotência, preço de canal, cancelamento parcial |
| phase38-outbox | 10 | backoff, assinatura, envelope |
| phase38-purchasing-cost | 25 | custo médio, margem×markup, recebimento/devolução |
| phase38-reporting | 7 | dashboard×relatório, fuso, inadimplência |
| phase38-sale-reversal | 22 | reversão proporcional, tetos, condição, fidelidade |
| phase38-stock-core | 15 | quantidades, política de negativo, PDV×disponível |
| app-routing | 1 | rotas |

A cobertura da Fase 38 já era forte nos caminhos felizes e nas regras centrais.
A lacuna era **borda**: inválidos, ausentes, negativos, extremos e estados não
permitidos nas funções puras. É isso que a Unidade 2 cobre, sem duplicar o existente.

## Cobertura nova por área (56 testes)

- **Vendas** (11): `toCents`/`parseCurrencyInput` pt-BR com milhar, inválidos→0,
  negativo preservado; linha por peso fracionária; rateio de desconto com teto e
  soma fechando em centavos; margem/markup com preço/custo zero sem NaN; carrinho
  com desconto negativo, vazio, método não-dinheiro; variação preço zero e estoque
  da variação; quantidade NaN; schema rejeitando desconto negativo, quantidade
  fracionária e carrinho vazio.
- **Pagamentos** (9): valor 0/negativo/NaN e método ausente rejeitados; normalização
  de método; total zero com troco integral; troco com dois dinheiros (sai do último);
  fiado acima do total; parcelamento 0x/13x/fracionário; estado desconhecido→manual
  e cobrança gerada nunca promovida; taxa zero; recebíveis extremos (R$ 0,05 em 12x)
  fechando o bruto; saldo a receber zero/negativo não gera título.
- **Estoque** (4): `canSellQuantity` 0/negativo/NaN/exato; movimento sem delta;
  avariado acima do físico rejeitado e, na exceção offline, divergência quantificada;
  liberar reserva além do reservado rejeitado.
- **Compras** (4): restantes nunca negativos com dado inconsistente; status
  devolvido/cancelado não recebe; quantidade infinita rejeitada; completar pedido com
  item já recebido; devolução custo zero e NaN/motivo vazio.
- **Financeiro/Caixa** (7): sangria acima do saldo → esperado negativo visível;
  pagamentos por modalidade vazio/repetidos; saldo de título baixado além/pago/parcial;
  DRE com receita líquida negativa sem margem NaN; CMV com retorno > quantidade;
  projeção só-hoje com título pago e cartão cancelado fora; transferência neutra.
- **Cancelamentos** (6): quantidade devolvida negativa; itens gratuitos com total só de
  taxas (rateio por quantidade); valor bruto negativo; alocação automática acima dos
  tetos; teto de modalidade desconhecida; fidelidade com teto no ganho; modo de
  autorização desconhecido/ausente → `none`.
- **CRM** (5): regra pura extraída `computeCustomerLedgerBalances` (ver Bugs): fiado no
  limite exato/acima, sem limite configurado, pagamento acima da dívida, resgate de
  pontos/cashback no saldo exato/acima, lançamento negativo rejeitado, ganho não toca
  os demais saldos.
- **Licenciamento** (4): preço contratado válido vence catálogo, inválido (0/negativo/
  NaN/ausente) cai para o catálogo; BR Code Pix com valor inválido não é gerado; BR Code
  válido (moeda, valor, nome/cidade sem acento truncados, CRC); limites dos planos
  crescendo com o tier e coerência fiscal×módulo em todos os templates.
- **Offline** (5): estados terminais/desconhecidos nunca elegíveis, retry vencido,
  `manual_review` só forçado; só sincronizado/duplicado sai dos limites; total
  negativo/corrompido não reduz uso do limite; lease de 5 min e expiração inválida;
  sessão de caixa na fronteira exata de 24h, +1 ms e relógio adiantado.
- **39.4** (1): link do WhatsApp (ver Bugs).

## Bugs reais achados pelos testes e corrigidos (mínimo, com regressão)

1. **`splitReceivableAndRefund` com valor bruto negativo gerava reembolso negativo**
   (`moneyRefund: -50`). Clamp em zero. (`src/lib/reversal-rules.ts`)
2. **`autoAllocateRefund` estourava o teto da última modalidade** quando o pedido
   passava da soma dos tetos (Pix recebia R$ 90 com teto de R$ 40 — devolveria em Pix
   o que entrou em dinheiro). Última modalidade limitada ao próprio teto.
3. **`computeReversalGrossValue` com quantidade devolvida negativa** gerava valor bruto
   negativo. Clamp em zero.
4. **`toCents("1.234,56")` e `parseCurrencyInput("1.234,56")` retornavam 0** (formato
   pt-BR com separador de milhar virava NaN). Parser trata ponto como milhar quando há
   vírgula decimal. (`src/lib/money.ts`, `src/services/pdv.service.ts`)
5. **`allocateDiscountCents` com linha negativa** alocava desconto negativo (-25) e
   distorcia o rateio. Linha negativa tem peso zero na base.
6. **`buildPixCopyPastePayload` com valor NaN/zero/negativo** gerava BR Code impagável
   em silêncio (`amountStr` "NaN"/"-10.00"). Retorna `""`, como já fazia com chave vazia.
   (`src/services/subscription.service.ts`)
7. **`updateCartItemQty` com quantidade NaN** gravava NaN no carrinho. Trata como zero
   (remove a linha).
8. **`evaluatePayments` com `installments: 0`** virava 1x em silêncio (`0 || 1`).
   Ausente = 1x; explícito 0/negativo/NaN é erro de parcelamento.
9. **`offlineLimitsUsage` com total negativo** reduzia o uso do limite offline
   (fila corrompida liberava mais vendas). Total por item limitado a ≥ 0.
10. **CRM: lançamento negativo criava saldo** — `fiado_payment` negativo aumentava a
    dívida, resgate negativo de pontos/cashback criava saldo, `fiado_debit` negativo
    furava o limite de crédito. Regra extraída para a função pura
    `computeCustomerLedgerBalances` (mesma semântica para valores válidos), que rejeita
    valor/pontos negativos; `addCustomerLedgerEntry` passou a usá-la.
11. **39.4: `buildWhatsAppOrderLink` gerava `https://wa.me{fullPhone}`** (template sem
    `$` e sem `/`) — link quebrado e variável "não usada". Corrigido para
    `https://wa.me/<número>?text=...`. (`src/services/peripherals.service.ts`)

## 39.3 — `any` / `@ts-ignore`

Varredura em `src/` (fora `routeTree.gen`): **zero** `@ts-ignore`/`@ts-expect-error`/
`@ts-nocheck` e **zero** `any` de tipo (`: any`, `as any`, `<any>`, `any[]`). As únicas
ocorrências da palavra são o literal `"any"` do modo de fechamento de caixa
(`CloseCashMode`), que é domínio, não tipo. Nada a corrigir; nenhum restante documentado
porque não há ocorrência. Observação: a regra `@typescript-eslint/no-explicit-any` não
está ligada explicitamente no `eslint.config.js` (vem do preset recomendado como
warning); ligar como erro fica como sugestão, não foi alterado nesta unidade para não
mudar a política do CI sem decisão.

## 39.4 — achados pontuais seguros (sem refatoração grande)

`tsc --noUnusedLocals --noUnusedParameters` apontou 16 itens (a regra
`no-unused-vars` está desligada no ESLint, por isso não apareciam no lint):

- Removidos imports mortos: `Building2`, `Calendar`, `FileSpreadsheet`, `Filter`,
  `TrendingDown`, `TrendingUp` (FinancialManagement); `Clock` (caixa, operacao);
  `ShoppingBag`, `Utensils` (operacao); `Ban` (superadmin); bloco
  `fetchCompanyLicenseState`/`CompanyLicenseState` (usePermissions).
- Removidas variáveis/funções mortas: `change` (PaymentModal, cálculo duplicado não
  exibido), `plans` (minha-assinatura) e **`handleSimulateWebhookApproved`**
  (minha-assinatura) — função morta que simulava aprovação de webhook de pagamento a
  partir do cliente; removida junto com o import de `processPaymentWebhookEvent`
  naquela tela (higiene de segurança, sem mudança de comportamento: nada a chamava).
- Bug do link do WhatsApp corrigido (item 11 acima) — era o `fullPhone` "não usado".

Após a limpeza, `tsc --noUnusedLocals --noUnusedParameters` fica limpo. Não foi ligada
a flag no `tsconfig`/CI nesta unidade (decisão de política; sugestão registrada).

## Lacunas documentadas (sem inventar lógica)

- **CRM cupons**: `createDiscountCoupon` não valida no cliente `discount_value`
  (percentual > 100, negativo), `min_order_value` nem `expires_at` no passado; a
  validação de uso do cupom (validade, `max_uses`, valor mínimo) não existe como regra
  pura no frontend — depende do banco/checkout. Não foi criada regra nova nesta unidade.
- **Licenciamento**: limites/vencimento/módulos efetivos vêm da RPC
  `get_company_license_state` (banco é a autoridade); no frontend só há os templates de
  plano e o preço contratado, que foram testados. Não há regra pura de "pode escrever/
  sincronizar" para testar sem banco.
- **Caixa**: divergência na abertura/fechamento e conciliação bancária não têm regra
  pura própria além de `expectedCash`/`paymentsByMethod` (testadas); o restante é RPC.
- **Vendas**: acréscimo/taxa de entrega não entram em `calculateCartTotals` (só
  subtotal − desconto); o rateio de acréscimo na reversão já é coberto pela Fase 38.
  Quantidade fracionária (peso) é aceita no carrinho, mas `finalizeSaleSchema` exige
  quantidade inteira — divergência registrada, sem mudança de comportamento aqui.
- **Pagamentos**: taxa de cartão negativa ou > 100% na configuração não é limitada em
  `cardFee` (configuração da empresa; líquido pode ficar negativo). Registrado, sem
  clamp inventado.
- **Estoque**: `addProductToCart` não verifica `product.active`; produto inativo em
  cache ainda entra no carrinho pela regra pura (a UI/banco decidem). Registrado.

## Verificação

- Typecheck (`tsc --noEmit`): OK. Também limpo com `--noUnusedLocals --noUnusedParameters`.
- Lint (`eslint .`): **0 erros** (14 warnings pré-existentes de `react-hooks/exhaustive-deps`).
- Vitest completo: **247/247 em 17 arquivos** (antes: 191/191 em 16; +56 testes novos).
- Build (`npm run build`): OK.
