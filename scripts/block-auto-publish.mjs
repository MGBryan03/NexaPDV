#!/usr/bin/env node
/**
 * Pré-piloto §4.6 (item 10): distribuição manual controlada.
 * Publicação automática do desktop está desativada até haver assinatura
 * de código homologada + feed confiável. Gere o instalador com
 * `npm run desktop:dist` e distribua manualmente (docs/DESKTOP.md).
 */
console.error(
  "[desktop] Publicação automática desativada (pré-piloto 4.6): " +
    "use `npm run desktop:dist` e distribua o instalador manualmente " +
    "até homologar assinatura de código e cadeia de atualização.",
);
process.exit(1);
