# Impressão térmica — diagnóstico 21/12/2026 e homologação

## Resolução padronizada da bobina

A largura efetiva é resolvida em um único lugar
(`src/lib/receipt-paper.ts`) e usada em venda, segunda via, caixa/
sangria, DANFE NFC-e, pré-visualização e teste físico:

1. nome de impressora POS-58/58mm/MTP/mini força **58mm**;
2. preferência da estação escopada por **empresa + impressora**;
3. `receipt_settings.paper_width` da empresa no banco;
4. sem configuração, padrão **58mm**.

As chaves antigas genéricas `nexapdv:paper-width` e
`nexapdv:pos58-profile` são ignoradas e removidas. Elas não podem
mais transformar uma empresa salva em 58mm numa impressão 80mm, nem
vazar entre empresas/impressoras no mesmo navegador. A calibração
POS-58 também é escopada por empresa + impressora.

80mm continua disponível somente quando selecionado explicitamente
para uma bobina larga; não é mais o padrão em onboarding, desktop,
DANFE ou ausência de configuração.

## Página e layout

- `@page` usa sintaxe válida com duas medidas:
  `58mm 297mm` ou `80mm 297mm`, margem zero. A forma inválida
  `58mm auto`/`80mm auto` foi removida de todos os geradores.
- POS-58 padrão: conteúdo de 38mm deslocado 7mm; perfis compacto
  32mm e alinhado à esquerda 42mm permanecem para calibração.
- POS-80: conteúdo de 62mm deslocado 6mm.
- Rótulos/valores usam tabela fixa 45%/55%; valores e formas de
  pagamento quebram dentro da coluna, sem `nowrap` cortando a direita.
- POS-58 continua texto puro, sem logo/barcode/QR/script, pelo lixo
  gráfico observado no driver do primeiro cliente.
- A pré-visualização renderiza exatamente o mesmo HTML enviado à
  impressora (`buildThermalReceiptHtml`), sem layout paralelo.

## Diagnóstico e teste físico

Em **Cupom / Impressora**, o sistema mostra a largura efetiva e sua
fonte (impressora, estação, banco ou padrão 58mm) e oferece
**Imprimir teste físico de calibração**, com item longo, segunda via,
subtotal, total, cartão de débito, valor pago e troco.

Procedimento no cliente:

1. fechar/reabrir o app ou `Ctrl+Shift+R`;
2. confirmar **58 mm (POS-58)** e salvar;
3. imprimir o teste físico e uma segunda via;
4. conferir cabeçalho, itens, subtotal, total, pagamento e rodapé;
5. se o driver ampliar/cortar à direita, selecionar **Compacto
   Anti-Corte Direita (32mm)**, salvar e repetir;
6. no Windows/driver, papel 58mm, escala 100%, margens nenhuma.

## Modelos homologados

| Modelo/estação | Bobina | Estado |
|---|---|---|
| POS-58 genérica do Bar do Naldo | 58mm | aguardando foto do teste físico após esta correção |
| Bobina larga 80mm | 80mm | opção preservada; homologar por modelo antes de anunciar |

Não declarar um modelo homologado sem foto do cupom físico completo
naquela impressora e driver.
