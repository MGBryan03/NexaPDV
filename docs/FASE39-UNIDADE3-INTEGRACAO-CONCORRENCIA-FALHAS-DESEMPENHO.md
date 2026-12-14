# Fase 39 — Unidade 3 (39.6 integração, 39.9 concorrência, 39.10 falhas, 39.11/39.12 desempenho)

Data: 14/12/2026. Base: main `9b0e1a4` (Unidade 2). Vitest antes: **247/247**.
Depois: **266/266** (18 novos em `phase39-integration.test.ts` + 1 de
desempenho em `phase39-performance.test.ts`), typecheck limpo, lint
0 erros (14 warnings pré-existentes), build OK.

## Ambientes (nunca produção)

| Ambiente | O que prova | Limitação |
|---|---|---|
| PGlite/WASM (harness do repo, Vitest) | Integração com as 52 migrations reais, RLS, constraints, RPCs, falhas, duplicidades repetidas, desempenho pessimista | Single-backend: uma sessão, queries serializadas — **não** prova concorrência entre conexões |
| PostgreSQL 19 real isolado (`scripts/phase39-real-pg-concurrency.mjs`, embedded-postgres + clientes `pg` paralelos) | Concorrência verdadeira e desempenho representativo | Banco local descartável nesta VM (1,5 CPU compartilhada); não é o Supabase de produção |

O script de concorrência não entra no CI (dependências ad hoc
`embedded-postgres`/`pg`, fora do `package.json`) e não aceita host/URL:
sobe o banco em diretório temporário, aplica todas as migrations e apaga
ao final. Uso: `npm install --no-save embedded-postgres pg` e
`node scripts/phase39-real-pg-concurrency.mjs` como usuário comum
(Postgres não roda como root).

## 39.6 — Integração real (PGlite, migrations reais)

- **Venda completa** via `checkout_sale_v2`: item (qtd 2, total R$ 20),
  pagamento dinheiro R$ 20 `manual_registered`, estoque 50→48,
  `stock_ledger` −2 saldo 48, resumo de caixa (abertura 100, vendas em
  dinheiro 20, esperado 120) e evento outbox `sale.created` pendente.
- **RLS entre empresas**: com `SET ROLE authenticated`, A só enxerga o
  próprio produto; UPDATE/INSERT/DELETE diretos são negados
  (`permission denied` — `authenticated` só tem SELECT, escrita é via
  RPC); checkout de produto de B no caixa de A falha
  ("não encontrado ou pertence a outra empresa") e o estoque de B não muda.
- **Constraints**: barcode duplicado na mesma empresa viola
  `uq_products_company_barcode`; mesmo barcode em outra empresa é
  permitido; trigger de tenant barra inserir em outra empresa; item com
  quantidade 0 viola a precisão comercial; FK barra produto inexistente.
- **RPCs críticas**: compra → aprovação → recebimento (R$ 50) →
  `supplier_payables` R$ 50 → indicadores do período.
- **Erro transacional sem resíduo**: `BEGIN`/insert/`ROLLBACK` não deixa
  linha; checkout com um item inválido não cria venda nem baixa estoque
  do item válido.

## 39.9 — Concorrência

### PostgreSQL real, conexões paralelas, 10 repetições por cenário

| Cenário | Resultado determinístico | Antes da correção | Depois |
|---|---|---|---|
| Última unidade, 2 caixas (2 operadores/sessões) | 1 vende, outro "Estoque insuficiente", estoque 0 | 10/10 | **10/10** |
| PDV × e-commerce (Pix pago) na última unidade | exatamente 1 vence, estoque 0 | 10/10 | **10/10** |
| 2 cancelamentos mesma venda | mesma chave: replay nos dois; chaves distintas: 1 cancela + 1 erro; estoque volta 1× | **5/10** | **10/10** |
| 2 webhooks mesmo pagamento (chaves distintas) | baixa de estoque 1×, `paid_amount` 1× | 10/10 | **10/10** |
| 2 workers mesma fila outbox | claims disjuntos, sem sobreposição | 10/10 | **10/10** |
| 2 recebimentos mesma compra | mesma chave: mesmo `receipt_id`; distinta: 1 ok + 1 erro; estoque 1× | 10/10 | **10/10** |
| Sync offline repetido (4 disparos simultâneos, mesma operação) | 1 venda, mesmo `sale_id`, estoque 1× | 10/10 | **10/10** |

Total depois da correção: **70/70**.

### Bug real achado e corrigido

Cancelamento **simultâneo** com a **mesma** chave de idempotência: o
perdedor da corrida recebia `Esta venda já foi totalmente cancelada.` em
vez do replay idempotente (5/5 repetições com a mesma chave; o replay
sequencial sempre funcionou). Causa: em `reverse_sale_tx`, o re-check de
idempotência após o `FOR UPDATE` da venda ficava **depois** do check de
status — quem esperava no lock acordava, via `cancelada` e levantava
erro antes de re-checar a chave. O efeito sempre foi único (estoque e
reembolso uma vez só); o erro quebrava o retry após resposta perdida.

Correção mínima na migration
`202612140008_phase39_9_11_reversao_idempotente_e_indice_transito.sql`:
repetir o re-check logo após o lock, antes do status (patch guardado via
`pg_get_functiondef`, com erro explícito se o marcador não existir e
no-op se já aplicado). Regressão: cenário do script PG (5/10 → 10/10) +
teste no Vitest conferindo a ordem re-check → status na definição da
função e o replay sequencial.

### PGlite (duplicidades sequenciais repetidas 5×)

Mesmos 7 cenários como duplicidade sequencial, resultado determinístico
idêntico, todos verdes — é a cobertura que roda no CI; a prova paralela
é o script acima.

## 39.10 — Falhas simuladas

Testável aqui, tudo verde:

- **Resposta perdida após commit**: retry da mesma operação retorna
  `idempotent_replay: true`, mesmo `sale_id`, estoque baixado uma vez.
- **Webhook rejeitado → retry controlado**: `complete_outbox_delivery`
  com HTTP 500 marca `failed` com `next_retry_at` futuro (backoff);
  claim antes do vencimento não reivindica; vencido o backoff, o retry
  reivindica com `attempt_number ≥ 2` e entrega (`delivered`).
- **Fila offline preservada após "reinício"**: fila serializada e relida
  (IndexedDB no cliente) mantém os 2 itens; item preso em `syncing` sem
  lease volta a ser elegível (`offline-rules`); sincronizar e repetir o
  sync não duplica (estoque baixado uma vez por operação).
- **Licença expirada**: `effective_status: expired`,
  `can_write_operations: false`, `can_read_and_export: true`,
  `can_sync_offline_pending: true`; checkout bloqueado com mensagem
  explícita e **nenhum dado apagado** (contagem de vendas intacta).
- **Banco fora**: query em banco fechado lança erro tratável — sem
  sucesso silencioso.

**Pendente físico (não testável neste ambiente)**: impressora
térmica/periféricos, PC/Windows (Electron, instalador, multi-monitor) e
queda de energia real no terminal. Ficam para homologação no Windows do
Miguel, como nas fases anteriores.

## 39.11/39.12 — Desempenho (1k/10k/50k produtos fictícios)

Condições: dados gerados (`generate_series`), `ANALYZE`, amostras
barcode/nome n=30, checkout n=15, relatório n=10 (n=5 no 50k do WASM).
Metas: barcode 300ms, nome 500ms, finalizar venda 2s, relatório mensal 5s.
Números **deste ambiente** — não são promessa de produção (Supabase tem
outro hardware, rede e RLS com papel `authenticated`).

### PostgreSQL 19 real isolado (p95)

| Produtos | Barcode | Nome (ILIKE) | Checkout RPC | Relatório mensal |
|---|---|---|---|---|
| 1k | 0,7ms | 2,7ms | 61,5ms | 233ms |
| 10k | 1,8ms | 18,6ms | 12,3ms | 921ms |
| 50k | 0,5ms | 14,7ms | 9,3ms | **4.734ms** |

### PGlite/WASM (p95, teto pessimista)

| Produtos | Barcode | Nome (ILIKE) | Checkout RPC | Relatório mensal |
|---|---|---|---|---|
| 1k | 1,5ms | 3,2ms | 68,7ms | 252ms |
| 10k | 1,1ms | 16,0ms | 13,7ms | 1.027ms |
| 50k | 0,6ms | 10,2ms | 16,6ms | **5.941ms** |

Leitura honesta:

- Barcode, nome e checkout estão **ordens de magnitude abaixo das
  metas** nos dois ambientes, inclusive a 50k.
- O relatório mensal (`get_commercial_indicators`) escala com o tamanho
  do catálogo (valoração de estoque sobre todos os SKUs ativos): a 50k
  fica **dentro da meta de 5s no PG real (4,73s), sem folga**, e acima
  dela no WASM (5,94s). Isolado, só com o catálogo de 50k (sem vendas),
  mediu 1,4s — o custo cresce com o volume comercial do período também.
  É o item a vigiar se um cliente real passar de dezenas de milhares de
  SKUs; otimização estrutural dos indicadores ficou fora desta unidade.
- EXPLAIN a 50k: barcode usa `idx_products_company_active_barcode`
  (Index Scan); nome usa `idx_products_name_trgm` (Bitmap Index Scan,
  filtro de empresa/ativo no heap).
- A mesma migration adiciona
  `idx_purchase_order_items_product_company (product_id, company_id)
  INCLUDE (purchase_order_id, quantity, received_quantity)`: o lateral
  de `in_transit_stock` em `vw_product_availability` rodava sem índice
  por produto. Efeito medido no relatório foi pequeno neste cenário
  (poucos itens de compra); o índice protege o caso real com muitas
  compras em aberto.

No Vitest, barcode/nome/checkout afirmam a meta (folga >10× observada) e
o relatório afirma um teto de sanidade de 15s com o valor logado — para
o CI não ficar refém de variação de máquina nem esconder regressão
grosseira.

## Verificação

- `npm run typecheck` limpo; `npm run lint` 0 erros.
- `npm test`: **266/266** (19 arquivos; o arquivo de desempenho leva
  ~100s pelo seed de 50k no WASM).
- `npm run build` OK.
- Script PG real: **70/70** cenários + tabela de desempenho acima.
- Migration `202612140008` aplicada também no Supabase de produção
  (contagem de migrations conferida após o push — ver relatório da
  unidade).
- Pendência conhecida, fora do escopo: CI Node 22 (sem permissão
  `workflows`) — `.github/workflows` não foi tocado.
