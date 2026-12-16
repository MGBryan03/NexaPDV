# Implantação oficial — migração incremental do legado (Bar do Naldo)

Scripts da virada do Supabase oficial (`ynmigmkgvcdlzwhcoejn`, esquema
legado de 7 tabelas) para o modelo atual (64 migrations), desenhados a
partir do inventário somente leitura de 16/12/2026 e **testados sobre
cópia isolada descartável** (PGlite local, sem projeto Supabase pago).
Nada aqui foi aplicado no oficial. Procedimento geral: `docs/DEPLOYMENT.md` §4.

Decisões de Miguel (16/12/2026):

- As **8 empresas de teste podem ser excluídas** — na migração elas
  simplesmente não são copiadas; o schema legado isolado e o backup
  externo preservam tudo até a finalização aprovada na janela.
- **Bar do Naldo no plano Essencial (R$ 100/mês)**: módulos `pdv, sales,
  products, cash, settings, team`. Sem dashboard/relatórios, financeiro,
  CRM, compras ou integrações. Histórico preservado e consultável.

## Ordem dos passos

| Passo | Arquivo | Onde roda |
|---|---|---|
| 00 | `00-prelude-copia-local.sql` | Só na cópia local (stubs auth/vault/cron/net). **Nunca no oficial** |
| 01 | `01-export-backup.py` | Somente leitura no oficial (helper RO); backup fora do git |
| 02 | `02-restore-legado.mjs` | Cópia local: restore fiel do backup (prova) |
| 10 | `10-renomear-legado.sql` | Isola as 7 tabelas/funções legadas em `legado_oficial`, remove o trigger legado de signup, trava a empresa real (há testes com o mesmo nome "Bar do Naldo"; a real é a de maior volume de vendas) |
| — | `../migrations/*.sql` (64, em ordem) | Sobre o `public` vazio. Nunca sobre o legado sem o passo 10 |
| 20 | `20-dados-bar-do-naldo.sql` | Migra empresa/licença Essencial/perfil/caixa/produtos/estoque/vendas/itens/pagamentos preservando IDs e datas |
| 30 | `30-provisionamento-superadmin.sql` | Confere módulos do Essencial; registra `platform_staff` do superadmin novo (UUID via `implantacao.superadmin_user_id`) |
| 40 | `40-reconciliacao.sql` | Somente leitura: antes/depois, diferenças devem ser zero |
| 50 | `50-finalizar-excluir-legado.sql` | Derruba `legado_oficial` (exclui as 8 de teste). Exige confirmação explícita; só após reconciliação aprovada |
| 90 | `90-rollback-copia.sql` | Pré-virada/cópia: devolve o legado integral a `public` |

Executar 10–50 como **postgres** (SQL editor/psql). Nenhum trigger é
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
- Pagamento histórico: um por venda, `manual_registered`, não verificado
  por provedor (legado não tinha conciliação).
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

## Prova na cópia isolada (16/12/2026)

`harness-copia.mjs` (requer `@electric-sql/pglite` numa pasta
descartável e `NEXA_BACKUP_DIR` apontando para o backup fora do git):

- Restore fiel: 9 empresas, 229 produtos, 652 vendas,
  1.982 itens, 11 caixas, 4 movimentações, 2 perfis/auth, 9 políticas
  permissivas legadas reproduzidas.
- 64/64 migrations aplicadas sobre o `public` vazio.
- Reconciliação com **todas as diferenças zero**: Bar do Naldo com 225
  produtos, estoque 2.779, 648 vendas, 1.978 itens,
  8 caixas, 4 movimentações, 1 perfil, 648 pagamentos somando o mesmo
  total, 184 aberturas de estoque no ledger.
- Só 1 empresa no modelo novo; módulos exatos do Essencial; assinatura
  Essencial ativa; 5 cargos; `platform_staff` provisionado (usuário de
  teste da cópia); **zero políticas permissivas** no `public` novo;
  RLS: `authenticated` sem sessão vê 0 vendas.
- Idempotência: rodar 20/30 de novo não duplica nada.
- Passo 50 na cópia: exclusão limpa das 8 de teste e do legado,
  preservando integralmente o Bar do Naldo.
- Rollback na segunda cópia: legado integral de volta (9 empresas,
  652 vendas, somas idênticas).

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
6. Só então o passo 50 (exclusão definitiva do legado/testes), com
   reconciliação zerada e aprovação registrada.
