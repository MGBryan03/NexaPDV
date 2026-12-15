# Fase 40 — Unidade 2: migração Hostinger, recuperação, demo e importação (40.4–40.7, 40.11)

> Contexto: a versão comercial antiga roda na Hostinger atendendo um
> estabelecimento real, com acordo de R$ 400 de implantação + R$ 100/mês,
> mantido enquanto não houver renegociação autorizada. Dados reais desse
> cliente nunca são usados em demo/teste e nunca são migrados/apagados sem
> plano validado e autorização explícita do Miguel para a etapa de produção.
> Esta unidade **prepara**; não executa nada em produção.

## 40.4 Comparação banco antigo × consolidado

Roteiro (executar nesta ordem, com autorização por etapa):

1. Backup completo do banco de produção e das configurações, com
   verificação de restauração em ambiente isolado.
2. Rodar `scripts/phase40-migration-audit.sql` (somente leitura) na cópia
   isolada e registrar: tabelas/colunas novas ou modificadas,
   relacionamentos, funções, políticas RLS, campos obrigatórios novos,
   registros a converter, configurações e históricos sem dados exigidos.
3. Montar o mapa de conversão campo a campo. Histórico é preservado;
   nunca substituir o banco antigo pelo banco de desenvolvimento.
4. Migrações novas são idempotentes e aditivas sempre que possível;
   campos obrigatórios novos entram com default/backfill auditável.

## 40.5 Validação em cópia isolada

Aplicar o plano na cópia protegida e comparar indicadores antes/depois:
produtos, clientes, usuários, vendas, itens vendidos, faturamento
histórico, estoque, caixas encerrados, comprovantes e registros
financeiros. Toda diferença precisa ser compreendida e documentada neste
arquivo (tabela de conferência a preencher na execução) antes de qualquer
etapa em produção.

| Indicador | Antes | Depois | Diferença explicada |
|---|---|---|---|
| Produtos | | | |
| Clientes | | | |
| Usuários | | | |
| Vendas / itens | | | |
| Faturamento histórico | | | |
| Estoque | | | |
| Caixas encerrados | | | |
| Financeiro | | | |

## 40.6 Plano de recuperação

- Antes de publicar: cópia da versão anterior, configurações e dados,
  com restauração testada.
- Rollback **não** é restaurar backup antigo apagando vendas novas:
  registros criados no período são preservados e reconciliados
  (vendas, pagamentos, estoque, caixa).
- Fluxo: publicar → operações conferidas? manter e monitorar.
  Não → conter o problema preservando as operações, recuperar a versão
  compatível, reconciliar dados/pagamentos e registrar o incidente.

## 40.7 Empresa demonstrativa

Já existe `src/services/demo-environment.service.ts`: empresa fictícia
identificada ("AMBIENTE DEMONSTRATIVO"), produtos/clientes/vendas de
exemplo, reset limpo e bloqueio de fiscal/pagamento real
(`assertNotDemoProductionBlocked`). Regras mantidas: sem pagamentos reais,
sem comunicação a clientes reais, sem fiscal de produção, simulações
identificadas como demo e nenhum dado do cliente real. Fluxos de
demonstração: abrir/fechar caixa, vender, estoque, compras, dashboard,
relatórios, cargos, pedidos online e White Label em modo simulado.

## 40.11 Importação de dados

Implementado `src/lib/import-validation.ts` e ligado à prévia do
onboarding:

- Código de barras como string, zeros iniciais preservados.
- SKU e código de barras sem duplicidade na planilha nem contra o
  cadastro existente (conflito bloqueia; nunca sobrescreve em silêncio).
- Nome padronizado; preço pt-BR/en com precisão de centavos; custo
  ausente identificado como aviso (não inventado); quantidade/unidade
  validadas; fornecedor e categoria opcionais.
- Prévia com erros/avisos por linha antes de confirmar; estoque inicial
  entra como movimentação de abertura auditável
  (`create_products_with_opening_stock_tx`).
- Importação de terceiros (ex.: SIP) só com mecanismo autorizado.
