# QA visual 17/12/2026 — resposta item a item

Base: `main a121ea6` (v1.20.0, 69 migrations). Correções de código demonstradas,
sem feature nova, sem migration nova e sem tocar o Supabase oficial. Dados de
teste não foram apagados.

## Corrigidos no código

1. **Faixa dev/versões** — faixa sticky com espaçamento correto; versão única
   em `src/lib/app-version.ts` (= `package.json`, teste confere); removido
   `v2.3.0`; título do PDV não usa mais “PDV 2.0” como versão.
2. **Sincronizando/carregamento/autofill** — indicador com guarda de
   reentrância, timeout e estado de erro; não sincroniza fila vazia; Caixa,
   Vendas, Usuários e PDV mostram skeleton em vez de tela vazia/zerada;
   `autoComplete` correto em login e desligado em PIN/CSC/token.
3. **Menu Essencial do superadmin** — faixa violeta explica que superadmin vê
   todos os módulos para teste e que o cliente vê só o plano contratado;
   badge da Ajuda não pisca mais; labels sem truncar (atalhos só em `2xl`).
4. **Produtos duplicados** — dado de teste, mas a tela agora marca
   “EAN/SKU duplicado” e o ranking do dashboard agrupa cadastros de mesmo nome.
5. **PDV** — altura desconta faixa/cabeçalho (`100dvh`), cupom com rolagem
   interna e Finalizar visível; botões do cupom com `aria-label`.
6. **Dashboard** — top produtos agrupados; estoque parado exclui produto com
   venda no período; delta com anterior zero mostra “sem base anterior”, não
   +100%; e-mail de operador mascarado.
7. **Mix de pagamento** — Dashboard e Relatórios já consomem os mesmos
   indicadores oficiais (`sale_payments`); divergência do QA era período/fonte
   de leitura. Vendas agora exibe as modalidades reais dos splits, não só a
   modalidade principal legada.
8. **Categorias/ícones** — categorias usadas em produtos aparecem na aba como
   “Em uso”; botões de ícone com `aria-label`/`title` (Produtos, PDV, CRM).
9. **Vendas** — número principal é o do cupom (registro interno só como
   referência quando difere); “Emitir NFC-e” só aparece com fiscal habilitado
   (DANFE existente continua); reversão com PIN rotulada “Reverter (PIN gerente)”.
10. **Caixa** — aviso de turno aberto há 24h+; contadores mostram “…” durante
    a carga, não zero; **fechamento cego esconde esperado/composição/diferença
    de todos enquanto aberto**, inclusive proprietário/gerente.
11. **Financeiro** — líquido = bruto − taxas (legado com `net_amount` zerado é
    normalizado na leitura); botão Atualizar mostra estado “Atualizando…”.
12. **Relatórios** — mesma fonte oficial do Dashboard (item 7).
13. **CRM/Compras/Pedidos** — telefone com máscara; Pedidos Online com
    skeleton, erro com retry e empty-state explicando White Label/Enterprise.
14. **Equipe** — Deslogar desabilitado com 0 sessões; troca de cargo pede
    confirmação visível antes de aplicar.
15. **Assinatura** — renovação automática rotulada “gera a fatura; Pix manual”;
    cupons de exemplo removidos do placeholder; cartão/boleto desabilitados
    “em breve” (não homologados); preço anual já estava correto.
16. **Superadmin Planos** — formulário nasce do catálogo (Pro R$ 159,90, não
    149,90), preços em formato PT-BR com parse de vírgula.
17. **Fiscal** — CNPJ mascarado, IE sanitizada, decimais PT-BR, CSC sem
    autofill de e-mail; documentos exibem ambiente Homologação/Produção.
18. **Integrações** — URLs com `type=url`/`autoComplete=off` (sem e-mail
    autofill), WhatsApp mascarado; rota segue gateada por plano (superadmin
    vê por bypass explicado no item 3).
19. **Implantação** — checklist deriva de estado real (empresa/plano, Pix,
    produtos, vendas), contadores rotulados separadamente, telefone mascarado.
20. **Config da empresa** — modal não foca/seleciona o nome ao abrir.
21. **Ajuda** — badge sem piscar; manuais filtrados por cargo (Caixa não vê
    manual de módulo inacessível).
22. **Superadmin** — KPI aguardando inclui faturas pendentes; cidade do
    recebedor Pix normalizada sem acento/caixa alta ao digitar; e-mail de
    auditoria mascarado; confirmar/recusar fatura exige justificativa de
    verdade (repetição tipo `111…` recusada).
23. **Auditoria** — pares duplicados no mesmo segundo exibidos uma vez;
    ações com rótulo PT-BR; justificativa significativa no fluxo de fatura.
24. **Site** — encoding `?` corrigido na origem e guarda de encoding ampliada
    para pegar acento perdido; status sem “100% Online”; demo começa vazia;
    “Entrar” já logado vai ao PDV.
25. **Caixa (menu)** — gating já estava correto; mantido.
26. **Caixa de outro operador** — PDV explica terminal/horário e o que fazer;
    tela de Caixa avisa que a sessão é de outro operador.
27. **Permissões Caixa** — sangria/suprimento desabilitados em caixa de outro
    operador (UI alinhada à RPC); reversão é por PIN do gerente e agora está
    rotulada assim.

## Só dado de teste (não apagado)

- Produtos duplicados, cliente fake, faturas legadas R$ 49,90/R$ 89,90,
  vencimento distante da assinatura de teste, notas NFC-e de homologação
  antigas, empresa órfã de teste, turno aberto há 3 dias, cupons repetidos
  legados e QR com recebedor pessoal de teste. O código agora sinaliza/
  explica esses casos em vez de escondê-los.

## Achado P0 da virada corrigido na implantação

O mapeamento de números achou que o script `20-dados-bar-do-naldo.sql` não
semeava `company_sale_counters` nem `receipt_settings.next_receipt_number`:
a primeira venda nova tentaria #1 e falharia por unicidade. Corrigido no
script 20 (contadores = maior número + 1, categorias formais a partir do
texto legado, `net_amount` do pagamento histórico) e na reconciliação 40
(`proximo_numero_venda/cupom`, `categorias`, `pagamentos_sem_liquido` devem
conferir: próximo = maior + 1 e sem líquido = 0). Sem migration nova; o
harness de sexta precisa rodar com o script atualizado.

## Pendentes de decisão do Miguel (não inventados)

- Janela de idade/turno para reversão além do PIN do gerente (hoje: PIN sem
  janela). Definir regra comercial antes de travar no banco.
- ~~Backend via RPC direta~~ **FECHADO na migration 70**
  (`202612170002_audit_qa_backend_locks`, decisão do Miguel 17/12: antes da
  virada): cego aberto mascarado para todos, Financeiro sem gaveta alheia,
  reversão só com caixa próprio, rate-limit do PIN antes da validação com
  tentativa persistida, fiscal/CSC só superadmin Nexa, justificativa
  significativa no banco (fatura/assinatura/inspeção) e PIN do gerente fora
  de `companies` (tabela privada + `has_manager_pin()`). Prova por cargo em
  PG real: `scripts/billing-rev8-real-pg.mjs` cenários QA70. Residual: RLS
  company-wide de vendas/pagamentos permite reconstruir o esperado somando
  `sale_payments` via PostgREST — restringir select impacta
  vendas/relatórios e fica como decisão posterior.
- PII completa no console superadmin além do e-mail de auditoria, empresa
  órfã ativa e AAL1 sem 2FA: política de exibição/2FA obrigatório é decisão
  do Miguel; o console já sinaliza AAL1 e oferece ativar 2FA.
- Compras vazia com estoque sem origem: origem é dado/importação; empty-state
  explicativo pode entrar sem migration se ele quiser.

## Testes

- Novo `src/test/qa-visual-2026-12-17.test.ts` (versão, justificativa,
  máscaras, delta sem base, fechamento cego/movimento de outro caixa).
- Guarda de encoding ampliada e verde.
- Typecheck, suíte completa, lint e build: números no relatório da entrega.
