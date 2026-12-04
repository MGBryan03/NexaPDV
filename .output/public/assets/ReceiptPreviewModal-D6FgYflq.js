import{i as e,n as t,t as n}from"./jsx-runtime-Dk72oS4N.js";import{t as r}from"./index-x26QwcgW.js";import{t as i}from"./createLucideIcon-C_LCJTxh.js";import{t as a}from"./circle-check-Cio-Ez7v.js";import{t as o}from"./printer-UzOkcdXl.js";import{t as s}from"./rotate-ccw-DJ3uRpZV.js";import{t as c}from"./triangle-alert-Bg3Nz-m7.js";import{a as l,i as u,n as d,o as f,t as p}from"./dialog-C3RrA_5r.js";import{n as m,r as h,t as g}from"./format-BpATjN2L.js";import{t as _}from"./button-NSdORj-U.js";import{t as v}from"./badge-sx_IJ4i2.js";import{t as y}from"./desktop-runtime.service-CR1G2UKE.js";import{i as b}from"./receipt.repository-ChxheEyp.js";var x=i(`file-down`,[[`path`,{d:`M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z`,key:`1oefj6`}],[`path`,{d:`M14 2v5a1 1 0 0 0 1 1h5`,key:`wfsgrz`}],[`path`,{d:`M12 18v-6`,key:`17g6i2`}],[`path`,{d:`m9 15 3 3 3-3`,key:`1npd3o`}]]),S=e(t());function C(e){return String(Math.max(1,Math.floor(Number(e)||1))).padStart(6,`0`)}function w(e){return e.replace(/&/g,`&amp;`).replace(/</g,`&lt;`).replace(/>/g,`&gt;`).replace(/"/g,`&quot;`)}function T(e){let t=e.replace(/\D/g,``)||`000001`,n=``,r=2;for(let e=0;e<36;e++){let i=(t.charCodeAt(e%t.length)+e)%3==0?3:1.5;e%2==0&&(n+=`<rect x="${r}" y="0" width="${i}" height="34" fill="#000" />`),r+=i+1.5}return`<svg width="${Math.ceil(r)}" height="36" viewBox="0 0 ${Math.ceil(r)} 36" xmlns="http://w3.org">${n}</svg>`}function E(e,t){let n=t.paper_width===`58mm`,r=n?`58mm`:`80mm`,i=n?`48mm`:`72mm`,a=C(e.receiptNumber),o=g[e.method]||e.method.toUpperCase(),s=e.items.map(e=>{let t=m(e.qty*e.price),n=m(e.price);return`
        <div class="item-block">
          <div class="item-name">${w(e.name.toUpperCase())}</div>
          <div class="row">
            <span>${e.qty} x ${n}</span>
            <span>${t}</span>
          </div>
        </div>
      `}).join(``),c=e.isSecondCopy||e.copyNumber&&e.copyNumber>1?`<div class="copy-badge">*** SEGUNDA VIA ***</div>`:``,l=t.show_barcode?`<div class="barcode-wrap">${T(a)}</div>`:``;return`<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8" />
<title>Cupom #${a}</title>
<style>
  @page { size: ${r} auto; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    width: ${i};
    max-width: ${i};
    margin: 0 auto;
    padding: 2.5mm 1.5mm;
    font-family: "Courier New", Courier, monospace;
    font-size: ${n?`10.5px`:`12px`};
    line-height: 1.3;
    color: #000;
    background: #fff;
  }
  .center { text-align: center; }
  .bold { font-weight: 700; }
  .store-title {
    font-size: ${n?`13px`:`15px`};
    font-weight: 700;
    text-transform: uppercase;
    margin-bottom: 2px;
  }
  .meta { font-size: ${n?`9.5px`:`10.5px`}; word-break: break-word; }
  .dash { border-top: 1px dashed #000; margin: 5px 0; }
  .row { display: flex; justify-content: space-between; align-items: baseline; gap: 4px; }
  .item-block { margin-bottom: 4px; }
  .item-name { font-weight: 700; word-break: break-word; }
  .total-row {
    display: flex;
    justify-content: space-between;
    font-size: ${n?`13px`:`15px`};
    font-weight: 700;
    margin: 3px 0;
  }
  .copy-badge {
    text-align: center;
    font-weight: 700;
    border: 1px solid #000;
    padding: 2px 4px;
    margin: 5px 0;
    font-size: 10px;
  }
  .barcode-wrap { display: flex; justify-content: center; margin: 6px 0 3px; }
  .footer { text-align: center; margin-top: 6px; font-weight: 700; }
  .legal { text-align: center; font-size: 9px; margin-top: 2px; }
</style>
</head>
<body>
  <div class="center">
    ${t.logo_url?`<img src="${w(t.logo_url)}" style="max-height:36px;margin-bottom:3px;" />`:``}
    <div class="store-title">${w(t.store_name||`SUA EMPRESA`)}</div>
    ${t.phone?`<div class="meta">Tel: ${w(t.phone)}</div>`:``}
    ${t.pix_key?`<div class="meta bold">Pix: ${w(t.pix_key)}</div>`:``}
    ${t.address?`<div class="meta">${w(t.address)}</div>`:``}
    ${t.city?`<div class="meta">${w(t.city.toUpperCase())}</div>`:``}
    ${t.cnpj?`<div class="meta">CNPJ: ${w(t.cnpj)}</div>`:``}
    <div class="meta" style="margin-top:3px;">Cupom não fiscal</div>
    ${e.createdAt?`<div class="meta">${w(h(e.createdAt))}</div>`:``}
    <div class="bold">Venda #${a}</div>
  </div>

  ${c}

  ${e.customerName||e.customerAddress||e.customerPhone?`<div class="dash"></div>
         <div class="meta">
           ${e.customerName?`<div>Cliente: <strong>${w(e.customerName.toUpperCase())}</strong></div>`:``}
           ${e.customerPhone?`<div>Tel: ${w(e.customerPhone)}</div>`:``}
           ${e.customerAddress?`<div>Endereço: ${w(e.customerAddress.toUpperCase())}</div>`:``}
         </div>`:``}

  <div class="dash"></div>
  ${s}
  <div class="dash"></div>

  <div class="row"><span>Subtotal</span><span>${m(e.subtotal)}</span></div>
  ${(e.discount||0)>0?`<div class="row"><span>Desconto</span><span>- ${m(e.discount)}</span></div>`:``}
  ${(e.surcharge||0)>0?`<div class="row"><span>Acréscimo</span><span>+ ${m(e.surcharge)}</span></div>`:``}
  ${(e.deliveryFee||0)>0?`<div class="row"><span>Taxa Entrega</span><span>+ ${m(e.deliveryFee)}</span></div>`:``}
  ${(e.serviceFee||0)>0?`<div class="row"><span>Taxa Serviço</span><span>+ ${m(e.serviceFee)}</span></div>`:``}

  <div class="total-row">
    <span>TOTAL</span>
    <span>${m(e.total)}</span>
  </div>

  <div class="dash"></div>
  <div class="row"><span>Pagamento</span><span class="bold">${w(o.toUpperCase())}</span></div>
  ${e.amountPaid===void 0?``:`<div class="row"><span>Valor pago</span><span>${m(e.amountPaid)}</span></div>`}
  ${e.change===void 0?``:`<div class="row"><span>Troco</span><span>${m(e.change)}</span></div>`}
  <div class="dash"></div>

  <div class="footer">${w(t.footer_message||`Obrigado e volte sempre!`)}</div>
  ${l}
  <div class="legal">Documento sem valor fiscal</div>
</body>
</html>`}function D(){return y()&&!!window.nexaDesktop?.printSilent}async function O(){if(!y()||!window.nexaDesktop?.listPrinters)return[];try{let e=await window.nexaDesktop.listPrinters();return Array.isArray(e)?e.map(e=>e.name):[]}catch{return[]}}async function k(e,t){let n=E(e,t);if(y()&&window.nexaDesktop?.printSilent)try{let r=await window.nexaDesktop.getStationInfo();if(t.silent_print!==!1&&r?.printerPrefs?.silentPrint!==!1)return(await window.nexaDesktop.printSilent({html:n,target:e.target||`receipt`,printerName:t.printer_name||void 0}))?.ok?{ok:!0,mode:`electron`}:{ok:!1,mode:`electron`,error:`Falha na impressora térmica configurada na estação.`}}catch(e){return{ok:!1,mode:`electron`,error:e instanceof Error?e.message:`Erro ao comunicar com a impressora.`}}return new Promise(e=>{try{let t=document.createElement(`iframe`);t.style.position=`fixed`,t.style.right=`0`,t.style.bottom=`0`,t.style.width=`0`,t.style.height=`0`,t.style.border=`0`,document.body.appendChild(t);let r=t.contentWindow?.document;if(!r||!t.contentWindow){document.body.removeChild(t),e({ok:!1,mode:`browser`,error:`Não foi possível abrir a janela de impressão.`});return}r.open(),r.write(n),r.close(),setTimeout(()=>{try{t.contentWindow?.focus(),t.contentWindow?.print(),setTimeout(()=>{document.body.contains(t)&&document.body.removeChild(t)},1500),e({ok:!0,mode:`browser`})}catch{document.body.contains(t)&&document.body.removeChild(t),e({ok:!1,mode:`browser`,error:`Impressão cancelada ou indisponível.`})}},250)}catch{e({ok:!1,mode:`browser`,error:`Erro inesperado ao preparar impressão.`})}})}function A(e,t){let n=E(e,t),r=window.open(``,`_blank`,`width=420,height=720`);r&&(r.document.open(),r.document.write(n),r.document.close(),setTimeout(()=>{r.focus(),r.print()},300))}var j=n();function M({open:e,onOpenChange:t,data:n,settings:i,printError:y,onPrinted:w}){let[T,E]=(0,S.useState)(!1);if(!n)return null;let D=i.paper_width===`58mm`,O=C(n.receiptNumber),M=g[n.method]||n.method.toUpperCase();async function N(e=!1){if(n){E(!0);try{let t=n.copyNumber||1;if(n.saleId)try{t=await b(n.saleId)}catch{t=e?t+1:t}else e&&(t=2);let a={...n,isSecondCopy:e||n.isSecondCopy||t>1,copyNumber:t},o=await k(a,i);if(!o.ok){r.error(o.error||`Não foi possível imprimir o cupom.`);return}r.success(a.isSecondCopy?`2ª via do cupom #${O} enviada para impressão!`:`Cupom #${O} enviado para impressão!`),w?.(t)}finally{E(!1)}}}return(0,j.jsx)(p,{open:e,onOpenChange:t,children:(0,j.jsxs)(d,{className:`max-w-lg max-h-[92vh] overflow-y-auto`,children:[(0,j.jsx)(l,{children:(0,j.jsxs)(`div`,{className:`flex items-center justify-between gap-2 pr-6`,children:[(0,j.jsxs)(f,{className:`uppercase`,children:[`Cupom #`,O]}),(0,j.jsxs)(v,{variant:`outline`,className:`font-mono text-[11px]`,children:[`Impressão Térmica `,i.paper_width]})]})}),y?(0,j.jsxs)(`div`,{className:`flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200`,children:[(0,j.jsx)(c,{className:`h-4 w-4 shrink-0 text-amber-400 mt-0.5`}),(0,j.jsxs)(`div`,{children:[(0,j.jsx)(`div`,{className:`font-bold`,children:`Venda salva, mas a impressão falhou:`}),(0,j.jsx)(`div`,{children:y})]})]}):(0,j.jsxs)(`div`,{className:`flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300`,children:[(0,j.jsx)(a,{className:`h-4 w-4 shrink-0`}),(0,j.jsx)(`span`,{children:`Venda confirmada e salva no banco. Reimprimir não duplica a venda.`})]}),(0,j.jsx)(`div`,{className:`flex justify-center rounded-xl bg-neutral-900/80 p-4 border`,children:(0,j.jsxs)(`div`,{className:`bg-white text-black font-mono shadow-2xl p-4 transition-all`,style:{width:D?`230px`:`305px`,fontSize:D?`11px`:`12px`,lineHeight:1.35},children:[(0,j.jsxs)(`div`,{className:`text-center space-y-0.5`,children:[i.logo_url&&(0,j.jsx)(`img`,{src:i.logo_url,alt:`Logo`,className:`mx-auto max-h-10 object-contain mb-1`}),(0,j.jsx)(`div`,{className:`font-bold text-sm uppercase`,children:i.store_name||`SUA EMPRESA`}),i.phone&&(0,j.jsxs)(`div`,{className:`text-[10px]`,children:[`Tel: `,i.phone]}),i.pix_key&&(0,j.jsxs)(`div`,{className:`text-[10px] font-bold`,children:[`Pix: `,i.pix_key]}),i.address&&(0,j.jsx)(`div`,{className:`text-[10px]`,children:i.address}),i.city&&(0,j.jsx)(`div`,{className:`text-[10px] uppercase`,children:i.city}),i.cnpj&&(0,j.jsxs)(`div`,{className:`text-[10px]`,children:[`CNPJ: `,i.cnpj]}),(0,j.jsx)(`div`,{className:`text-[10px] pt-1`,children:`Cupom não fiscal`}),n.createdAt&&(0,j.jsx)(`div`,{className:`text-[10px]`,children:h(n.createdAt)}),(0,j.jsxs)(`div`,{className:`font-bold`,children:[`Venda #`,O]})]}),(n.isSecondCopy||n.copyNumber&&n.copyNumber>1)&&(0,j.jsx)(`div`,{className:`my-2 border border-black text-center font-bold text-[10px] py-0.5`,children:`*** SEGUNDA VIA ***`}),(n.customerName||n.customerAddress||n.customerPhone)&&(0,j.jsxs)(j.Fragment,{children:[(0,j.jsx)(`div`,{className:`border-t border-dashed border-black my-2`}),(0,j.jsxs)(`div`,{className:`text-[10px] space-y-0.5`,children:[n.customerName&&(0,j.jsxs)(`div`,{children:[`Cliente: `,(0,j.jsx)(`span`,{className:`font-bold uppercase`,children:n.customerName})]}),n.customerPhone&&(0,j.jsxs)(`div`,{children:[`Tel: `,n.customerPhone]}),n.customerAddress&&(0,j.jsxs)(`div`,{children:[`Endereço: `,(0,j.jsx)(`span`,{className:`uppercase`,children:n.customerAddress})]})]})]}),(0,j.jsx)(`div`,{className:`border-t border-dashed border-black my-2`}),(0,j.jsx)(`div`,{className:`space-y-1.5`,children:n.items.map((e,t)=>(0,j.jsxs)(`div`,{children:[(0,j.jsx)(`div`,{className:`font-bold uppercase break-words`,children:e.name}),(0,j.jsxs)(`div`,{className:`flex justify-between`,children:[(0,j.jsxs)(`span`,{children:[e.qty,` x `,m(e.price)]}),(0,j.jsx)(`span`,{children:m(e.qty*e.price)})]})]},t))}),(0,j.jsx)(`div`,{className:`border-t border-dashed border-black my-2`}),(0,j.jsxs)(`div`,{className:`space-y-0.5`,children:[(0,j.jsxs)(`div`,{className:`flex justify-between`,children:[(0,j.jsx)(`span`,{children:`Subtotal`}),(0,j.jsx)(`span`,{children:m(n.subtotal)})]}),(n.discount||0)>0&&(0,j.jsxs)(`div`,{className:`flex justify-between`,children:[(0,j.jsx)(`span`,{children:`Desconto`}),(0,j.jsxs)(`span`,{children:[`- `,m(n.discount)]})]}),(n.surcharge||0)>0&&(0,j.jsxs)(`div`,{className:`flex justify-between`,children:[(0,j.jsx)(`span`,{children:`Acréscimo`}),(0,j.jsxs)(`span`,{children:[`+ `,m(n.surcharge)]})]}),(n.deliveryFee||0)>0&&(0,j.jsxs)(`div`,{className:`flex justify-between`,children:[(0,j.jsx)(`span`,{children:`Taxa Entrega`}),(0,j.jsxs)(`span`,{children:[`+ `,m(n.deliveryFee)]})]}),(n.serviceFee||0)>0&&(0,j.jsxs)(`div`,{className:`flex justify-between`,children:[(0,j.jsx)(`span`,{children:`Taxa Serviço`}),(0,j.jsxs)(`span`,{children:[`+ `,m(n.serviceFee)]})]})]}),(0,j.jsxs)(`div`,{className:`flex justify-between font-bold text-sm mt-1`,children:[(0,j.jsx)(`span`,{children:`TOTAL`}),(0,j.jsx)(`span`,{children:m(n.total)})]}),(0,j.jsx)(`div`,{className:`border-t border-dashed border-black my-2`}),(0,j.jsxs)(`div`,{className:`space-y-0.5 text-[11px]`,children:[(0,j.jsxs)(`div`,{className:`flex justify-between`,children:[(0,j.jsx)(`span`,{children:`Pagamento`}),(0,j.jsx)(`span`,{className:`font-bold uppercase`,children:M})]}),n.amountPaid!==void 0&&(0,j.jsxs)(`div`,{className:`flex justify-between`,children:[(0,j.jsx)(`span`,{children:`Valor pago`}),(0,j.jsx)(`span`,{children:m(n.amountPaid)})]}),n.change!==void 0&&(0,j.jsxs)(`div`,{className:`flex justify-between`,children:[(0,j.jsx)(`span`,{children:`Troco`}),(0,j.jsx)(`span`,{children:m(n.change)})]})]}),(0,j.jsx)(`div`,{className:`border-t border-dashed border-black my-2`}),(0,j.jsxs)(`div`,{className:`text-center mt-2`,children:[(0,j.jsx)(`div`,{className:`font-bold`,children:i.footer_message||`Obrigado e volte sempre!`}),i.show_barcode&&(0,j.jsx)(`div`,{className:`my-2 flex justify-center`,children:(0,j.jsx)(`div`,{className:`flex h-8 items-stretch gap-[1.5px]`,children:Array.from({length:34}).map((e,t)=>(0,j.jsx)(`span`,{className:`bg-black inline-block`,style:{width:t%3==0?`2.5px`:`1px`}},t))})}),(0,j.jsx)(`div`,{className:`text-[9px] text-neutral-600 mt-1`,children:`Documento sem valor fiscal`})]})]})}),(0,j.jsxs)(u,{className:`flex-wrap gap-2 sm:justify-between`,children:[(0,j.jsxs)(_,{type:`button`,variant:`outline`,onClick:()=>A(n,i),children:[(0,j.jsx)(x,{className:`h-4 w-4 mr-1.5`}),`Salvar PDF`]}),(0,j.jsxs)(`div`,{className:`flex gap-2`,children:[(0,j.jsxs)(_,{type:`button`,variant:`secondary`,disabled:T,onClick:()=>N(!0),children:[(0,j.jsx)(s,{className:`h-4 w-4 mr-1.5`}),`Imprimir 2ª Via`]}),(0,j.jsxs)(_,{type:`button`,disabled:T,onClick:()=>N(!1),children:[(0,j.jsx)(o,{className:`h-4 w-4 mr-1.5`}),T?`Imprimindo...`:`Imprimir Agora`]})]})]})]})})}export{O as i,k as n,D as r,M as t};