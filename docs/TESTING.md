# Checklist de Testes & Homologação — NexaPDV

1. **Fluxo Público:** Acessar `/` → verificar redirecionamento para `/site` → testar simulador de PDV → clicar em *Cadastrar Empresa* (`/auth?mode=up`).
2. **Onboarding:** Fazer login → acessar `/onboarding` → salvar dados da loja e importar planilha CSV modelo.
3. **Operação PDV:** Abrir caixa (`/caixa`) → registrar venda no `/pdv` (PIX, Dinheiro, Fiado) → conferir impressão do cupom.
4. **Assinatura & SuperAdmin:** Gerar fatura PIX em `/minha-assinatura` → aprovar no `/superadmin` → verificar auditoria.
5. **Segurança RLS:** Confirmar que um usuário comum não consegue acessar `/superadmin` nem ler dados de outra empresa.
