# Segurança Fiscal & Integração Real com Provedor — Fase 30 (NexaPDV v1.20.0)

## 1. Relatório da Auditoria da Emissão Simulada Anterior
Durante a auditoria de `supabase/functions/nexapdv-fiscal/index.ts`, foram identificados e removidos:
1. **`buildAccessKey44` (Chave de Acesso Local):** Gerava código numérico aleatório (`Math.random()`) sem transmissão à SEFAZ.
2. **`buildAuthorizedXml` (Protocolo e XML Fictícios):** Fabricava localmente `<nProt>1${UF}${Date.now().slice(-12)}</nProt>` com `<cStat>100</cStat>Autorizado o uso da NF-e / NFC-e</xMotivo>`, atribuindo `status = 'authorized'` sem autorização fiscal real.
3. **Cancelamento Local Fictício:** Fabricava localmente `<nProt>135...</nProt>` sem registro do evento `110111` em provedor credenciado.
4. **Ausência de Autenticação JWT e Permissão Fiscal:** Aceitava `company_id` diretamente do corpo da requisição sem validar o operador autenticado.

### Preservação Histórica & Ações de Regularização Contábil
- **Preservação Intacta:** Nenhum registro histórico em `fiscal_documents` foi excluído ou sobrescrito silenciosamente. Todos os documentos emitidos antes da Fase 30 foram marcados com `authorization_source = 'legacy_unverified'` e `verified_by_sefaz = false`.
- **Orientação Contábil Obrigatória:** Caso algum documento marcado como `legacy_unverified` tenha sido entregue a consumidor ou utilizado em escrituração:
  1. Consultar a chave de acesso no Portal Nacional da NF-e / SEFAZ Estadual para confirmar inexistência de protocolo oficial.
  2. Acionar o contador responsável pelo estabelecimento para avaliar emissão extemporânea de NFC-e/NF-e ou denúncia espontânea conforme a legislação da UF.
  3. Distinguir claramente nos comprovantes impressos no PDV entre **Comprovante Não Fiscal** e **DANFE / DANFE NFC-e Autorizado**.

---

## 2. Comparativo Técnico de Provedores Fiscais (NF-e 55 & NFC-e 65)

| Provedor | Cobertura & Modelos | Segurança & Certificados | Adequação ao NexaPDV (Multiempresa) |
|---|---|---|---|
| **Focus NFe** | NF-e (55), NFC-e (65), NFS-e, CT-e em todas as UFs | REST JSON/XML, Token por empresa, A1 em nuvem, webhooks assinados | **Alta** — API simples e madura para varejo/PDV multi-CNPJ |
| **PlugNotas (TecnoSpeed)** | NF-e (55), NFC-e (65), NFS-e, SAT/MFe | REST JSON, gestão centralizada de certificados A1, alta disponibilidade | **Alta** — Forte suporte fiscal e contingência NFC-e |
| **NFe.io** | NF-e (55), NFC-e (65), NFS-e | REST API, isolamento por empresa, webhooks | **Média/Alta** — Excelente para SaaS B2B com múltiplas filiais |
| **Webmania** | NF-e (55), NFC-e (65) | REST JSON, painel de homologação | **Média** — Boa opção para varejo simples |

---

## 3. Segurança de Certificados A1, Credenciais & Reforma Tributária (IBS/CBS)
- **Proteção de Certificados e Tokens:** Certificados `.pfx/.p12`, senhas e tokens de provedores ficam exclusivamente no backend / cofre do provedor fiscal. Nunca são versionados no Git, expostos no frontend ou empacotados no instalador Electron.
- **Reforma Tributária (IBS / CBS):** A tabela `products` já está preparada com `ibs_cst`, `ibs_rate`, `cbs_cst`, `cbs_rate` (além de `ncm`, `cest`, `cfop`, `csosn`, `pis_*`, `cofins_*`, `ipi_*`) e trava de validação contábil (`tax_validated_by_accountant`).

---

## 4. Checklist de Homologação Obrigatória (Antes de Liberar Produção)
Como não há provedor fiscal contratado ou credenciais de homologação configuradas neste ambiente, a emissão permanece **desabilitada por padrão** (`fiscal_enabled = false`, `active_provider_code = 'disabled'`). Para ativar:
1. Contratar provedor fiscal (ex.: Focus NFe / PlugNotas) e cadastrar `FISCAL_PROVIDER_<CODIGO>_HOMOLOGATION_URL` e `_TOKEN` nos Secrets do Supabase.
2. Registrar a empresa em `fiscal_providers` com `environment = 'homologation'` e `emission_enabled = true`.
3. Executar os 12 testes fiscais em ambiente oficial de homologação da SEFAZ.
4. Após validação do contador e aprovação técnica, registrar `production_approved = true` em `fiscal_settings`.
