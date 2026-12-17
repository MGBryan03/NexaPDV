# QA matriz plano × cargo — 17/12/2026

Perfis criados e provados em PostgreSQL descartável com sessões
`authenticated` reais: 4 planos (Essencial, Pro, Business, Enterprise) ×
5 cargos (proprietário, Gerente, Financeiro, Estoquista, Caixa) +
superadmin. Script: `scripts/billing-rev8-real-pg.mjs` — **230/230 PASS**
(141 checks novos desta matriz). Front provado por vitest
(`src/test/qa-matrix-front.test.ts`, 23 testes) + suíte completa.
A página do Miguel no Chrome não é necessária para esta prova; ela serve
para a conferência visual final.

## Matriz de acesso (menu/rota e backend concordando)

| Tela/módulo | Plano | Proprietário | Gerente | Financeiro | Estoquista | Caixa |
|---|---|---|---|---|---|---|
| PDV, Vendas, Caixa | todos | ✓ | ✓ | — | — | ✓ (só o próprio caixa) |
| Produtos/estoque | todos | ✓ | ✓ | — | ✓ (sem custo) | — |
| Equipe | todos (matriz/personalizado Pro+) | ✓ | limitado | — | — | — |
| Dashboard, Relatórios | Pro+ | ✓ | ✓ (sem lucro) | ✓ | — | — |
| Financeiro, Compras, CRM/fiado | Business+ | ✓ | ✓ (sem lucro/pagar) | ✓ | só Compras físico | só CRM consulta/baixa |
| Operação do segmento | Business+ + concessão | ✓ | ✓ | — | — | ✓ |
| Pedidos online | Enterprise | ✓ | ✓ | — | ✓ | ✓ |
| Integrações/API | Enterprise | ✓ | — | — | — | — |
| Fiscal | nenhum card | — | — | — | — | — (só superadmin Nexa) |
| Assinatura | todos | escreve | consulta | — | — | — |
| Implantação, Suporte | todos | ✓ | consulta/suporte | suporte | suporte | suporte |

Superadmin: acesso total em qualquer plano/cargo, exceto documento
fiscal real, bloqueado para todos até provedor homologado.

## Falhas achadas e corrigidas

### Backend — migration 71 (`202612170003_qa_matrix_backend_locks`, só dev)
- Gerente virava proprietário por UPDATE direto em `company_roles`
  (slug) e convite direto com cargo de proprietário: escrita direta
  revogada, slug/empresa/`is_system` imutáveis, convite só por RPC
  limitada ao ator.
- Fechamento cego desligável por UPDATE direto em `cash_sessions`:
  escrita direta revogada, campos estruturais travados; leitura de
  sessões/movimentos/pagamentos de venda só operador ou gerencial.
- Dashboard/relatórios sem gate de plano e Caixa vendo CMV/lucro:
  gate `relatorios` Pro+ + cargo; custo só com permissão de
  custo/lucro. Financeiro/DRE/fluxo com gate `financeiro` Business+.
  Views de fatos/estoque com custo mascarado sem permissão.
- Terminais gerenciáveis por qualquer membro e seed de 2 terminais
  quebrando Essencial: gerenciar só quem configura; seed até o limite
  do plano.
- Compras: Gerente/Estoquista criavam/aprovavam e geravam contas a
  pagar sem permissão de fornecedores: criar/aprovar/cancelar só
  `can_manage_suppliers`; recebimento físico não gera payable sem
  autoridade financeira (RPC `confirm_purchase_receipt_payable`).
- Escrita direta de quem só vende em créditos, ledger, gift cards,
  fidelidade, transações de pagamento, estoque e inutilização fiscal:
  revogada; RPCs transacionais novas com plano+cargo. Saldos de
  cliente só por RPC; Pix direto só pendente.
- Integrações pós-downgrade continuavam operando e segredo legível:
  alterar/ativar exige Enterprise, outbox para na entrega sem plano,
  segredos server-only.
- `allocate_next_receipt_number` queimável por qualquer membro: só
  quem vende. Seed de taxas só quem configura.

### Frontend e detalhes visíveis
- Caixa alterava configuração da empresa/comprovante, inclusive chave
  Pix: gate `canConfigureCompany`; caixa só imprime.
- Compras sem subgate (custo para estoquista, pagar/aprovar, financeiro
  recebendo mercadoria) e CRM sensível sem subgate (limite de fiado,
  débito/cashback/pontos, cupons, anonimização): subgates por flag.
- Comprovante de sangria imprimia telefone/Pix/endereço fixos de um
  cliente real para qualquer empresa: lê `receipt_settings`/empresa.
  Placeholders com dados reais trocados por exemplos genéricos.
- Página de download prometia instalador/auto-update inexistentes:
  reescrita honesta (homologação/piloto acompanhado).
- Lucro/margem/DRE para Gerente sem `can_view_profits`; CSV de
  produtos entregando custo ao estoquista; gerente sem consultar
  assinatura contra a regra escrita; licença suspensa sem desabilitar
  escrita; flag demo em `localStorage` furando plano; guardas internos
  divergentes do menu; rotas sensíveis montando durante loading;
  resíduo de downgrade em abas/modal de pagamento; consultas fiscais
  disparando para cliente.
- Atalhos exibidos que não funcionavam (Alt+letra, F12, F8/F9/F10,
  remapeamento de pagamento), enums crus em inglês, loading/empty
  faltando, status "Online" fixo no site, comparativo de planos com
  preço duplicado divergente, preços sem milhar, fonte com host errado
  nunca carregando, página de erro em inglês, percentuais/máscaras,
  confirmações nativas, títulos de aba e pluralização.

## Residuais e decisões pendentes (não inventados)
- `sales` e `products.cost` seguem leitura company-wide: fechar exige
  view/RPC de catálogo sem custo e migração de chamadores (estrutural,
  pós-virada). A tela já não mostra custo sem permissão.
- Recebimento de compra por estoquista/gerente registra obrigação sem
  payable; financeiro confirma pela RPC nova, mas falta botão/tela.
- Leitura histórica de financeiro/compras pós-downgrade bloqueada por
  plano (coerente com "acesso = plano contratado").
- Limite de usuários por plano sem teto no catálogo/UI; novo terminal
  por quem vende abaixo do limite; caixa vendo histórico fechado de
  outros na UI; estoquista confirmando pagamento manual em pedidos
  online; suporte `nexa_support` com `view_pii` — confirmar intenção.
- `get_my_permissions` ainda não expõe
  `can_manage_suppliers/can_pay_suppliers/can_manage_subscription`;
  front deriva da matriz canônica e o banco é a autoridade.

## Sexta/sábado
Contagens atualizadas para **71 migrations / 230 checks** no harness,
CI e roteiros. Harness de sexta roda às 71 com o script 20 atualizado;
sábado o runner aplica as 71 em ordem, sem etapa nova na janela.
