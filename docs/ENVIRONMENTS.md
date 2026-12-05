# Matriz de Ambientes — NexaPDV

O NexaPDV opera com **três ambientes estritamente isolados**, cada um com banco de dados, credenciais, configurações e integrações próprias:

| Atributo | Desenvolvimento (`development`) | Homologação (`staging`) | Produção (`production`) |
| :--- | :--- | :--- | :--- |
| **Objetivo** | Novas alterações e correções | Testes e validações reais | Operações dos clientes |
| **Arquivo de Configuração** | `.env.development` (baseado em `.env.development.example`) | `.env.staging` (baseado em `.env.staging.example`) | `.env.production` (baseado em `.env.production.example`) |
| **Banco de Dados** | PostgreSQL/Supabase Local (`127.0.0.1:54322`) | Projeto Supabase dedicado de Homologação | Projeto Supabase dedicado de Produção |
| **Pagamentos (PIX / TEF)** | `sandbox` / simulador local | `sandbox` do gateway/PSP (sem liquidação real) | `live` (chaves reais por loja) |
| **Emissão Fiscal (NFC-e / NF-e)** | `homologacao` (mock local) | `homologacao` SEFAZ (`tpAmb = 2`, sem validade jurídica) | `producao` SEFAZ (`tpAmb = 1`) |
| **Notificações (WhatsApp / E-mail)** | `disabled` (bloqueado) | `sink` (redirecionado exclusivamente para `qa-homologacao@nexapdv.com.br`) | `live` (clientes reais) |

## Regras de Segurança (Guardrails)
1. **Bloqueio de cruzamento de ambiente (`src/config/environment.ts`)**: Mesmo que alguém copie variáveis de produção para um `.env` de Desenvolvimento ou Homologação, `getAppEnvironment()` e `assertSafeOutboundAction()` bloqueiam automaticamente disparos externos reais enquanto `VITE_APP_ENV !== "production"`.
2. **Dados sintéticos em Homologação**: Nenhum dump de produção com dados pessoais ou certificados A1 reais de clientes deve ser restaurado em Homologação sem anonimização prévia.
3. **Reprodução do zero**: Para recriar o banco de Homologação a partir das migrations versionadas:
   ```bash
   npx tsx scripts/provision-staging.ts
   ```
