import{i as e}from"./jsx-runtime-Dk72oS4N.js";import{v as t}from"./index-vnyoIFO_.js";import{t as n}from"./browser-AJEKSRUs.js";var r=e(n());function i(e,t=`65`){let n=[];return String(e.cnpj||``).replace(/\D/g,``).length!==14&&n.push(`CNPJ do estabelecimento deve conter 14 dígitos.`),e.legal_name?.trim()||n.push(`Razão Social do emitente é obrigatória.`),(!e.uf||e.uf.trim().length!==2)&&n.push(`UF do estabelecimento deve ser informada (ex: SP, MG, RJ).`),e.tax_regime!==`mei`&&!String(e.ie||``).trim()&&n.push(`Inscrição Estadual (IE) obrigatória para este regime tributário.`),e.cert_status!==`valid`&&e.cert_status!==`expiring_soon`&&n.push(`Certificado Digital A1 válido é obrigatório para assinatura XML.`),t===`65`&&(!e.nfce_csc_id?.trim()||!e.nfce_csc_token?.trim())&&n.push(`ID Token e Código CSC da SEFAZ são obrigatórios para emitir NFC-e.`),n}async function a(e){let{data:n}=await t.from(`fiscal_settings`).select(`*`).eq(`company_id`,e).maybeSingle();return n||{company_id:e,fiscal_enabled:!1,environment:`homologation`,provider:`focus_nfe`,cnpj:``,ie:``,legal_name:``,uf:`SP`,tax_regime:`simples_nacional`,nfce_enabled:!0,nfce_series:1,nfce_next_number:1,nfce_csc_id:``,nfce_csc_token:``,nfe_enabled:!1,nfe_series:1,nfe_next_number:1,cert_status:`missing`,accountant_validated:!1}}async function o(e){let{error:n}=await t.from(`fiscal_settings`).upsert({...e,updated_at:new Date().toISOString()},{onConflict:`company_id`});if(n)throw Error(n.message)}async function s(e){let{data:n,error:r}=await t.from(`product_fiscal_profiles`).select(`*`).eq(`company_id`,e);if(r)throw Error(r.message);return n||[]}async function c(e){let n=String(e.ncm||``).replace(/\D/g,``);if(n.length!==8)throw Error(`O NCM deve conter exatamente 8 dígitos numéricos (ex: 22021000).`);let r=String(e.cfop_internal||``).replace(/\D/g,``);if(r.length!==4)throw Error(`O CFOP interno deve conter 4 dígitos numéricos (ex: 5102 ou 5405).`);let{error:i}=await t.from(`product_fiscal_profiles`).upsert({...e,ncm:n,cfop_internal:r,updated_at:new Date().toISOString()},{onConflict:`company_id,product_id`});if(i)throw Error(i.message)}async function l(e){let{data:n,error:r}=await t.from(`fiscal_documents`).select(`*`).eq(`company_id`,e).order(`issued_at`,{ascending:!1}).limit(100);if(r)throw Error(r.message);return n||[]}async function u(e){let{data:n,error:r}=await t.functions.invoke(`nexapdv-fiscal`,{body:{action:`issue`,company_id:e.companyId,doc_model:e.docModel,sale_id:e.saleId||null,customer_document:e.customerDocument||``,customer_name:e.customerName||``,payment_method:e.paymentMethod||`dinheiro`,amount_paid:e.amountPaid??e.totalAmount,change_amount:e.changeAmount??0,discount:e.discount??0,total_amount:e.totalAmount,items:e.items}});if(!r&&n?.document)return n.document;throw Error(n?.error||r?.message||`Erro ao comunicar com motor fiscal.`)}async function d(e){let{data:n}=await t.from(`fiscal_documents`).select(`*`).eq(`company_id`,e.companyId).eq(`sale_id`,e.saleId).eq(`status`,`authorized`).maybeSingle();if(n)return n;let{data:r,error:i}=await t.from(`sales`).select(`*, sale_items(*)`).eq(`id`,e.saleId).eq(`company_id`,e.companyId).single();if(i||!r)throw Error(`Venda não encontrada para emissão fiscal.`);let a=await s(e.companyId),o=new Map(a.map(e=>[e.product_id,e])),c=(Array.isArray(r.sale_items)?r.sale_items:[]).map((e,t)=>{let n=o.get(e.product_id),r=Number(e.quantity||1),i=Number(e.unit_price||0);return{code:String(t+1).padStart(4,`0`),name:String(e.product_name||`Produto`),ncm:n?.ncm||`21069090`,cfop:n?.cfop_internal||`5102`,origin_code:n?.origin_code??0,csosn:n?.csosn||`102`,unit:`UN`,qty:r,unit_price:i,total:Number((r*i).toFixed(2))}});return u({companyId:e.companyId,docModel:e.docModel||`65`,saleId:r.id,customerDocument:e.customerDocument||``,customerName:r.customer_name||``,paymentMethod:r.payment_method||`dinheiro`,amountPaid:Number(r.amount_paid||r.total||0),changeAmount:Number(r.change_amount||0),discount:Number(r.discount||0),totalAmount:Number(r.total||0),items:c})}async function f(e){if(e.reason.trim().length<15)throw Error(`A justificativa de cancelamento SEFAZ exige no mínimo 15 caracteres.`);let{data:n,error:r}=await t.functions.invoke(`nexapdv-fiscal`,{body:{action:`cancel`,company_id:e.companyId,document_id:e.documentId,reason:e.reason.trim()}});if(!r&&n?.document)return n.document;throw Error(n?.error||r?.message||`Erro ao cancelar documento fiscal.`)}function p(e,t){let n=new Blob([t],{type:`application/xml;charset=utf-8`}),r=URL.createObjectURL(n),i=document.createElement(`a`);i.href=r,i.download=e,document.body.appendChild(i),i.click(),document.body.removeChild(i),URL.revokeObjectURL(r)}function m(e){let t=[],n=`Dinheiro`,r=0,i=0,a=0,o=0;if(!e)return{items:t,paymentLabel:n,amountPaid:r,changeAmount:i,discountAmount:a,approxTaxes:o};try{let s=new DOMParser().parseFromString(e,`application/xml`);s.querySelectorAll(`det`).forEach((e,n)=>{t.push({code:e.querySelector(`cProd`)?.textContent||String(n+1).padStart(4,`0`),name:e.querySelector(`xProd`)?.textContent||`Item`,ncm:e.querySelector(`NCM`)?.textContent||``,cfop:e.querySelector(`CFOP`)?.textContent||``,unit:e.querySelector(`uCom`)?.textContent||`UN`,qty:Number(e.querySelector(`qCom`)?.textContent||1),unitPrice:Number(e.querySelector(`vUnCom`)?.textContent||0),total:Number(e.querySelector(`vProd`)?.textContent||0)})});let c=s.querySelector(`detPag > xPag`)?.textContent,l=s.querySelector(`detPag > tPag`)?.textContent,u=Number(s.querySelector(`detPag > vPag`)?.textContent||0),d=Number(s.querySelector(`pag > vTroco`)?.textContent||0),f=Number(s.querySelector(`ICMSTot > vDesc`)?.textContent||0),p=Number(s.querySelector(`ICMSTot > vTotTrib`)?.textContent||0);c?n=c:l===`17`?n=`PIX`:l===`03`?n=`Cartão de Crédito`:l===`04`&&(n=`Cartão de Débito`),r=u,i=d,a=f,o=p}catch{}return{items:t,paymentLabel:n,amountPaid:r,changeAmount:i,discountAmount:a,approxTaxes:o}}async function h(e,t){let n=e.doc_model===`65`,i=e.access_key.replace(/(.{4})/g,`$1 `).trim(),a=new Date(e.issued_at).toLocaleString(`pt-BR`),o=t?.legal_name||`EMPRESA EMITENTE`,s=t?.cnpj||`00.000.000/0000-00`,c=t?.ie||`ISENTO`,l=t?.uf||`SP`,u=e.environment===`homologation`,d=m(e.xml_authorized),f=Number(e.total_amount||0),p=d.amountPaid>0?d.amountPaid:f,h=d.approxTaxes>0?d.approxTaxes:Number((f*.1845).toFixed(2)),g=`https://nfce.fazenda.${l.toLowerCase()}.gov.br/consulta?p=${e.access_key}|2|${u?`2`:`1`}`,_=await r.toString(g,{type:`svg`,width:130,margin:1,errorCorrectionLevel:`M`}),v=d.items.length>0?`
      <table style="width:100%; border-collapse:collapse; font-size:${n?`10px`:`11px`};">
        <thead>
          <tr style="border-bottom:1px solid #333; text-align:left;">
            <th>Cód</th>
            <th>Descrição</th>
            <th style="text-align:right;">Qtd</th>
            <th style="text-align:right;">Vl Un</th>
            <th style="text-align:right;">Total</th>
          </tr>
        </thead>
        <tbody>
          ${d.items.map(e=>`
            <tr>
              <td>${e.code}</td>
              <td>${e.name}${!n&&e.ncm?` <small>(NCM ${e.ncm} / CFOP ${e.cfop})</small>`:``}</td>
              <td style="text-align:right;">${e.qty} ${e.unit}</td>
              <td style="text-align:right;">${e.unitPrice.toFixed(2).replace(`.`,`,`)}</td>
              <td style="text-align:right;">${e.total.toFixed(2).replace(`.`,`,`)}</td>
            </tr>`).join(``)}
        </tbody>
      </table>
      <div class="divider"></div>`:``,y=`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>DANFE ${n?`NFC-e`:`NF-e`} #${e.doc_number}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: ${n?`'Courier New', monospace`:`Arial, sans-serif`};
      color: #111;
      background: #fff;
      padding: ${n?`8px`:`24px`};
      max-width: ${n?`310px`:`800px`};
      margin: 0 auto;
      font-size: ${n?`11px`:`12px`};
      line-height: 1.4;
    }
    .center { text-align: center; }
    .bold { font-weight: bold; }
    .divider { border-top: 1px dashed #444; margin: 7px 0; }
    .box { border: 1px solid #222; padding: 8px; margin-bottom: 8px; }
    .homolog {
      border: 1px solid #000;
      padding: 4px;
      margin: 6px 0;
      font-weight: bold;
      text-align: center;
      font-size: 10px;
    }
    .key {
      font-family: 'Courier New', monospace;
      font-size: ${n?`10px`:`12px`};
      letter-spacing: 0.5px;
      word-break: break-word;
      text-align: center;
      margin: 5px 0;
    }
    .row { display: flex; justify-content: space-between; margin: 2px 0; }
    @media print {
      @page { margin: ${n?`2mm`:`10mm`}; }
    }
  </style>
</head>
<body>
  <div class="${n?`center`:`box`}">
    <div class="bold" style="font-size: ${n?`12px`:`15px`}">${o}</div>
    <div>CNPJ: ${s} | IE: ${c}</div>
    ${t?.street?`<div>${t.street}, ${t.street_number||`S/N`} - ${l}</div>`:``}
  </div>

  <div class="center bold">
    ${n?`DANFE NFC-e - Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica`:`DANFE NF-e - Documento Auxiliar da Nota Fiscal Eletrônica`}
  </div>
  <div class="center">Não permite aproveitamento de crédito de ICMS</div>

  ${u?`<div class="homolog">EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO - SEM VALOR FISCAL</div>`:``}
  ${e.status===`cancelled`?`<div class="homolog">DOCUMENTO CANCELADO - PROTOCOLO ${e.cancellation_protocol||``}</div>`:``}

  ${v}

  <div class="row">
    <span>Qtd. total de itens</span>
    <span>${d.items.reduce((e,t)=>e+t.qty,0)||1}</span>
  </div>
  ${d.discountAmount>0?`<div class="row"><span>Desconto R$</span><span>-${d.discountAmount.toFixed(2).replace(`.`,`,`)}</span></div>`:``}
  <div class="row bold" style="font-size: ${n?`13px`:`14px`}">
    <span>VALOR TOTAL R$</span>
    <span>${f.toFixed(2).replace(`.`,`,`)}</span>
  </div>
  <div class="row">
    <span>FORMA DE PAGAMENTO</span>
    <span>VALOR PAGO R$</span>
  </div>
  <div class="row">
    <span>${d.paymentLabel}</span>
    <span>${p.toFixed(2).replace(`.`,`,`)}</span>
  </div>
  ${d.changeAmount>0?`<div class="row"><span>Troco R$</span><span>${d.changeAmount.toFixed(2).replace(`.`,`,`)}</span></div>`:``}

  <div class="center bold">Consulte pela Chave de Acesso em:</div>
  <div class="center">www.nfce.fazenda.${l.toLowerCase()}.gov.br/consulta</div>
  <div class="key">${i}</div>

  <div class="row">
    <span>NFC-e nº <strong>${e.doc_number}</strong></span>
    <span>Série <strong>${e.series}</strong></span>
    <span>${a}</span>
  </div>
  <div class="center" style="margin-top:4px;">
    <div><strong>Protocolo de Autorização:</strong> ${e.protocol_number}</div>
    <div>Consumidor: ${e.customer_document||`CONSUMIDOR NÃO IDENTIFICADO`}</div>
  </div>

  <div class="center" style="margin:8px 0;">
        ${_}
  </div>

  <div class="divider"></div>
  <div class="center" style="font-size:9px;">
    Tributos Totais Incidentes (Lei Federal 12.741/2012): R$ ${h.toFixed(2).replace(`.`,`,`)}
  </div>

  <script>
    window.onload = function () {
      setTimeout(function () { window.print(); }, 250);
    };
  <\/script>
</body>
</html>`,b=window.open(``,`_blank`,`width=460,height=760`);if(!b)throw Error(`Permita pop-ups no navegador para abrir a impressão do DANFE.`);b.document.open(),b.document.write(y),b.document.close()}export{d as a,h as c,i as d,u as i,o as l,p as n,l as o,a as r,s,f as t,c as u};