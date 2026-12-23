# Implantação oficial — migração incremental do legado (Bar do Naldo)

Scripts da virada do Supabase oficial (`ynmigmkgvcdlzwhcoejn`, esquema
legado de 7 tabelas) para o modelo atual (74 migrations), desenhados a
partir do inventário somente leitura de 16/12/2026 e **testados sobre
cópia isolada descartável** (PGlite local, sem projeto Supabase pago).
Nada aqui foi aplicado no oficial. Procedimento geral: `docs/DEPLOYMENT.md` §4.

Decisões de Miguel (16/12/2026) + Relatório Final de Implantação v1.20
(itens 4.1, 4.2, 4.3, 4.5):

- **4.1 — legado NÃO é excluído na janela inicial**: as empresas de
  teste simplesmente não são importadas ao modelo novo; o schema
  `legado_oficial` fica isolado/protegido (revogado de
  anon/authenticated/service_role) por **7–14 dias após a estabilidade**
  e a exclusão (passo 50) é passo posterior explícito, com travas.
- **4.2 — rollback funcional completo**: o passo 10 grava snapshot do
  estado original (triggers, políticas, grants, RLS) e o passo 90
  restaura tabelas + todas as funções + trigger de cadastro +
  políticas/permissões. Dois cenários: falha antes de novas operações =
  restaurar o legado integral; falha após novas vendas = preservar/
  reconciliar as transações novas antes de recuperar, **nunca**
  restaurar backup por cima.
- **4.3 — backup definitivo sem números hardcoded**: expectativas vêm
  do inventário gerado no congelamento (`--expected-file`), pasta nova
  com timestamp por execução (nunca sobrescreve), backup final só com
  operações congeladas, incluindo integrações que escrevem.
- **4.5 — UUID exato**: a empresa real é o UUID confirmado manualmente
  fora do git (`implantacao.empresa_real_uuid`; arquivo privado
  `~/workspace/nexapdv-migracao-oficial/confirmacao-uuids.md`), nunca
  decisão por nome+volume (nome/volume são só verificação adicional e
  divergência aborta). Idem a lista de UUIDs de teste para o passo 50:
  sem lista conferindo exatamente, nada é excluído. Nenhum UUID real
  neste repo.
- **Bar do Naldo no plano Essencial (R$ 100/mês)**: módulos `pdv, sales,
  products, cash, settings, team`. Sem dashboard/relatórios, financeiro,
  CRM, compras ou integrações. Histórico preservado e consultável.
  **Exceção combinada (16/12/2026)**: personalização de comprovantes
  (Pro+) fica mantida só para o Bar do Naldo via concessão individual
  documentada (`company_feature_concessions`, passo 30, UUID
  confirmado) — não libera para todo Essencial nem muda o plano.

## Ordem dos passos

| Passo | Arquivo | Onde roda |
|---|---|---|
| 00 | `00-prelude-copia-local.sql` | Só na cópia local (stubs auth/vault/cron/net). **Nunca no oficial** |
| 01 | `01-export-backup.py` | Somente leitura no oficial (helper RO); pasta nova `backup-<timestamp>/` fora do git; `--final` exige operações congeladas + `--expected-file` do inventário do congelamento (4.3) |
| 02 | `02-restore-legado.mjs` | Cópia local: restore fiel do backup (prova) |
| 10 | `10-renomear-legado.sql` | Exige `implantacao.empresa_real_uuid` confirmado (4.5); grava snapshot de rollback (4.2); isola as 7 tabelas + todas as funções legadas em `legado_oficial` revogado, remove os triggers legados de signup (restauráveis) |
| — | `../migrations/*.sql` (74, em ordem, como postgres) | Sobre o `public` vazio. Nunca sobre o legado sem o passo 10. O harness reprova se o total de arquivos ≠ 74 homologadas: migration nova exige atualizar a homologação antes da CI definitiva |
| 20 | `20-dados-bar-do-naldo.sql` | Migra empresa/licença Essencial/perfil/caixa/produtos/estoque/vendas/itens/pagamentos preservando IDs e datas |
| 30 | `30-provisionamento-superadmin.sql` | Exige `implantacao.empresa_real_uuid`; confere módulos do Essencial; concede personalização de comprovantes só ao Bar do Naldo (combinado no Essencial, `company_feature_concessions`); registra `platform_staff` do superadmin novo (UUID via `implantacao.superadmin_user_id`) |
| 40 | `40-reconciliacao.sql` | Somente leitura: antes/depois, diferenças devem ser zero |
| 50 | `50-finalizar-excluir-legado.sql` | **Posterior à janela** (7–14 dias após estabilidade, 4.1): derruba `legado_oficial`. Travas: confirmação + retenção atestada + lista exata de UUIDs de teste (4.5); sem qualquer uma, aborta |
| 90 | `90-rollback-copia.sql` | Rollback funcional completo (4.2): tabelas, funções, trigger de cadastro, políticas, grants e RLS originais; exige cenário declarado (antes de novas operações × após reconciliar transações novas) |

Executar 10–50 como **postgres** (SQL editor/psql) — o passo 20
verifica `session_user = 'postgres'` e aborta fora disso (7.3).
Nenhum trigger é
desabilitado: saldo de abertura entra pelo ledger
(`apply_stock_movement_tx`), sessões históricas entram abertas e fecham
depois dos movimentos, e os guards reconhecem a mutação confiável.

## Mapeamentos e honestidade dos dados

- IDs, datas, produtos, estoque, vendas, itens, caixas e movimentações
  preservados integralmente; número da venda é sequencial cronológico.
- Estoque negativo legado (1 produto, −55) preservado como `adjustment`
  autorizado no ledger (`opening` exige entrada).
- Custo histórico do item não existia no legado: usa o custo atual com
  `cost_source='estimated_current'`, `cost_is_estimated=true`.
- Pagamento histórico: um por venda **com pagamento**,
  `manual_registered`, não verificado por provedor (legado não tinha
  conciliação). **Saldo histórico (7.3)**: `amount_paid` legado é
  preservado; `remaining_amount`/`remaining_balance` =
  `greatest(total - amount_paid, 0)`; pagamento `amount` = pago
  aplicado (`amount_paid` limitado ao total quando há troco),
  `amount_received` = `amount_paid` integral. Fiado integral
  (`amount_paid = 0`) não ganha pagamento fictício — fica só o saldo,
  consultável no Essencial; fiado **novo** continua recusado no
  Essencial (guard de plano, provado no harness). O legado **não tem**
  coluna `status` nem `remaining_amount` em `sales` (catálogo do
  backup de 16/12/2026), por isso o status destino é `concluida` e o
  saldo é derivado; se o backup final trouxer essas colunas, o passo
  20 aborta para revisar o mapeamento em vez de forçar `concluida`.
- Cliente da venda fica nos campos snapshot; nenhum cadastro de cliente
  é fabricado a partir de nome livre (Essencial não tem CRM).
- `user_id` de vendas/caixas legado era nulo: atribuído ao proprietário.
- Perfil legado `admin` vira `proprietario` com cargo do sistema; os 5
  cargos são provisionados pelo trigger da empresa.
- Licença Essencial `active`, mensal, `expires_at` nulo de propósito:
  o vencimento real é definido na janela, não inventado.
- Backup lógico **não** contém hashes de senha: os usuários auth
  existentes continuam no oficial (não são recriados); o backup serve
  para dados/esquema. Login real não é restaurável só deste backup.

## Consulta pré-voo somente-leitura (sexta e congelamento de sábado)

Antes da janela, no oficial **somente leitura** (ou sobre o backup
final), conferir o saldo histórico que será importado — sem gravar
nada, sem UUID no resultado compartilhado:

```sql
-- metodos de pagamento distintos e volume
select payment_method, count(*) as vendas,
       sum(total_amount) as total, sum(amount_paid) as pago
from public.sales group by payment_method order by 2 desc;
-- vendas com saldo pendente (fiado/parcial historico)
select count(*) as vendas_com_saldo,
       coalesce(sum(total_amount - amount_paid), 0) as saldo_pendente
from public.sales where amount_paid < total_amount - 0.005;
-- esquema: status/remaining_amount existem no legado? (esperado: nao)
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'sales'
  and column_name in ('status', 'remaining_amount');
```

Se `vendas_com_saldo > 0`, o passo 40 tem de reconciliar
`amount_paid_soma`/`saldo_pendente_soma`/`vendas_com_saldo` com
diferença zero no sábado; saldo divergente = parar, não liberar.
Se a terceira consulta retornar linhas, o passo 20 aborta de
propósito: revisar o mapeamento de status/saldo antes da janela.

## Prova na cópia isolada (atualizada 16/12/2026, itens 4.1/4.2/4.3/4.5)

`harness-copia.mjs` (requer `@electric-sql/pglite` numa pasta
descartável, `NEXA_BACKUP_DIR` para o backup fora do git e
`NEXA_EMPRESA_REAL_UUID` confirmado fora do git). Expectativas
derivadas do manifesto/dados do backup — nenhuma contagem hardcoded.
Verificações PASS incluindo (contagem atual na execução de sexta, com as 74 migrations):

- Restore fiel e somas conferindo com o backup; passo 10 **recusa sem
  UUID confirmado** e é idempotente com ele; migrations sobre o
  `public` vazio; reconciliação com **diferenças zero**; só a empresa
  real no modelo novo e as de teste preservadas no legado; Essencial
  exato; sem política permissiva no `public` novo; RLS sem sessão = 0.
- **Rev11 §5.3 (decisivo)**: próximo nº de venda = maior histórico + 1,
  próximo cupom inicializado, pagamentos históricos sem líquido = 0,
  categorias formais = categorias dos produtos; e a **primeira venda
  nova sobre a cópia migrada** (proprietário autenticado, Essencial):
  número contínuo pelo contador, segundo envio idempotente sem
  duplicação, baixa de estoque, comprovante com o número semeado e
  cancelamento/reversão devolvendo o estoque. Stub da cópia:
  `extensions.pgcrypto` no prelude (no Supabase já existe).
- **Saldo histórico 7.3**: venda sintética fiado/parcial no legado
  (total 100, pago 40) importa com `remaining_amount = 60` e
  pagamento de 40, consultável pelo proprietário no Essencial via
  RLS, reconciliação de saldo com diferença zero, e checkout fiado
  **novo** do proprietário recusado pelo guard de plano (`crm`).
  Provado também em cópia sintética sem backup real em 16/12/2026
  (parcial, fiado integral sem pagamento fictício e troco).
- Legado revogado de anon/authenticated/service_role durante a
  retenção; passo 50 **recusa sem travas e com lista de UUIDs
  divergente**, e só exclui com retenção atestada + lista exata
  (provando o passo posterior sem executá-lo na janela).
- **Rollback funcional (4.2)** na segunda cópia, comparando antes do
  passo 10 × depois do rollback: tabelas, **todas as funções**,
  triggers (auth.users + user_profiles), políticas, RLS, grants de
  tabela e de schema **idênticos**; `auth.users` preservado (contagem
  e IDs); contagens/somas do legado integral. Funcional de verdade:
  trigger de cadastro dispara criando empresa+perfil, abertura de
  caixa como `authenticated`, leitura legada pelas políticas originais,
  RPC `adjust_stock` ajusta estoque e RPC `finalize_sale` cria
  venda+item com baixa de estoque. Rollback também **recusa sem
  cenário declarado**.
- Limite honesto: login antigo real não é testável sem hashes de
  senha (fora do backup lógico); valida-se o estrutural
  (`auth.users` preservado + trigger) e o funcional acima. Na janela,
  o login é conferido com o usuário real antes da liberação.

## Pendências da janela de virada (não executadas)

1. Confirmar no painel a integração GitHub desativada no oficial (ou
   apontada ao dev) — a API não expõe esse interruptor.
2. Backup novo imediatamente antes da janela (o sistema está em uso;
   vendas novas entram todo dia) e restore de prova desse backup.
3. Criar a conta **superadmin oficial nova** no Auth (senha nova fora de
   chat, MFA), trocar todas as credenciais, rodar o passo 30 com o UUID
   e conferir `platform_staff` (exatamente 1 ativo, autoridade única;
   promoção automática por e-mail foi removida na `202612150011`).
4. Definir vencimento da assinatura Essencial (R$ 100/mês) e dados do
   proprietário/contrato, se for cobrar pela plataforma.
5. Publicar Edge Functions com segredos oficiais, build com variáveis
   oficiais, Hostinger e validação pós-publicação (`docs/DEPLOYMENT.md`
   §4.7–4.8). Fiscal real e Pix automático seguem bloqueados.
6. Confirmar manualmente os UUIDs em
   `~/workspace/nexapdv-migracao-oficial/confirmacao-uuids.md` (empresa
   real + lista de teste) e regerar/conferir com o backup final do
   congelamento — os números mudam até sábado.
7. Passo 50 (exclusão definitiva do legado/testes) **só 7–14 dias após
   estabilidade comprovada**, com as travas do script e aprovação
   registrada — nunca no sábado da virada.
