# Auditoria de Integridade Comercial, Estoque, Compras & Financeiro — Fase 32 (NexaERP / NexaPDV v1.20.0)

## 1. Ciclo Comercial Integrado e Reconciliado
1. **Compra com Fornecedor (`purchase_orders`):** Cria o pedido e registra o custo negociado **sem alterar o estoque**.
2. **Recebimento (`purchase_receipts` + `apply_stock_movement_tx`):** Permite recebimento parcial ou integral com registro de divergências, bloqueia recebimento duplicado (`UNIQUE(company_id, receipt_key)`), atualiza o **Custo Médio Ponderado** e gera a obrigação em Contas a Pagar.
3. **Venda Presencial ou Online (`checkout_sale_v2` / `sales`):** Registra atomicamente cabeçalho, itens, quantidades, preços, descontos rateados em centavos (`allocateDiscountCents`), pagamentos, baixa no `stock_ledger`, sessão de caixa e custo histórico congelado (`unit_cost_at_sale`). Operações externas (Pix gateway / NFC-e) possuem estados próprios e nunca deixam uma venda pela metade.
4. **Recebimento do Pagamento & Caixa (`cash_registers` / `financial_settlements`):**
   - Sessões de caixa independentes por operador/terminal; bloqueio por trigger (`trg_guard_closed_cash_register_session`) contra lançamentos em sessões encerradas.
   - Dinheiro físico compõe a gaveta (`saldo inicial + vendas dinheiro + suprimentos - sangrias - devoluções dinheiro`); Pix, cartão e fiado não inflam o dinheiro físico da gaveta.
   - Baixas parciais/integrais de títulos registram principal, juros, multa e desconto sem baixa duplicada (`UNIQUE(company_id, settlement_key)`).
5. **Cancelamentos, Devoluções & Fidelidade (`sale_reversals` / `loyalty_ledger`):**
   - Cancelamento integral ou parcial exige permissão e motivo, preserva o histórico, devolve ao estoque apenas itens revendáveis (`resellable`) e separa itens avariados (`damage`), além de estornar pontos/cashback concedidos (`reversal`).

## 2. Definições Padronizadas (Dashboard, Relatórios, Fluxo de Caixa & DRE Gerencial)
- **Faturamento Bruto:** Soma dos subtotais de vendas não canceladas no período (regime de competência).
- **Deduções / Cancelamentos:** Descontos comerciais concedidos e vendas canceladas/devolvidas.
- **Receita Líquida:** `Faturamento Bruto - Descontos - Devoluções`.
- **CMV (Custo das Mercadorias Vendidas):** Soma de `(quantidade_líquida * unit_cost_at_sale)` congelado no instante de cada venda.
- **Lucro Bruto & Margem:** `Receita Líquida - CMV` e `(Lucro Bruto / Receita Líquida) * 100`.
- **Fluxo de Caixa vs. DRE Gerencial:**
  - A **DRE Gerencial** opera por **competência** (momento da venda/despesa) e exibe aviso explícito caso existam itens sem custo cadastrado (`has_uncosted_items_warning`). Não substitui escrituração contábil oficial assinada por contador.
  - O **Fluxo de Caixa** separa valores previstos, efetivamente recebidos, efetivamente pagos, recebíveis futuros e obrigações pendentes — sem duplicar receita entre a venda e a baixa do título e sem tratar transferências entre contas (`is_transfer = true`) como receita.

## 3. Protocolo de Reconciliação de Dados (`run_commercial_integrity_audit`)
- Executa verificação somente leitura de vendas sem itens, itens órfãos, divergência entre pagamentos e totais, estoque negativo, pedidos externos duplicados, cancelamentos sem estorno e itens vendidos abaixo do custo.
- **Regra de Governança:** Nenhuma anomalia histórica é corrigida automaticamente sem gerar evidência auditável, snapshot de backup e autorização explícita do administrador.
