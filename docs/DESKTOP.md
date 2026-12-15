# Aplicativo Desktop Windows — NexaPDV

## Recursos Nativos
- Execução dedicada em janela própria sem barras do navegador.
- Comunicação direta com impressoras térmicas **58mm e 80mm** (impressão silenciosa sem diálogo de confirmação).
- Gerenciamento da estação local via componente `DesktopStationPanel` nas configurações da empresa.

## Atualizações — distribuição manual (pré-piloto §4.6, 15/12/2026)

Alternativa escolhida enquanto não há certificado de assinatura de
código homologado: **atualização automática desativada**
(`AUTO_UPDATE_ENABLED = false` em `electron/main.cjs`; sem bloco
`publish` no `electron-builder.yml`, nenhum feed `latest.yml` é
gerado; `verifyUpdateCodeSignature: false` só existe nesta condição).
O app não verifica, não baixa e não instala nada sozinho; o botão
"Verificar Atualização" informa a distribuição manual. Versões novas
são entregues pelo instalador oficial, instaladas pelo operador com a
loja fechada/caixa encerrado, conferindo a versão exibida na estação.

Para reativar o update automático (homologação futura, fora de código
agora): contratar certificado de assinatura, assinar instalador e
executável, mudar `verifyUpdateCodeSignature` para `true`, publicar o
feed assinado em HTTPS, testar em Windows limpo (instalar versão N,
atualizar para N+1, rollback) e só então ligar `AUTO_UPDATE_ENABLED`.
