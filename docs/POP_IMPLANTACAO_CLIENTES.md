# Procedimento Operacional Padrão (POP) — Implantação de Novos Clientes
**Produto:** NexaERP / NexaPDV (v1.20.0+)  
**Objetivo:** Padronizar a entrada de novos estabelecimentos de forma repetível, auditável e independente de improviso técnico.

---

## Fluxo Oficial em 10 Etapas

### 1. Levantamento Comercial (Pré-Venda / Triagem)
- **Ação:** Mapear o perfil operacional do cliente antes de fechar proposta.
- **Checklist obrigatório:**
  - Segmento de atuação (mercearia, lanchonete, padaria, varejo geral, etc.).
  - Quantidade de caixas/terminais simultâneos e usuários previstos.
  - Equipamentos existentes (PC Windows, leitor de código de barras HID, impressora térmica 58mm/80mm, balança, gaveta).
  - **Filtro de bloqueio (Etapa 40.2):** Confirmar se o cliente exige **emissão fiscal obrigatória imediata (NFC-e / NF-e)** ou **periféricos físicos ainda não homologados**. Caso exija, **não fechar venda imediata**; encaminhar para fila de espera/homologação.

### 2. Contratação
- **Ação:** Formalizar plano, valores e escopo de responsabilidade.
- **Checklist obrigatório:**
  - Definir plano compatível apenas com módulos **Disponíveis** na versão vigente (ex.: *NexaPDV Essencial* ou *NexaPDV Pro*).
  - Registrar taxa de implantação, valor mensal, data de vencimento e limites (caixas/usuários).
  - Deixar explícito em proposta/contrato o que está ativo e o que está em homologação.

### 3. Cadastro da Empresa (Via Painel Super Admin)
- **Ação:** Criar o ambiente comercial do estabelecimento sem usar SQL Editor manual.
- **Checklist obrigatório:**
  - Cadastrar dados cadastrais da empresa no **Super Admin**.
  - Definir `release_channel = 'stable'` (ou `'pilot'` apenas com autorização expressa).
  - Ativar licença/assinatura com data de vencimento e registrar justificativa na auditoria.
  - Criar o usuário **Administrador** inicial do estabelecimento.

### 4. Importação de Produtos e Cadastros Base
- **Ação:** Popular catálogo, preços, custos e estoque inicial.
- **Checklist obrigatório:**
  - Solicitar planilha CSV/Excel padrão do cliente (nome, código interno/SKU, código de barras EAN, preço de venda, custo e estoque atual).
  - Validar duplicidades, códigos de barras com zeros à esquerda e valores numéricos antes de importar.
  - Conferir amostra de 10 produtos importados (preço, margem e saldo).

### 5. Configuração dos Usuários e Permissões
- **Ação:** Cadastrar a equipe operacional e aplicar o princípio do menor privilégio.
- **Checklist obrigatório:**
  - Criar contas individuais para cada operador/gerente (proibido compartilhar senha).
  - Atribuir perfis (`admin`, `gerente`, `operador`) e limites de desconto/cancelamento.
  - Orientar cada usuário a alterar a senha no primeiro acesso.

### 6. Instalação e Configuração de Estações
- **Ação:** Preparar os computadores/terminais do estabelecimento.
- **Checklist obrigatório:**
  - Configurar acesso Web (navegador atualizado + atalho na área de trabalho) e/ou instalar o app Windows (`NexaPDV-Setup-*.exe`) quando aplicável.
  - Testar leitor de código de barras USB/HID no campo de busca do PDV.
  - Configurar impressão de comprovante não fiscal (A4 ou cupom 58mm/80mm).

### 7. Treinamento Operacional
- **Ação:** Capacitar responsáveis e operadores nos fluxos diários.
- **Roteiro mínimo (60–90 min):**
  1. Abertura de caixa e conferência de fundo de troco.
  2. Registro de venda no PDV (leitor, busca por nome, desconto, pagamento misto).
  3. Cancelamento/devolução controlada (fluxo gerente/admin).
  4. Sangria, suprimento e fechamento cego de caixa.
  5. Cadastro rápido de produto, entrada de compra e consulta de estoque/relatórios.

### 8. Homologação Assistida (Teste Antes de Virar a Chave)
- **Ação:** Executar roteiro completo de testes reais no ambiente do cliente e limpar dados de teste ao final.
- **Checklist obrigatório:**
  - [ ] Abrir caixa -> realizar venda em dinheiro e Pix/cartão -> conferir comprovante.
  - [ ] Realizar cancelamento/estorno e validar retorno do item ao estoque.
  - [ ] Fechar caixa e validar quebra/sobra zero.
  - [ ] Remover/cancelar vendas de teste e reajustar estoque inicial antes da abertura.

### 9. Entrada em Operação (Go-Live)
- **Ação:** Liberar o estabelecimento para atendimento real ao público.
- **Checklist obrigatório:**
  - Confirmar saldo inicial real do caixa e estoque conferido.
  - Entregar contato e canal de abertura de chamados (**Aba Suporte** no sistema).
  - Registrar data e hora oficial de entrada em operação no histórico administrativo.

### 10. Acompanhamento Pós-Implantação (Primeiros 7 a 15 Dias)
- **Ação:** Monitorar estabilidade e sanar dúvidas operacionais antes de encerrar a implantação.
- **Checklist obrigatório:**
  - **D+1 (24h):** Conferir primeiro fechamento de caixa e eventuais divergências.
  - **D+3:** Verificar dúvidas de operadores, lentidões ou erros nos logs do sistema.
  - **D+7 / D+15:** Validar relatórios financeiros/estoque com o responsável e encerrar o checklist de implantação.

---

## Critério de Aceite da Implantação
Uma implantação só é considerada **concluída** quando todas as etapas de **1 a 9** estiverem marcadas e o acompanhamento **D+1 / D+7** não apresentar pendências bloqueantes.
