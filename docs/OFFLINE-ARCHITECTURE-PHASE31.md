# Arquitetura Offline, Banco Local & Sincronização Confiável — Fase 31 (NexaPDV v1.20.0)

## 1. Fluxo Ponta a Ponta do Modo Offline
1. **Provisionamento & Operação Normal:** Terminal autentica online, sincroniza catálogo autorizado, preços, estoque de referência e política assinada (`offline_enabled`, `offline_max_hours`, `offline_max_sales`, `reserved_stock_buffer`), registrando `last_online_at` e o relógio monotônico local.
2. **Inicialização Offline (Desktop Electron):** `electron/main.cjs` inicia o runtime local empacotado (`.output/server/index.mjs` + `.output/public` via `http://127.0.0.1:<porta>` ou fallback estático `dist/index.html`) sem depender de `https://nexapdv.tech`.
3. **Venda Armazenada Localmente:** Antes da 1ª tentativa de registro, gera-se um UUID permanente `client_operation_id`. A operação é persistida no SQLite local (Desktop) ou IndexedDB (Web) isolada por `company_id`.
4. **Reconexão & Envio Idempotente:** Ao restabelecer a internet, `syncPendingOfflineOperations()` envia cada operação com o mesmo `client_operation_id` e `idempotency_key`. O índice único `uq_sales_company_client_operation_id` impede duplicidades mesmo em reenvios ou perda de resposta após gravação no servidor.
5. **Reconciliação de Estoque (Sem Sobrescrita Cega):** O estoque local é tratado apenas como referência. Se durante a sincronização o estoque central for menor que a quantidade vendida offline (por venda simultânea em outro caixa ou e-commerce), a venda é aceita sem perda financeira e a divergência é registrada em `offline_stock_divergences` para revisão auditada — nunca sobrescrevendo o saldo central com um número antigo.

## 2. Regras de Operação & Segurança Offline
- **Permitido Offline (com provisionamento válido):** Consulta de catálogo local, registro de vendas, pagamentos em dinheiro/maquininha POS independente, impressão de comprovantes não fiscais e movimentações locais autorizadas.
- **Bloqueado Offline (`assertOperationAllowedOffline`):** Confirmação automática de Pix, cobrança integrada com gateway online, emissão de NFC-e/NF-e sem contingência oficial, alterações administrativas/fiscais sensíveis, ativação de licenças e integrações externas.
- **Proteções de Segurança:** Zero senhas em texto puro no cache local; assinatura SHA-256 na política offline; trava contra retrocesso manual do relógio (`assertClockNotRolledBack`); preservação integral das vendas registradas mesmo se o prazo offline expirar; proibição de exclusão silenciosa da fila.
