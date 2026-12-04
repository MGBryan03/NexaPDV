globalThis.__nitro_main__ = import.meta.url;
import { i as serve, r as NodeResponse } from "./_libs/h3-v2+rou3+srvx.mjs";
import { i as toEventHandler, n as defineHandler, o as HTTPError, r as defineLazyEventHandler, t as H3Core } from "./_libs/h3+rou3+srvx.mjs";
import { i as withoutTrailingSlash, n as joinURL, r as withLeadingSlash, t as decodePath } from "./_libs/ufo.mjs";
import { promises } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
//#region #nitro-vite-setup
function lazyService(loader) {
	let promise, mod;
	return { fetch(req) {
		if (mod) return mod.fetch(req);
		if (!promise) promise = loader().then((_mod) => mod = _mod.default || _mod);
		return promise.then((mod) => mod.fetch(req));
	} };
}
var services = { ["ssr"]: lazyService(() => import("./_ssr/ssr.mjs")) };
globalThis.__nitro_vite_envs__ = services;
//#endregion
//#region node_modules/nitro/dist/runtime/internal/route-rules.mjs
var headers = ((m) => function headersRouteRule(event) {
	for (const [key, value] of Object.entries(m.options || {})) event.res.headers.set(key, value);
});
//#endregion
//#region #nitro/virtual/public-assets-data
var public_assets_data_default = {
	"/robots.txt": {
		"type": "text/plain; charset=utf-8",
		"etag": "\"a0-CKGXSIe7TSsqDTmGm/nY1t/o5d0\"",
		"mtime": "2026-10-10T17:10:09.314Z",
		"size": 160,
		"path": "../public/robots.txt"
	},
	"/assets/activity-DjASkSWb.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"ea-KvgWQkIWoMnI1fUnFr1Y2dlnh28\"",
		"mtime": "2026-12-04T13:51:58.434Z",
		"size": 234,
		"path": "../public/assets/activity-DjASkSWb.js"
	},
	"/assets/auth-DDrznetV.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1c9f-SRacknS4LqDtsJzkwFxWQKdZ3ZM\"",
		"mtime": "2026-12-04T13:51:58.434Z",
		"size": 7327,
		"path": "../public/assets/auth-DDrznetV.js"
	},
	"/assets/badge-sx_IJ4i2.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2fb-yJJSQF1Dhpz2VdzNxF2GZzhFbZ8\"",
		"mtime": "2026-12-04T13:51:58.435Z",
		"size": 763,
		"path": "../public/assets/badge-sx_IJ4i2.js"
	},
	"/assets/book-open-BEBeTA3U.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"117-Lf8KFACar9oKkMBaqyyI/3zBxYw\"",
		"mtime": "2026-12-04T13:51:58.435Z",
		"size": 279,
		"path": "../public/assets/book-open-BEBeTA3U.js"
	},
	"/favicon.ico": {
		"type": "image/vnd.microsoft.icon",
		"etag": "\"17033-a2YrJMaFeiEmqsbUcGnnOi7mDoY\"",
		"mtime": "2026-10-11T01:11:20.588Z",
		"size": 94259,
		"path": "../public/favicon.ico"
	},
	"/assets/browser-AJEKSRUs.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"5bac-iLJBST1Ybxqp4OmuLLZspIdwbps\"",
		"mtime": "2026-12-04T13:51:58.436Z",
		"size": 23468,
		"path": "../public/assets/browser-AJEKSRUs.js"
	},
	"/assets/building-2-DlZyMBkq.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"17f-tR0C6Re4Iax2mcsh24vfKKr0Di4\"",
		"mtime": "2026-12-04T13:51:58.436Z",
		"size": 383,
		"path": "../public/assets/building-2-DlZyMBkq.js"
	},
	"/assets/business-segments-DyuYjEXD.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"ba9-0NSN3W4qVRSy+86XrINc+z8bRCI\"",
		"mtime": "2026-12-04T13:51:58.436Z",
		"size": 2985,
		"path": "../public/assets/business-segments-DyuYjEXD.js"
	},
	"/assets/button-NSdORj-U.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7f37-EpSidfQqse9TiLYnPggjkeC2iFw\"",
		"mtime": "2026-12-04T13:51:58.437Z",
		"size": 32567,
		"path": "../public/assets/button-NSdORj-U.js"
	},
	"/assets/caixa-DMNPXAtl.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"6cb9-cRLYjNjKdlwAZXAgYVQF8108TAk\"",
		"mtime": "2026-12-04T13:51:58.437Z",
		"size": 27833,
		"path": "../public/assets/caixa-DMNPXAtl.js"
	},
	"/assets/catalog.repository-CqvBbyf_.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"ab6-RXpgY90+iIxuBgz6TrJzDEVJmME\"",
		"mtime": "2026-12-04T13:51:58.438Z",
		"size": 2742,
		"path": "../public/assets/catalog.repository-CqvBbyf_.js"
	},
	"/assets/check-CAjzqsDR.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7c-kPU8yuBDe1seV9lo+KNimfJ0hQM\"",
		"mtime": "2026-12-04T13:51:58.438Z",
		"size": 124,
		"path": "../public/assets/check-CAjzqsDR.js"
	},
	"/assets/chevron-up-DLAqnzyJ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"cb-4Wj4ShqIdnjULhNAJcmCor426Qs\"",
		"mtime": "2026-12-04T13:51:58.438Z",
		"size": 203,
		"path": "../public/assets/chevron-up-DLAqnzyJ.js"
	},
	"/assets/circle-arrow-up-C2v7c4TK.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"181-VeqngTHg0p9jQWGUWuGcgeYaZwE\"",
		"mtime": "2026-12-04T13:51:58.439Z",
		"size": 385,
		"path": "../public/assets/circle-arrow-up-C2v7c4TK.js"
	},
	"/assets/circle-x-DbYCIVO2.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"cf-6rn34KHfbz9UbjHuRSXKgC7eQxg\"",
		"mtime": "2026-12-04T13:51:58.440Z",
		"size": 207,
		"path": "../public/assets/circle-x-DbYCIVO2.js"
	},
	"/assets/circle-check-Cio-Ez7v.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"b2-OL+8nS7cabZHdXpXeQ2Omc/fB/Q\"",
		"mtime": "2026-12-04T13:51:58.439Z",
		"size": 178,
		"path": "../public/assets/circle-check-Cio-Ez7v.js"
	},
	"/assets/clientes-D0y6y1_y.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"8787-ic1hLmYwWjsvC6CRD5QWIVNo/dE\"",
		"mtime": "2026-12-04T13:51:58.440Z",
		"size": 34695,
		"path": "../public/assets/clientes-D0y6y1_y.js"
	},
	"/assets/clock-BM_cEcqt.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"a9-idaKT56kMFA52Ckzv/XgSnMeyUw\"",
		"mtime": "2026-12-04T13:51:58.440Z",
		"size": 169,
		"path": "../public/assets/clock-BM_cEcqt.js"
	},
	"/assets/compras-wFi_fI9g.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"90ec-OAGssPCPkFUvjmDY0O77M+ruHHw\"",
		"mtime": "2026-12-04T13:51:58.441Z",
		"size": 37100,
		"path": "../public/assets/compras-wFi_fI9g.js"
	},
	"/assets/createLucideIcon-C_LCJTxh.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"4ab-O9+czQKFHMACYTYdFrR18PV0PjE\"",
		"mtime": "2026-12-04T13:51:58.441Z",
		"size": 1195,
		"path": "../public/assets/createLucideIcon-C_LCJTxh.js"
	},
	"/assets/credit-card-DAWYy-9i.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"cf-WjRMzIZrYmjQ3oWhrvhwikBa2Lg\"",
		"mtime": "2026-12-04T13:51:58.441Z",
		"size": 207,
		"path": "../public/assets/credit-card-DAWYy-9i.js"
	},
	"/assets/dashboard-CP9uRIlg.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"5e21-rTfZ88xt0RuIs4/dvgunYzk0hlk\"",
		"mtime": "2026-12-04T13:51:58.442Z",
		"size": 24097,
		"path": "../public/assets/dashboard-CP9uRIlg.js"
	},
	"/assets/desktop-runtime.service-CR1G2UKE.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"56-vVwbxOEHcr1kR9uakV4EJ/gg6LY\"",
		"mtime": "2026-12-04T13:51:58.443Z",
		"size": 86,
		"path": "../public/assets/desktop-runtime.service-CR1G2UKE.js"
	},
	"/assets/data-CnUtXnF_.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7dc-pUHiWUh1rKK1jEFDjwOvyxLI1PI\"",
		"mtime": "2026-12-04T13:51:58.442Z",
		"size": 2012,
		"path": "../public/assets/data-CnUtXnF_.js"
	},
	"/assets/dist-CuLBiOi5.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2bc-iVDteHXS1SVzcF8+5h4Wac+gHjQ\"",
		"mtime": "2026-12-04T13:51:58.444Z",
		"size": 700,
		"path": "../public/assets/dist-CuLBiOi5.js"
	},
	"/assets/dialog-C3RrA_5r.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"8ec4-zMwdXk0mIB4pu7WCaxqh3f+HFA0\"",
		"mtime": "2026-12-04T13:51:58.443Z",
		"size": 36548,
		"path": "../public/assets/dialog-C3RrA_5r.js"
	},
	"/assets/dollar-sign-DI48tL07.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"db-GUigB18+YdRQdW7Oes40Lmn13YM\"",
		"mtime": "2026-12-04T13:51:58.444Z",
		"size": 219,
		"path": "../public/assets/dollar-sign-DI48tL07.js"
	},
	"/assets/download-Cqw83qge.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1c56-WFjMH6mrOveLX007a784NdZxuG4\"",
		"mtime": "2026-12-04T13:51:58.444Z",
		"size": 7254,
		"path": "../public/assets/download-Cqw83qge.js"
	},
	"/assets/eye-1J6KlTQe.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"100-qxymbWAKc808X52umN5IJzCM92w\"",
		"mtime": "2026-12-04T13:51:58.445Z",
		"size": 256,
		"path": "../public/assets/eye-1J6KlTQe.js"
	},
	"/assets/file-check-corner-4qcgYIW0.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"13b-Yh7rBVoesOty6j9MhC5l5II20JI\"",
		"mtime": "2026-12-04T13:51:58.445Z",
		"size": 315,
		"path": "../public/assets/file-check-corner-4qcgYIW0.js"
	},
	"/assets/file-spreadsheet-afgznEYH.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1ac-PjzuAHyv85jg5CdZOdKjFtRydpk\"",
		"mtime": "2026-12-04T13:51:58.446Z",
		"size": 428,
		"path": "../public/assets/file-spreadsheet-afgznEYH.js"
	},
	"/assets/download-Dcm-PIVS.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"e8-0JDEUs5z4426hNA2jYG7Ty2TQPg\"",
		"mtime": "2026-12-04T13:51:58.445Z",
		"size": 232,
		"path": "../public/assets/download-Dcm-PIVS.js"
	},
	"/assets/file-text-BsrP2OTl.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"181-2Jqpz5mE3PKDd94tjOJ7sGa135M\"",
		"mtime": "2026-12-04T13:51:58.446Z",
		"size": 385,
		"path": "../public/assets/file-text-BsrP2OTl.js"
	},
	"/assets/financeiro-IrKMsZqN.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"dfbb-D8l/zJqoSfGVTrL/N3G+hVeU01E\"",
		"mtime": "2026-12-04T13:51:58.447Z",
		"size": 57275,
		"path": "../public/assets/financeiro-IrKMsZqN.js"
	},
	"/assets/fiscal-RRNQ1gnI.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"5b34-Xk24E8ShrKDXroCDHftd9Sr8+m8\"",
		"mtime": "2026-12-04T13:51:58.447Z",
		"size": 23348,
		"path": "../public/assets/fiscal-RRNQ1gnI.js"
	},
	"/assets/fiscal.service-CV8icOVK.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2c97-nfq4Qk9S2j6u2mLh8XiwZT4M2q8\"",
		"mtime": "2026-12-04T13:51:58.447Z",
		"size": 11415,
		"path": "../public/assets/fiscal.service-CV8icOVK.js"
	},
	"/assets/flame-Bv66Bamf.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"c7-+fS3GBKuCNer7gcYjkCBiRIbIZo\"",
		"mtime": "2026-12-04T13:51:58.448Z",
		"size": 199,
		"path": "../public/assets/flame-Bv66Bamf.js"
	},
	"/assets/format-BpATjN2L.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1295-ZbjTWmMn4CsVssV9NreM+mdkOfk\"",
		"mtime": "2026-12-04T13:51:58.448Z",
		"size": 4757,
		"path": "../public/assets/format-BpATjN2L.js"
	},
	"/assets/gift-8OC7lpZ8.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"15d-BiTw72sS8VMWvs6WBqPlyQ4ekQ0\"",
		"mtime": "2026-12-04T13:51:58.449Z",
		"size": 349,
		"path": "../public/assets/gift-8OC7lpZ8.js"
	},
	"/assets/history-CtpgvZZd.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"ed-naLoO+3LQpiZ9y/kJkmGfY19BwU\"",
		"mtime": "2026-12-04T13:51:58.449Z",
		"size": 237,
		"path": "../public/assets/history-CtpgvZZd.js"
	},
	"/assets/input-Cm_rLKnl.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"26c-v3c8OTdzwX5fayW2RVEdFaKyz1w\"",
		"mtime": "2026-12-04T13:51:58.449Z",
		"size": 620,
		"path": "../public/assets/input-Cm_rLKnl.js"
	},
	"/assets/jsx-runtime-Dk72oS4N.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2246-jdmifwUklrWzVvkkm/k29uuTwFE\"",
		"mtime": "2026-12-04T13:51:58.450Z",
		"size": 8774,
		"path": "../public/assets/jsx-runtime-Dk72oS4N.js"
	},
	"/assets/integracoes-BEDFOt02.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7667-pY09fUDe/CxNXZt0Hvd/25mf8TM\"",
		"mtime": "2026-12-04T13:51:58.450Z",
		"size": 30311,
		"path": "../public/assets/integracoes-BEDFOt02.js"
	},
	"/assets/label-BPGItPcL.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2ae-sMYigyIe8os7vh6GxemCAReHFJs\"",
		"mtime": "2026-12-04T13:51:58.451Z",
		"size": 686,
		"path": "../public/assets/label-BPGItPcL.js"
	},
	"/assets/layers-BlizBqH_.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1a5-iqhdkpUvsl+YjP5lam1Js2BuIxk\"",
		"mtime": "2026-12-04T13:51:58.451Z",
		"size": 421,
		"path": "../public/assets/layers-BlizBqH_.js"
	},
	"/assets/log-out-CsqgZYtD.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"e6-Bp4R1n4o0l0fN2DyRFCf1Acsj0M\"",
		"mtime": "2026-12-04T13:51:58.451Z",
		"size": 230,
		"path": "../public/assets/log-out-CsqgZYtD.js"
	},
	"/assets/message-square-Biy44ChI.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"e9-JaBLPHNIkkrNHlvgxmuBP8SG1cM\"",
		"mtime": "2026-12-04T13:51:58.452Z",
		"size": 233,
		"path": "../public/assets/message-square-Biy44ChI.js"
	},
	"/assets/minha-assinatura-Y1d46bFy.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7bfd-mVSb6BNMR2+fjhmDdwJMfGbvHKU\"",
		"mtime": "2026-12-04T13:51:58.452Z",
		"size": 31741,
		"path": "../public/assets/minha-assinatura-Y1d46bFy.js"
	},
	"/assets/index-x26QwcgW.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"9782f-VsiKDMGdFaVnwvnCAmgNUtUDGcs\"",
		"mtime": "2026-12-04T13:51:58.432Z",
		"size": 620591,
		"path": "../public/assets/index-x26QwcgW.js"
	},
	"/assets/monitor-dNuPyKvL.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"103-laoO5Ydf2T9nBoHWVMqtVZLSGH4\"",
		"mtime": "2026-12-04T13:51:58.452Z",
		"size": 259,
		"path": "../public/assets/monitor-dNuPyKvL.js"
	},
	"/assets/offline-sync.service-LfLe3kzr.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"184f-StmlB5l2LM3DEjfQSjmK6pRBIKE\"",
		"mtime": "2026-12-04T13:51:58.453Z",
		"size": 6223,
		"path": "../public/assets/offline-sync.service-LfLe3kzr.js"
	},
	"/assets/onboarding-8-_hT98K.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"283a-vYIYuGzPA2pRcXjyTxyM9oltUKs\"",
		"mtime": "2026-12-04T13:51:58.454Z",
		"size": 10298,
		"path": "../public/assets/onboarding-8-_hT98K.js"
	},
	"/assets/operacao-DMtvkPw7.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"31e2-P+eCKig3JO4AcbWgjamSb7P5gVs\"",
		"mtime": "2026-12-04T13:51:58.455Z",
		"size": 12770,
		"path": "../public/assets/operacao-DMtvkPw7.js"
	},
	"/assets/package-check-0FIF6C3g.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1aa-R0KDF+qxRjAEwFiIje/X8QtDTx4\"",
		"mtime": "2026-12-04T13:51:58.455Z",
		"size": 426,
		"path": "../public/assets/package-check-0FIF6C3g.js"
	},
	"/assets/PageFeedback-Bq8oEm4S.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"849-p74uyl6aydJ1kjNkbAuncreI1WY\"",
		"mtime": "2026-12-04T13:51:58.433Z",
		"size": 2121,
		"path": "../public/assets/PageFeedback-Bq8oEm4S.js"
	},
	"/assets/payments.service-B8Qlg7Ix.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"45a-Tm72wukiY1o7MwguDsnZtLixdC4\"",
		"mtime": "2026-12-04T13:51:58.455Z",
		"size": 1114,
		"path": "../public/assets/payments.service-B8Qlg7Ix.js"
	},
	"/assets/pen-line-Clt_qHz_.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"115-JycujHvC7ZQ1qTacQwlUv6WduTA\"",
		"mtime": "2026-12-04T13:51:58.456Z",
		"size": 277,
		"path": "../public/assets/pen-line-Clt_qHz_.js"
	},
	"/assets/pdv-DFvxWycU.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"19602-XFUMpkIEl9TRg7th2d2GSSChlaE\"",
		"mtime": "2026-12-04T13:51:58.456Z",
		"size": 103938,
		"path": "../public/assets/pdv-DFvxWycU.js"
	},
	"/assets/play-CObsjM3R.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"be-OXmEhug6EiYmFFCoY1OAHT/NTSA\"",
		"mtime": "2026-12-04T13:51:58.456Z",
		"size": 190,
		"path": "../public/assets/play-CObsjM3R.js"
	},
	"/assets/plus-CHXFBTJV.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"99-9PMiyrW6hvk+qCdlyo3QNd1ui0E\"",
		"mtime": "2026-12-04T13:51:58.457Z",
		"size": 153,
		"path": "../public/assets/plus-CHXFBTJV.js"
	},
	"/assets/plug-CeHl8_oQ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"11e-j5KnDmFov8lVsPzY8KH1oBACFTU\"",
		"mtime": "2026-12-04T13:51:58.457Z",
		"size": 286,
		"path": "../public/assets/plug-CeHl8_oQ.js"
	},
	"/assets/printer-UzOkcdXl.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"13f-/aqXLAbiZpiwhMACBcWwswGAeyc\"",
		"mtime": "2026-12-04T13:51:58.458Z",
		"size": 319,
		"path": "../public/assets/printer-UzOkcdXl.js"
	},
	"/assets/produtos-wX7snm9h.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7f12-5iTKuFxWZ1UcxHximwTdNp9AKHE\"",
		"mtime": "2026-12-04T13:51:58.459Z",
		"size": 32530,
		"path": "../public/assets/produtos-wX7snm9h.js"
	},
	"/assets/qr-code-Bw9umrHv.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"28a-dIH+aWe8qz8fqg3UFAM5Md6EmIk\"",
		"mtime": "2026-12-04T13:51:58.459Z",
		"size": 650,
		"path": "../public/assets/qr-code-Bw9umrHv.js"
	},
	"/assets/receipt-Cuo-yJkj.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"124-i3koAyU+AkBD/ghUVH5Ug7w4Vtw\"",
		"mtime": "2026-12-04T13:51:58.459Z",
		"size": 292,
		"path": "../public/assets/receipt-Cuo-yJkj.js"
	},
	"/assets/receipt.repository-ChxheEyp.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"40b-oH4g0gVOHNAz/5Li2WpxYaHX5vE\"",
		"mtime": "2026-12-04T13:51:58.460Z",
		"size": 1035,
		"path": "../public/assets/receipt.repository-ChxheEyp.js"
	},
	"/assets/ReceiptPreviewModal-D6FgYflq.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"3991-HScjxYHELrVUnSIHtS8svaghVjg\"",
		"mtime": "2026-12-04T13:51:58.433Z",
		"size": 14737,
		"path": "../public/assets/ReceiptPreviewModal-D6FgYflq.js"
	},
	"/assets/refresh-cw-Dog8qxKe.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"141-bVOn0cqhv/wc12+2anQe8O4lIqg\"",
		"mtime": "2026-12-04T13:51:58.460Z",
		"size": 321,
		"path": "../public/assets/refresh-cw-Dog8qxKe.js"
	},
	"/assets/relatorios-BXxzX6FM.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"62be-np6TfoPAaGdbbZq0xj1ZcGPRRsM\"",
		"mtime": "2026-12-04T13:51:58.460Z",
		"size": 25278,
		"path": "../public/assets/relatorios-BXxzX6FM.js"
	},
	"/assets/rocket-DZvVvHgf.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1c4-gnQzRfNC9+kq0dNBtk73ISr6mR0\"",
		"mtime": "2026-12-04T13:51:58.461Z",
		"size": 452,
		"path": "../public/assets/rocket-DZvVvHgf.js"
	},
	"/assets/rotate-ccw-DJ3uRpZV.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"c8-QtFgN2qC23910tEFmXcfhQ41dHo\"",
		"mtime": "2026-12-04T13:51:58.461Z",
		"size": 200,
		"path": "../public/assets/rotate-ccw-DJ3uRpZV.js"
	},
	"/assets/route-BtBYK1j9.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"8ef2-NKsVf8XLd/GhL0w3J/TKYbUW78I\"",
		"mtime": "2026-12-04T13:51:58.462Z",
		"size": 36594,
		"path": "../public/assets/route-BtBYK1j9.js"
	},
	"/assets/scale-DhiVz4PN.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"14c-nQM/XQ6ILV1hDE2NoPJRLFxrSYQ\"",
		"mtime": "2026-12-04T13:51:58.462Z",
		"size": 332,
		"path": "../public/assets/scale-DhiVz4PN.js"
	},
	"/assets/search-BfnvExII.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"ae-J+m1+o1gTqjs1kxwUFOBRANg4Vs\"",
		"mtime": "2026-12-04T13:51:58.463Z",
		"size": 174,
		"path": "../public/assets/search-BfnvExII.js"
	},
	"/assets/select-Cyy3oTdW.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"dd95-r2IDqH4WXtTP5MC+ll4lIZ/Y6eM\"",
		"mtime": "2026-12-04T13:51:58.463Z",
		"size": 56725,
		"path": "../public/assets/select-Cyy3oTdW.js"
	},
	"/assets/send-Cb4BT6Hj.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"122-rvRnq6ctvEtl/R9GNwqx6capH0o\"",
		"mtime": "2026-12-04T13:51:58.464Z",
		"size": 290,
		"path": "../public/assets/send-Cb4BT6Hj.js"
	},
	"/assets/shield-CgCaoYYH.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"110-kwyUJP3TaQmNEQSt7p4skw7o1WI\"",
		"mtime": "2026-12-04T13:51:58.464Z",
		"size": 272,
		"path": "../public/assets/shield-CgCaoYYH.js"
	},
	"/assets/settings-2-cI5Kzm3r.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"17c-vivIa4sLVXr9IYPsBadMCJ6kMkU\"",
		"mtime": "2026-12-04T13:51:58.464Z",
		"size": 380,
		"path": "../public/assets/settings-2-cI5Kzm3r.js"
	},
	"/assets/shield-check-CYIDD2sb.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"140-/8RrycWmkeYHtAQ3kBFYkgeXzHg\"",
		"mtime": "2026-12-04T13:51:58.465Z",
		"size": 320,
		"path": "../public/assets/shield-check-CYIDD2sb.js"
	},
	"/assets/shopping-bag-JXNfKkw5.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"154-DQMlxUsRBOBXfNaIgUygbhnT/3g\"",
		"mtime": "2026-12-04T13:51:58.465Z",
		"size": 340,
		"path": "../public/assets/shopping-bag-JXNfKkw5.js"
	},
	"/assets/shopping-cart-CVtSdRCk.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"124-p5zRVQHEfcSEkEg67Bm1VnmHtfg\"",
		"mtime": "2026-12-04T13:51:58.465Z",
		"size": 292,
		"path": "../public/assets/shopping-cart-CVtSdRCk.js"
	},
	"/assets/site-DI9-wwPo.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"4fb9-y6R529s7aG57DQ5978sl/0iRpqg\"",
		"mtime": "2026-12-04T13:51:58.466Z",
		"size": 20409,
		"path": "../public/assets/site-DI9-wwPo.js"
	},
	"/assets/sparkles-2pwJeH60.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1ee-ft673Txx+SctDtfyeKfP+TvT/+s\"",
		"mtime": "2026-12-04T13:51:58.466Z",
		"size": 494,
		"path": "../public/assets/sparkles-2pwJeH60.js"
	},
	"/assets/store-88USroNS.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1f2-b1a3ByyCmQnjVQQ5dIRkAK8QSA8\"",
		"mtime": "2026-12-04T13:51:58.466Z",
		"size": 498,
		"path": "../public/assets/store-88USroNS.js"
	},
	"/assets/styles-g3F-nESf.css": {
		"type": "text/css; charset=utf-8",
		"etag": "\"176dc-9I0WtFhx/czq+umh32ls1DZijbU\"",
		"mtime": "2026-12-04T13:51:58.473Z",
		"size": 95964,
		"path": "../public/assets/styles-g3F-nESf.css"
	},
	"/assets/subscription.service-DUCNUVai.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"19d7-lNl+GsV/xcULkgirz03DkSCpHB8\"",
		"mtime": "2026-12-04T13:51:58.467Z",
		"size": 6615,
		"path": "../public/assets/subscription.service-DUCNUVai.js"
	},
	"/assets/superadmin.service-DscOtlr7.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"90c-v7H3MDvAZ3lfyXdKNqaiQb9BQjI\"",
		"mtime": "2026-12-04T13:51:58.467Z",
		"size": 2316,
		"path": "../public/assets/superadmin.service-DscOtlr7.js"
	},
	"/assets/superadmin-Bt6880Cd.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7c93-aXgNXyPYPs3UuQosjA3ey9do/hA\"",
		"mtime": "2026-12-04T13:51:58.467Z",
		"size": 31891,
		"path": "../public/assets/superadmin-Bt6880Cd.js"
	},
	"/assets/tags-DbocZtro.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"29b-SRbhEOOwFkYSeTDg3kagqqKWUGs\"",
		"mtime": "2026-12-04T13:51:58.468Z",
		"size": 667,
		"path": "../public/assets/tags-DbocZtro.js"
	},
	"/assets/suporte-C57sc6o_.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"6a64-sN+xUjc3RaLm7zeb1+Xj85hvehU\"",
		"mtime": "2026-12-04T13:51:58.468Z",
		"size": 27236,
		"path": "../public/assets/suporte-C57sc6o_.js"
	},
	"/assets/team.repository-B_xt5plG.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"792-MZ9YT0L0a4Q+lnIkS4DvBaUvn2U\"",
		"mtime": "2026-12-04T13:51:58.469Z",
		"size": 1938,
		"path": "../public/assets/team.repository-B_xt5plG.js"
	},
	"/assets/trash-2-yp2UqBJC.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"148-JoqXGbYovxXyrkJzyyq/Aloc5GY\"",
		"mtime": "2026-12-04T13:51:58.469Z",
		"size": 328,
		"path": "../public/assets/trash-2-yp2UqBJC.js"
	},
	"/assets/triangle-alert-Bg3Nz-m7.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"109-43AV5wX26/GkBDufTt5SbE9XqkQ\"",
		"mtime": "2026-12-04T13:51:58.469Z",
		"size": 265,
		"path": "../public/assets/triangle-alert-Bg3Nz-m7.js"
	},
	"/assets/truck-D05o4RBk.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"196-b4dhhxuGvwqeJIrn0maydt3v0Lg\"",
		"mtime": "2026-12-04T13:51:58.470Z",
		"size": 406,
		"path": "../public/assets/truck-D05o4RBk.js"
	},
	"/assets/upload-ZoKvKQAL.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"e6-0LaJCj0jj1XszCPcq1Ek2OYffLI\"",
		"mtime": "2026-12-04T13:51:58.470Z",
		"size": 230,
		"path": "../public/assets/upload-ZoKvKQAL.js"
	},
	"/assets/usePermissions-Bz9NTUfw.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"92c-8nQ+qPIBkY+aiP22C3Sey74bU24\"",
		"mtime": "2026-12-04T13:51:58.470Z",
		"size": 2348,
		"path": "../public/assets/usePermissions-Bz9NTUfw.js"
	},
	"/assets/user-plus-KdWBAnFr.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"136-TH0dCdpH/e3uCxM76oqKC03GsRw\"",
		"mtime": "2026-12-04T13:51:58.471Z",
		"size": 310,
		"path": "../public/assets/user-plus-KdWBAnFr.js"
	},
	"/assets/useQuery-DTDfFmRA.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1f14-YRcX4Yqt5X3EuPogfJyku+br16I\"",
		"mtime": "2026-12-04T13:51:58.471Z",
		"size": 7956,
		"path": "../public/assets/useQuery-DTDfFmRA.js"
	},
	"/assets/users-BwZkkB-R.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"132-/qxTNuzoVz7CzX59XMdhKdTAMeE\"",
		"mtime": "2026-12-04T13:51:58.471Z",
		"size": 306,
		"path": "../public/assets/users-BwZkkB-R.js"
	},
	"/assets/wallet-BMev7pDJ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"11e-MjpuEljS85uKV4KhGTXPtFYBt+s\"",
		"mtime": "2026-12-04T13:51:58.472Z",
		"size": 286,
		"path": "../public/assets/wallet-BMev7pDJ.js"
	},
	"/assets/vendas-C3YCJQUX.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2491-kYznnR0nKQASe6xNbPnOc6I1MAM\"",
		"mtime": "2026-12-04T13:51:58.472Z",
		"size": 9361,
		"path": "../public/assets/vendas-C3YCJQUX.js"
	},
	"/assets/usuarios-dTPJ_EGW.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"3bb6-RzbP+ag/TOscfiDlMjbTOiBPgvs\"",
		"mtime": "2026-12-04T13:51:58.472Z",
		"size": 15286,
		"path": "../public/assets/usuarios-dTPJ_EGW.js"
	}
};
//#endregion
//#region #nitro/virtual/public-assets-node
function readAsset(id) {
	const serverDir = dirname(fileURLToPath(globalThis.__nitro_main__));
	return promises.readFile(resolve(serverDir, public_assets_data_default[id].path));
}
//#endregion
//#region #nitro/virtual/public-assets
var publicAssetBases = {};
function isPublicAssetURL(id = "") {
	if (public_assets_data_default[id]) return true;
	for (const base in publicAssetBases) if (id.startsWith(base)) return true;
	return false;
}
function getAsset(id) {
	return public_assets_data_default[id];
}
//#endregion
//#region node_modules/nitro/dist/runtime/internal/static.mjs
var METHODS = /* @__PURE__ */ new Set(["HEAD", "GET"]);
var EncodingMap = {
	gzip: ".gz",
	br: ".br",
	zstd: ".zst"
};
var static_default = defineHandler((event) => {
	if (event.req.method && !METHODS.has(event.req.method)) return;
	let id = decodePath(withLeadingSlash(withoutTrailingSlash(event.url.pathname)));
	let asset;
	const encodings = [...(event.req.headers.get("accept-encoding") || "").split(",").map((e) => EncodingMap[e.trim()]).filter(Boolean).sort(), ""];
	for (const encoding of encodings) for (const _id of [id + encoding, joinURL(id, "index.html" + encoding)]) {
		const _asset = getAsset(_id);
		if (_asset) {
			asset = _asset;
			id = _id;
			break;
		}
	}
	if (!asset) {
		if (isPublicAssetURL(id)) {
			event.res.headers.delete("Cache-Control");
			throw new HTTPError({ status: 404 });
		}
		return;
	}
	if (encodings.length > 1) event.res.headers.append("Vary", "Accept-Encoding");
	if (event.req.headers.get("if-none-match") === asset.etag) {
		event.res.status = 304;
		event.res.statusText = "Not Modified";
		return "";
	}
	const ifModifiedSinceH = event.req.headers.get("if-modified-since");
	const mtimeDate = new Date(asset.mtime);
	if (ifModifiedSinceH && asset.mtime && new Date(ifModifiedSinceH) >= mtimeDate) {
		event.res.status = 304;
		event.res.statusText = "Not Modified";
		return "";
	}
	if (asset.type) event.res.headers.set("Content-Type", asset.type);
	if (asset.etag && !event.res.headers.has("ETag")) event.res.headers.set("ETag", asset.etag);
	if (asset.mtime && !event.res.headers.has("Last-Modified")) event.res.headers.set("Last-Modified", mtimeDate.toUTCString());
	if (asset.encoding && !event.res.headers.has("Content-Encoding")) event.res.headers.set("Content-Encoding", asset.encoding);
	if (asset.size > 0 && !event.res.headers.has("Content-Length")) event.res.headers.set("Content-Length", asset.size.toString());
	return readAsset(id);
});
//#endregion
//#region #nitro/virtual/routing
var findRouteRules = /* @__PURE__ */ (() => {
	const $0 = [{
		name: "headers",
		route: "/assets/**",
		handler: headers,
		options: { "cache-control": "public, max-age=31536000, immutable" }
	}];
	return (m, p) => {
		let r = [];
		if (p.charCodeAt(p.length - 1) === 47) p = p.slice(0, -1) || "/";
		let s = p.split("/");
		if (s.length > 1) {
			if (s[1] === "assets") r.unshift({
				data: $0,
				params: { "_": s.slice(2).join("/") }
			});
		}
		return r;
	};
})();
var _lazy_2rcXBM = defineLazyEventHandler(() => import("./_chunks/ssr-renderer.mjs"));
var findRoute = /* @__PURE__ */ (() => {
	const data = {
		route: "/**",
		handler: _lazy_2rcXBM
	};
	return ((_m, p) => {
		return {
			data,
			params: { "_": p.slice(1) }
		};
	});
})();
var globalMiddleware = [toEventHandler(static_default)].filter(Boolean);
//#endregion
//#region node_modules/nitro/dist/runtime/internal/error/prod.mjs
var errorHandler = (error, event) => {
	const res = defaultHandler(error, event);
	return new NodeResponse(typeof res.body === "string" ? res.body : JSON.stringify(res.body, null, 2), res);
};
function defaultHandler(error, event) {
	const unhandled = error.unhandled ?? !HTTPError.isError(error);
	const { status = 500, statusText = "" } = unhandled ? {} : error;
	if (status === 404) {
		const url = event.url || new URL(event.req.url);
		const baseURL = "/";
		if (/^\/[^/]/.test(baseURL) && !url.pathname.startsWith(baseURL)) return {
			status: 302,
			headers: new Headers({ location: `${baseURL}${url.pathname.slice(1)}${url.search}` })
		};
	}
	const headers = new Headers(unhandled ? {} : error.headers);
	headers.set("content-type", "application/json; charset=utf-8");
	return {
		status,
		statusText,
		headers,
		body: {
			error: true,
			...unhandled ? {
				status,
				unhandled: true
			} : typeof error.toJSON === "function" ? error.toJSON() : {
				status,
				statusText,
				message: error.message
			}
		}
	};
}
//#endregion
//#region #nitro/virtual/error-handler
var errorHandlers = [errorHandler];
async function error_handler_default(error, event) {
	for (const handler of errorHandlers) try {
		const response = await handler(error, event, { defaultHandler });
		if (response) return response;
	} catch (error) {
		console.error(error);
	}
}
//#endregion
//#region #nitro/virtual/app
function createNitroApp() {
	const captureError = (error, errorCtx) => {
		if (errorCtx?.event) {
			const errors = errorCtx.event.req.context?.nitro?.errors;
			if (errors) errors.push({
				error,
				context: errorCtx
			});
		}
	};
	const h3App = createH3App({ onError(error, event) {
		return error_handler_default(error, event);
	} });
	let appHandler = (req) => {
		req.context ||= {};
		req.context.nitro = req.context.nitro || { errors: [] };
		return h3App.fetch(req);
	};
	return {
		fetch: appHandler,
		h3: h3App,
		hooks: void 0,
		captureError
	};
}
function createH3App(config) {
	const h3App = new H3Core(config);
	h3App["~findRoute"] = (event) => findRoute(event.req.method, event.url.pathname);
	h3App["~middleware"].push(...globalMiddleware);
	h3App["~getMiddleware"] = (event, route) => {
		const pathname = event.url.pathname;
		const method = event.req.method;
		const middleware = [];
		const routeRules = getRouteRules(method, pathname);
		event.context.routeRules = routeRules?.routeRules;
		if (routeRules?.routeRuleMiddleware.length) middleware.push(...routeRules.routeRuleMiddleware);
		middleware.push(...h3App["~middleware"]);
		if (route?.data?.middleware?.length) middleware.push(...route.data.middleware);
		return middleware;
	};
	return h3App;
}
//#endregion
//#region node_modules/nitro/dist/runtime/internal/app.mjs
var APP_ID = "default";
function useNitroApp() {
	let instance = useNitroApp._instance;
	if (instance) return instance;
	instance = useNitroApp._instance = createNitroApp();
	globalThis.__nitro__ = globalThis.__nitro__ || {};
	globalThis.__nitro__[APP_ID] = instance;
	return instance;
}
function getRouteRules(method, pathname) {
	const m = findRouteRules(method, pathname);
	if (!m?.length) return { routeRuleMiddleware: [] };
	const routeRules = {};
	for (const layer of m) for (const rule of layer.data) {
		const currentRule = routeRules[rule.name];
		if (currentRule) {
			if (rule.options === false) {
				delete routeRules[rule.name];
				continue;
			}
			if (typeof currentRule.options === "object" && typeof rule.options === "object") currentRule.options = {
				...currentRule.options,
				...rule.options
			};
			else currentRule.options = rule.options;
			currentRule.route = rule.route;
			currentRule.params = {
				...currentRule.params,
				...layer.params
			};
		} else if (rule.options !== false) routeRules[rule.name] = {
			...rule,
			params: layer.params
		};
	}
	const middleware = [];
	const orderedRules = Object.values(routeRules).sort((a, b) => (a.handler?.order || 0) - (b.handler?.order || 0));
	for (const rule of orderedRules) {
		if (rule.options === false || !rule.handler) continue;
		middleware.push(rule.handler(rule));
	}
	return {
		routeRules,
		routeRuleMiddleware: middleware
	};
}
//#endregion
//#region node_modules/nitro/dist/runtime/internal/error/hooks.mjs
function _captureError(error, type) {
	console.error(`[${type}]`, error);
	useNitroApp().captureError?.(error, { tags: [type] });
}
function trapUnhandledErrors() {
	process.on("unhandledRejection", (error) => _captureError(error, "unhandledRejection"));
	process.on("uncaughtException", (error) => _captureError(error, "uncaughtException"));
}
//#endregion
//#region #nitro/virtual/tracing
var tracingSrvxPlugins = [];
//#endregion
//#region node_modules/nitro/dist/presets/node/runtime/node-server.mjs
var _parsedPort = Number.parseInt(process.env.NITRO_PORT ?? process.env.PORT ?? "");
var port = Number.isNaN(_parsedPort) ? 3e3 : _parsedPort;
var host = process.env.NITRO_HOST || process.env.HOST;
var cert = process.env.NITRO_SSL_CERT;
var key = process.env.NITRO_SSL_KEY;
var nitroApp = useNitroApp();
serve({
	port,
	hostname: host,
	tls: cert && key ? {
		cert,
		key
	} : void 0,
	fetch: nitroApp.fetch,
	plugins: [...tracingSrvxPlugins]
});
trapUnhandledErrors();
var node_server_default = {};
//#endregion
export { node_server_default as default };
