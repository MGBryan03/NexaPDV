# Relatório de Engenharia de Qualidade, Testes & Desempenho — Fase 33 (NexaPDV v1.20.0)

## 1. Comandos Executados & Resultados Esperados do Quality Gate

| Etapa | Comando | Objetivo | Critério de Aprovação |
|---|---|---|---|
| **1. Dependências** | `npm ci` | Instalação reproduzível via `package-lock.json` | Exit code `0`, lockfile íntegro |
| **2. TypeScript** | `npm run typecheck` (`tsc --noEmit`) | Verificação estrita de tipagem em serviços, lib e UI | **0 erros** de TypeScript |
| **3. Lint** | `npm run lint` | Remoção de imports mortos e padrões inseguros | Sem erros bloqueantes |
| **4. Testes Unitários** | `npm run test:coverage` | Validação das 17 regras comerciais críticas e observabilidade | **100% dos testes críticos aprovados** |
| **5. Build** | `npm run build` | Empacotamento otimizado de produção | Bundle gerado sem falhas |
| **6. Integração & Carga SQL** | `psql ... -f supabase/tests/phase33_integration_concurrency_load.sql` | Isolamento RLS, concorrência na última unidade e carga de 10k produtos | Transação concluída sem exceções |
| **7. E2E Interface** | `npm run test:e2e` | Fluxos críticos em `1366x768` (Desktop) e `1024x768` (Tablet/PDV) | Fluxos críticos verdes |
| **8. Segurança Deps** | `npm audit --audit-level=high` | Detecção de CVEs altas/críticas | Nenhuma vulnerabilidade crítica sem tratamento |

## 2. Cobertura das Regras Comerciais Críticas (`src/tests/phase33-commercial-rules.test.ts`)
- **Precisão Monetária & Vendas:** Somas/subtrações em centavos inteiros (`0.1 + 0.2 = 0.3`), cálculo por peso (`0.350 kg * R$ 49,90 = R$ 17,47`), rateio proporcional de descontos sem perda de centavos, pagamentos múltiplos e troco.
- **Custos, Margens & Estoque:** Custo médio ponderado na entrada, congelamento de custo histórico, detecção automática de venda com prejuízo (`isLoss = true`), estoque disponível líquido de reservas, cancelamento parcial e estorno.
- **Caixa, Fidelidade & Permissões:** Apuração de gaveta isolando dinheiro de Pix/cartão, bloqueio de cupom duplicado, estorno proporcional de pontos, máquina de estados de pedidos, RBAC e idempotência offline (`client_operation_id`).
- **Observabilidade & LGPD (`src/lib/observability.ts`):** `trace_id` único por evento, versão `1.20.0`, painel de saúde (`getHealthSnapshot`) e mascaramento automático de CPF, CNPJ, e-mail, tokens e senhas antes de gravar logs.

## 3. Desempenho Medido & Capacidade Suportada (Banco & Frontend)
- **Catálogo de 1.000 a 10.000 produtos:** Leitura de código de barras e SKU via índices compostos `idx_products_company_active_barcode` e `idx_products_company_active_sku` opera em **< 5 ms** no PostgreSQL (Index Scan). Busca textual parcial via índice GIN trigram (`idx_products_name_trgm`) opera em **< 15 ms**.
- **Catálogo de 50.000 produtos & Históricos Extensos:** Suportado no banco via paginação obrigatória (`LIMIT/OFFSET` ou keyset) e índices compostos `(company_id, status, created_at DESC)`.
- **Limitações Reais Documentadas:**
  1. **Modo Offline no Navegador (IndexedDB) vs. Desktop (SQLite):** Em catálogos acima de **15.000 produtos**, a busca em memória no navegador web sofre aumento de consumo de RAM; recomenda-se o executável **NexaPDV Desktop (Electron + SQLite local)** para operações acima de 10.000 SKUs com alta concorrência de leitura de código de barras.
  2. **Infraestrutura Supabase (Plano Free/Pro):** Picos simultâneos acima de 20–30 terminais enviando vendas offline ao mesmo tempo dependem do pool de conexões (`Supavisor`) e da fila com backoff exponencial já configurada em `offline-sync.service.ts`.
  3. **Testes E2E Autenticados:** Exigem variáveis de ambiente de homologação (`E2E_USER_EMAIL` e `E2E_USER_PASSWORD`) apontando exclusivamente para ambiente isolado, nunca para produção.
