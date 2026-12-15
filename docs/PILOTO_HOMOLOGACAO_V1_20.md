# Protocolo e Diário de Projeto Piloto — NexaERP / NexaPDV v1.20.0 (Etapa 40.16)

## 1. Premissas e Governança do Piloto
- **Estabelecimento piloto:** Estabelecimento autorizado expressamente pelo responsável (ex.: Bar do Naldo, após conclusão integral das etapas de migração e recuperação 40.4–40.6).
- **Canal de release:** `release_channel = 'pilot'` atribuído exclusivamente à empresa piloto no painel Super Admin, mantendo demais clientes em `stable`.
- **Janela de referência inicial:** **7 a 14 dias** de funcionamento comercial real, prorrogável automaticamente caso o volume de operações seja baixo ou surjam falhas que exijam correção e nova validação.
- **Regra de encerramento:** O decurso de 7 ou 14 dias **não** aprova o piloto automaticamente. O piloto só é encerrado quando **todos os critérios objetivos da Seção 3** estiverem cumpridos.

---

## 2. Matriz de Acompanhamento Diário (10 Indicadores)

| # | Indicador | O que Observar na Operação Real | Como Conferir |
| :---: | :--- | :--- | :--- |
| 1 | **Vendas** | Operações concluídas corretamente, itens, descontos e formas de pagamento sem duplicidade. | Histórico de vendas e amostra diária de comprovantes. |
| 2 | **Estoque** | Divergências entre saldo físico e sistema; movimentações de entrada, saída e cancelamento. | Kardex (`stock_movements`) e conferência de itens de alto giro. |
| 3 | **Caixa** | Diferenças no fechamento (quebra/sobra), sangrias, suprimentos e fundo de troco. | Relatório de fechamento de cada turno (`cash_sessions`). |
| 4 | **Impressão** | Falhas de comunicação, cortes indevidos ou necessidade de reimpressão. | Registro operacional no balcão (58mm / 80mm / A4). |
| 5 | **Usabilidade** | Dificuldades dos operadores, cliques excessivos, dúvidas repetidas ou erros de digitação. | Observação direta e perguntas rápidas aos operadores no fim do dia. |
| 6 | **Desempenho** | Lentidão na busca de produtos, finalização de venda ou abertura de relatórios. | Tempo percebido no PDV e logs de latência. |
| 7 | **Financeiro** | Compatibilidade entre total vendido, pagamentos recebidos e lançamentos financeiros. | Confronto entre Fechamento de Caixa × Fluxo Financeiro. |
| 8 | **Offline** | Operações pendentes na fila local (quando habilitado) e sincronização ao voltar a rede. | Fila de sincronização sem itens presos ou duplicados. |
| 9 | **Integrações** | Pedidos externos e eventos com falha de processamento ou reserva de estoque. | Painel de pedidos externos e `saas_system_logs`. |
| 10 | **Suporte** | Chamados abertos e problemas recorrentes durante a rotina comercial. | Central de Suporte (`saas_support_tickets`). |

---

## 3. Critérios Objetivos de Aprovação do Piloto
O piloto somente poderá ser considerado **APROVADO** quando, ao final da janela acompanhada:
1. **Zero incidentes críticos (P1)** abertos ou recorrentes nos últimos 5 dias consecutivos de operação.
2. **100% dos fechamentos de caixa** reconciliados sem divergência causada por erro de cálculo do sistema.
3. **Integridade de estoque e financeiro** validada sem perda ou duplicidade de transações.
4. **Aceite operacional** do responsável e dos operadores do estabelecimento piloto sobre estabilidade e usabilidade.

---

## 4. Registro de Execução do Piloto (Preencher Durante a Operação)
- **Estabelecimento autorizado:** ___________________________
- **Autorização formal obtida em:** ____/____/2026
- **Início da operação piloto:** ____/____/2026
- **Data mínima prevista (D+7 / D+14):** ____/____/2026
- **Incidentes encontrados e corrigidos:** ___________________________
- **Parecer final:** [ ] Aprovado para expansão controlada  |  [ ] Prorrogado para ajustes
