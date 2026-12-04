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
	"/assets/activity-DjASkSWb.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"ea-KvgWQkIWoMnI1fUnFr1Y2dlnh28\"",
		"mtime": "2026-12-04T12:53:39.285Z",
		"size": 234,
		"path": "../public/assets/activity-DjASkSWb.js"
	},
	"/robots.txt": {
		"type": "text/plain; charset=utf-8",
		"etag": "\"a0-CKGXSIe7TSsqDTmGm/nY1t/o5d0\"",
		"mtime": "2026-10-10T17:10:09.314Z",
		"size": 160,
		"path": "../public/robots.txt"
	},
	"/assets/auth-BQMRvpHQ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1c9f-2Zd1vtfHsE3U6Dc90OoAvKu4aFo\"",
		"mtime": "2026-12-04T12:53:39.285Z",
		"size": 7327,
		"path": "../public/assets/auth-BQMRvpHQ.js"
	},
	"/assets/badge-sx_IJ4i2.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2fb-yJJSQF1Dhpz2VdzNxF2GZzhFbZ8\"",
		"mtime": "2026-12-04T12:53:39.286Z",
		"size": 763,
		"path": "../public/assets/badge-sx_IJ4i2.js"
	},
	"/favicon.ico": {
		"type": "image/vnd.microsoft.icon",
		"etag": "\"17033-a2YrJMaFeiEmqsbUcGnnOi7mDoY\"",
		"mtime": "2026-10-11T01:11:20.588Z",
		"size": 94259,
		"path": "../public/favicon.ico"
	},
	"/assets/book-open-BEBeTA3U.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"117-Lf8KFACar9oKkMBaqyyI/3zBxYw\"",
		"mtime": "2026-12-04T12:53:39.286Z",
		"size": 279,
		"path": "../public/assets/book-open-BEBeTA3U.js"
	},
	"/assets/browser-AJEKSRUs.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"5bac-iLJBST1Ybxqp4OmuLLZspIdwbps\"",
		"mtime": "2026-12-04T12:53:39.287Z",
		"size": 23468,
		"path": "../public/assets/browser-AJEKSRUs.js"
	},
	"/assets/business-segments-DyuYjEXD.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"ba9-0NSN3W4qVRSy+86XrINc+z8bRCI\"",
		"mtime": "2026-12-04T12:53:39.287Z",
		"size": 2985,
		"path": "../public/assets/business-segments-DyuYjEXD.js"
	},
	"/assets/button-NSdORj-U.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7f37-EpSidfQqse9TiLYnPggjkeC2iFw\"",
		"mtime": "2026-12-04T12:53:39.288Z",
		"size": 32567,
		"path": "../public/assets/button-NSdORj-U.js"
	},
	"/assets/building-2-DlZyMBkq.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"17f-tR0C6Re4Iax2mcsh24vfKKr0Di4\"",
		"mtime": "2026-12-04T12:53:39.287Z",
		"size": 383,
		"path": "../public/assets/building-2-DlZyMBkq.js"
	},
	"/assets/caixa-B97esGD3.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"6ce9-Qpa5Q8IaRtswo46BvzPNHNelpPM\"",
		"mtime": "2026-12-04T12:53:39.288Z",
		"size": 27881,
		"path": "../public/assets/caixa-B97esGD3.js"
	},
	"/assets/catalog.repository-C5dwpIK2.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"ab6-lGcQmcgIqtPjyZsi6Z0I2t5YdH4\"",
		"mtime": "2026-12-04T12:53:39.288Z",
		"size": 2742,
		"path": "../public/assets/catalog.repository-C5dwpIK2.js"
	},
	"/assets/check-CAjzqsDR.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7c-kPU8yuBDe1seV9lo+KNimfJ0hQM\"",
		"mtime": "2026-12-04T12:53:39.294Z",
		"size": 124,
		"path": "../public/assets/check-CAjzqsDR.js"
	},
	"/assets/circle-arrow-up-C2v7c4TK.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"181-VeqngTHg0p9jQWGUWuGcgeYaZwE\"",
		"mtime": "2026-12-04T12:53:39.295Z",
		"size": 385,
		"path": "../public/assets/circle-arrow-up-C2v7c4TK.js"
	},
	"/assets/chevron-up-DLAqnzyJ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"cb-4Wj4ShqIdnjULhNAJcmCor426Qs\"",
		"mtime": "2026-12-04T12:53:39.294Z",
		"size": 203,
		"path": "../public/assets/chevron-up-DLAqnzyJ.js"
	},
	"/assets/circle-check-Cio-Ez7v.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"b2-OL+8nS7cabZHdXpXeQ2Omc/fB/Q\"",
		"mtime": "2026-12-04T12:53:39.296Z",
		"size": 178,
		"path": "../public/assets/circle-check-Cio-Ez7v.js"
	},
	"/assets/circle-x-DbYCIVO2.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"cf-6rn34KHfbz9UbjHuRSXKgC7eQxg\"",
		"mtime": "2026-12-04T12:53:39.296Z",
		"size": 207,
		"path": "../public/assets/circle-x-DbYCIVO2.js"
	},
	"/assets/clientes-BAZOtmmr.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"87b6-6Tr+HI60bsPypGC5YnUS1a1eTQ4\"",
		"mtime": "2026-12-04T12:53:39.297Z",
		"size": 34742,
		"path": "../public/assets/clientes-BAZOtmmr.js"
	},
	"/assets/clock-BM_cEcqt.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"a9-idaKT56kMFA52Ckzv/XgSnMeyUw\"",
		"mtime": "2026-12-04T12:53:39.298Z",
		"size": 169,
		"path": "../public/assets/clock-BM_cEcqt.js"
	},
	"/assets/compras-CFto7sXt.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"911b-fH7UthSoA0gDfNB8HQ/Mw4NrmFw\"",
		"mtime": "2026-12-04T12:53:39.298Z",
		"size": 37147,
		"path": "../public/assets/compras-CFto7sXt.js"
	},
	"/assets/createLucideIcon-C_LCJTxh.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"4ab-O9+czQKFHMACYTYdFrR18PV0PjE\"",
		"mtime": "2026-12-04T12:53:39.299Z",
		"size": 1195,
		"path": "../public/assets/createLucideIcon-C_LCJTxh.js"
	},
	"/assets/credit-card-DAWYy-9i.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"cf-WjRMzIZrYmjQ3oWhrvhwikBa2Lg\"",
		"mtime": "2026-12-04T12:53:39.299Z",
		"size": 207,
		"path": "../public/assets/credit-card-DAWYy-9i.js"
	},
	"/assets/dashboard-Bh8oQw5D.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"5e21-4ZE8zk1ZjEcupfuNOg0nbLJMHuw\"",
		"mtime": "2026-12-04T12:53:39.299Z",
		"size": 24097,
		"path": "../public/assets/dashboard-Bh8oQw5D.js"
	},
	"/assets/data-f7RZBZIa.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7dc-fus2fSPSM11/cs0Ke3YZ4kmanpQ\"",
		"mtime": "2026-12-04T12:53:39.300Z",
		"size": 2012,
		"path": "../public/assets/data-f7RZBZIa.js"
	},
	"/assets/desktop-runtime.service-CR1G2UKE.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"56-vVwbxOEHcr1kR9uakV4EJ/gg6LY\"",
		"mtime": "2026-12-04T12:53:39.300Z",
		"size": 86,
		"path": "../public/assets/desktop-runtime.service-CR1G2UKE.js"
	},
	"/assets/dialog-BgPHE0KJ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"8ec4-UQye0dpf1+wHbh8zswj4FIoVJtE\"",
		"mtime": "2026-12-04T12:53:39.301Z",
		"size": 36548,
		"path": "../public/assets/dialog-BgPHE0KJ.js"
	},
	"/assets/dist-BZOMfdVx.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2bc-BmoVF1h33TbFApLEc7K7Hv/EJ5k\"",
		"mtime": "2026-12-04T12:53:39.301Z",
		"size": 700,
		"path": "../public/assets/dist-BZOMfdVx.js"
	},
	"/assets/download-Cqw83qge.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1c56-WFjMH6mrOveLX007a784NdZxuG4\"",
		"mtime": "2026-12-04T12:53:39.302Z",
		"size": 7254,
		"path": "../public/assets/download-Cqw83qge.js"
	},
	"/assets/dollar-sign-DI48tL07.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"db-GUigB18+YdRQdW7Oes40Lmn13YM\"",
		"mtime": "2026-12-04T12:53:39.302Z",
		"size": 219,
		"path": "../public/assets/dollar-sign-DI48tL07.js"
	},
	"/assets/eye-1J6KlTQe.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"100-qxymbWAKc808X52umN5IJzCM92w\"",
		"mtime": "2026-12-04T12:53:39.303Z",
		"size": 256,
		"path": "../public/assets/eye-1J6KlTQe.js"
	},
	"/assets/download-Dcm-PIVS.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"e8-0JDEUs5z4426hNA2jYG7Ty2TQPg\"",
		"mtime": "2026-12-04T12:53:39.303Z",
		"size": 232,
		"path": "../public/assets/download-Dcm-PIVS.js"
	},
	"/assets/file-spreadsheet-afgznEYH.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1ac-PjzuAHyv85jg5CdZOdKjFtRydpk\"",
		"mtime": "2026-12-04T12:53:39.304Z",
		"size": 428,
		"path": "../public/assets/file-spreadsheet-afgznEYH.js"
	},
	"/assets/file-check-corner-4qcgYIW0.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"13b-Yh7rBVoesOty6j9MhC5l5II20JI\"",
		"mtime": "2026-12-04T12:53:39.304Z",
		"size": 315,
		"path": "../public/assets/file-check-corner-4qcgYIW0.js"
	},
	"/assets/file-text-BsrP2OTl.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"181-2Jqpz5mE3PKDd94tjOJ7sGa135M\"",
		"mtime": "2026-12-04T12:53:39.305Z",
		"size": 385,
		"path": "../public/assets/file-text-BsrP2OTl.js"
	},
	"/assets/fiscal.service-CAXDosmc.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2c97-dx5rPc1+QNsFlRt1OQ/udBmFhxE\"",
		"mtime": "2026-12-04T12:53:39.306Z",
		"size": 11415,
		"path": "../public/assets/fiscal.service-CAXDosmc.js"
	},
	"/assets/fiscal-VRE3dHdH.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"5b63-37twA+IlWlladSDYhZec1PCVIog\"",
		"mtime": "2026-12-04T12:53:39.305Z",
		"size": 23395,
		"path": "../public/assets/fiscal-VRE3dHdH.js"
	},
	"/assets/financeiro-DIPlGpOS.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"dfea-tpMJQ+1LPlApFPpVLyH4hDA01eY\"",
		"mtime": "2026-12-04T12:53:39.305Z",
		"size": 57322,
		"path": "../public/assets/financeiro-DIPlGpOS.js"
	},
	"/assets/flame-Bv66Bamf.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"c7-+fS3GBKuCNer7gcYjkCBiRIbIZo\"",
		"mtime": "2026-12-04T12:53:39.306Z",
		"size": 199,
		"path": "../public/assets/flame-Bv66Bamf.js"
	},
	"/assets/gift-8OC7lpZ8.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"15d-BiTw72sS8VMWvs6WBqPlyQ4ekQ0\"",
		"mtime": "2026-12-04T12:53:39.307Z",
		"size": 349,
		"path": "../public/assets/gift-8OC7lpZ8.js"
	},
	"/assets/format-BpATjN2L.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1295-ZbjTWmMn4CsVssV9NreM+mdkOfk\"",
		"mtime": "2026-12-04T12:53:39.306Z",
		"size": 4757,
		"path": "../public/assets/format-BpATjN2L.js"
	},
	"/assets/history-CtpgvZZd.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"ed-naLoO+3LQpiZ9y/kJkmGfY19BwU\"",
		"mtime": "2026-12-04T12:53:39.307Z",
		"size": 237,
		"path": "../public/assets/history-CtpgvZZd.js"
	},
	"/assets/input-Cm_rLKnl.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"26c-v3c8OTdzwX5fayW2RVEdFaKyz1w\"",
		"mtime": "2026-12-04T12:53:39.307Z",
		"size": 620,
		"path": "../public/assets/input-Cm_rLKnl.js"
	},
	"/assets/jsx-runtime-Dk72oS4N.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2246-jdmifwUklrWzVvkkm/k29uuTwFE\"",
		"mtime": "2026-12-04T12:53:39.308Z",
		"size": 8774,
		"path": "../public/assets/jsx-runtime-Dk72oS4N.js"
	},
	"/assets/label-DdzNXMXT.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2ae-8l62D5AbC3/99s+G+Lp3HetIzXg\"",
		"mtime": "2026-12-04T12:53:39.309Z",
		"size": 686,
		"path": "../public/assets/label-DdzNXMXT.js"
	},
	"/assets/layers-BlizBqH_.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1a5-iqhdkpUvsl+YjP5lam1Js2BuIxk\"",
		"mtime": "2026-12-04T12:53:39.309Z",
		"size": 421,
		"path": "../public/assets/layers-BlizBqH_.js"
	},
	"/assets/integracoes-ByZYj1X2.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7696-RS/fkBRJF9unxNlmMkFS3DmYEKQ\"",
		"mtime": "2026-12-04T12:53:39.308Z",
		"size": 30358,
		"path": "../public/assets/integracoes-ByZYj1X2.js"
	},
	"/assets/log-out-CsqgZYtD.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"e6-Bp4R1n4o0l0fN2DyRFCf1Acsj0M\"",
		"mtime": "2026-12-04T12:53:39.309Z",
		"size": 230,
		"path": "../public/assets/log-out-CsqgZYtD.js"
	},
	"/assets/message-square-Biy44ChI.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"e9-JaBLPHNIkkrNHlvgxmuBP8SG1cM\"",
		"mtime": "2026-12-04T12:53:39.310Z",
		"size": 233,
		"path": "../public/assets/message-square-Biy44ChI.js"
	},
	"/assets/minha-assinatura-BDKIM2TV.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7c2c-DYv1uNtKd+i786wjXvD4rYS+nKw\"",
		"mtime": "2026-12-04T12:53:39.310Z",
		"size": 31788,
		"path": "../public/assets/minha-assinatura-BDKIM2TV.js"
	},
	"/assets/index-vnyoIFO_.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"976a1-+i7a23Yx4kcS1Jn/lzH4pOC0dg0\"",
		"mtime": "2026-12-04T12:53:39.283Z",
		"size": 620193,
		"path": "../public/assets/index-vnyoIFO_.js"
	},
	"/assets/monitor-dNuPyKvL.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"103-laoO5Ydf2T9nBoHWVMqtVZLSGH4\"",
		"mtime": "2026-12-04T12:53:39.310Z",
		"size": 259,
		"path": "../public/assets/monitor-dNuPyKvL.js"
	},
	"/assets/onboarding-B9Axw40j.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2869-krrOgmpWfbxocIuHXnbDUJMlBv8\"",
		"mtime": "2026-12-04T12:53:39.312Z",
		"size": 10345,
		"path": "../public/assets/onboarding-B9Axw40j.js"
	},
	"/assets/offline-sync.service-COCbeecU.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"184f-f1pWluXmMnydzW/NarO2N0hnyCc\"",
		"mtime": "2026-12-04T12:53:39.311Z",
		"size": 6223,
		"path": "../public/assets/offline-sync.service-COCbeecU.js"
	},
	"/assets/operacao-CU9h0lm3.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"31e2-6LHfaMY28Av6/mqt95oNxunRh/4\"",
		"mtime": "2026-12-04T12:53:39.312Z",
		"size": 12770,
		"path": "../public/assets/operacao-CU9h0lm3.js"
	},
	"/assets/package-check-0FIF6C3g.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1aa-R0KDF+qxRjAEwFiIje/X8QtDTx4\"",
		"mtime": "2026-12-04T12:53:39.313Z",
		"size": 426,
		"path": "../public/assets/package-check-0FIF6C3g.js"
	},
	"/assets/pdv-D5ELArln.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"19631-GexmFCWN4ULwS2/FBf+TTKfErDc\"",
		"mtime": "2026-12-04T12:53:39.313Z",
		"size": 103985,
		"path": "../public/assets/pdv-D5ELArln.js"
	},
	"/assets/PageFeedback-Bq8oEm4S.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"849-p74uyl6aydJ1kjNkbAuncreI1WY\"",
		"mtime": "2026-12-04T12:53:39.283Z",
		"size": 2121,
		"path": "../public/assets/PageFeedback-Bq8oEm4S.js"
	},
	"/assets/pen-line-Clt_qHz_.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"115-JycujHvC7ZQ1qTacQwlUv6WduTA\"",
		"mtime": "2026-12-04T12:53:39.314Z",
		"size": 277,
		"path": "../public/assets/pen-line-Clt_qHz_.js"
	},
	"/assets/play-CObsjM3R.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"be-OXmEhug6EiYmFFCoY1OAHT/NTSA\"",
		"mtime": "2026-12-04T12:53:39.314Z",
		"size": 190,
		"path": "../public/assets/play-CObsjM3R.js"
	},
	"/assets/plug-CeHl8_oQ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"11e-j5KnDmFov8lVsPzY8KH1oBACFTU\"",
		"mtime": "2026-12-04T12:53:39.314Z",
		"size": 286,
		"path": "../public/assets/plug-CeHl8_oQ.js"
	},
	"/assets/payments.service-NkRCKug4.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"45a-5ipDCPp5UgChktCGjfJPsNxq3Ls\"",
		"mtime": "2026-12-04T12:53:39.313Z",
		"size": 1114,
		"path": "../public/assets/payments.service-NkRCKug4.js"
	},
	"/assets/plus-CHXFBTJV.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"99-9PMiyrW6hvk+qCdlyo3QNd1ui0E\"",
		"mtime": "2026-12-04T12:53:39.315Z",
		"size": 153,
		"path": "../public/assets/plus-CHXFBTJV.js"
	},
	"/assets/produtos-0XUEfHHj.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7f41-i4KxmxxJ9wnw9rGsqbtr189kxmg\"",
		"mtime": "2026-12-04T12:53:39.316Z",
		"size": 32577,
		"path": "../public/assets/produtos-0XUEfHHj.js"
	},
	"/assets/printer-UzOkcdXl.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"13f-/aqXLAbiZpiwhMACBcWwswGAeyc\"",
		"mtime": "2026-12-04T12:53:39.315Z",
		"size": 319,
		"path": "../public/assets/printer-UzOkcdXl.js"
	},
	"/assets/qr-code-Bw9umrHv.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"28a-dIH+aWe8qz8fqg3UFAM5Md6EmIk\"",
		"mtime": "2026-12-04T12:53:39.316Z",
		"size": 650,
		"path": "../public/assets/qr-code-Bw9umrHv.js"
	},
	"/assets/QueryClientProvider-NfZHp1TZ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"fc-gU/j8QNJcD7m+pRratm5RZEYEQU\"",
		"mtime": "2026-12-04T12:53:39.284Z",
		"size": 252,
		"path": "../public/assets/QueryClientProvider-NfZHp1TZ.js"
	},
	"/assets/receipt-Cuo-yJkj.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"124-i3koAyU+AkBD/ghUVH5Ug7w4Vtw\"",
		"mtime": "2026-12-04T12:53:39.317Z",
		"size": 292,
		"path": "../public/assets/receipt-Cuo-yJkj.js"
	},
	"/assets/receipt.repository-NDHFwdJs.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"40b-dD2WMaUAHMGm78h/FqqW3JH3kpk\"",
		"mtime": "2026-12-04T12:53:39.317Z",
		"size": 1035,
		"path": "../public/assets/receipt.repository-NDHFwdJs.js"
	},
	"/assets/ReceiptPreviewModal-CZkeGLFX.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"3991-NDHA/38DXkQig0Bh2mbZ5kJxMAE\"",
		"mtime": "2026-12-04T12:53:39.284Z",
		"size": 14737,
		"path": "../public/assets/ReceiptPreviewModal-CZkeGLFX.js"
	},
	"/assets/refresh-cw-Dog8qxKe.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"141-bVOn0cqhv/wc12+2anQe8O4lIqg\"",
		"mtime": "2026-12-04T12:53:39.317Z",
		"size": 321,
		"path": "../public/assets/refresh-cw-Dog8qxKe.js"
	},
	"/assets/relatorios-C_8xvW1d.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"62be-7EhHpo6Khp3Z5momtjtMWRUckhg\"",
		"mtime": "2026-12-04T12:53:39.318Z",
		"size": 25278,
		"path": "../public/assets/relatorios-C_8xvW1d.js"
	},
	"/assets/rocket-DZvVvHgf.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1c4-gnQzRfNC9+kq0dNBtk73ISr6mR0\"",
		"mtime": "2026-12-04T12:53:39.318Z",
		"size": 452,
		"path": "../public/assets/rocket-DZvVvHgf.js"
	},
	"/assets/rotate-ccw-DJ3uRpZV.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"c8-QtFgN2qC23910tEFmXcfhQ41dHo\"",
		"mtime": "2026-12-04T12:53:39.319Z",
		"size": 200,
		"path": "../public/assets/rotate-ccw-DJ3uRpZV.js"
	},
	"/assets/route-BbGjiB3T.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"8f21-BmB2dNf/5v/he5qGb9KkfSP7Mio\"",
		"mtime": "2026-12-04T12:53:39.319Z",
		"size": 36641,
		"path": "../public/assets/route-BbGjiB3T.js"
	},
	"/assets/scale-DhiVz4PN.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"14c-nQM/XQ6ILV1hDE2NoPJRLFxrSYQ\"",
		"mtime": "2026-12-04T12:53:39.319Z",
		"size": 332,
		"path": "../public/assets/scale-DhiVz4PN.js"
	},
	"/assets/search-BfnvExII.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"ae-J+m1+o1gTqjs1kxwUFOBRANg4Vs\"",
		"mtime": "2026-12-04T12:53:39.321Z",
		"size": 174,
		"path": "../public/assets/search-BfnvExII.js"
	},
	"/assets/select-Djnk-iFJ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"dd95-wKRPClHoXtIFEU5tW26xUaRTrJk\"",
		"mtime": "2026-12-04T12:53:39.322Z",
		"size": 56725,
		"path": "../public/assets/select-Djnk-iFJ.js"
	},
	"/assets/send-Cb4BT6Hj.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"122-rvRnq6ctvEtl/R9GNwqx6capH0o\"",
		"mtime": "2026-12-04T12:53:39.322Z",
		"size": 290,
		"path": "../public/assets/send-Cb4BT6Hj.js"
	},
	"/assets/settings-2-cI5Kzm3r.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"17c-vivIa4sLVXr9IYPsBadMCJ6kMkU\"",
		"mtime": "2026-12-04T12:53:39.322Z",
		"size": 380,
		"path": "../public/assets/settings-2-cI5Kzm3r.js"
	},
	"/assets/shield-CgCaoYYH.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"110-kwyUJP3TaQmNEQSt7p4skw7o1WI\"",
		"mtime": "2026-12-04T12:53:39.323Z",
		"size": 272,
		"path": "../public/assets/shield-CgCaoYYH.js"
	},
	"/assets/shopping-bag-JXNfKkw5.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"154-DQMlxUsRBOBXfNaIgUygbhnT/3g\"",
		"mtime": "2026-12-04T12:53:39.323Z",
		"size": 340,
		"path": "../public/assets/shopping-bag-JXNfKkw5.js"
	},
	"/assets/shield-check-CYIDD2sb.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"140-/8RrycWmkeYHtAQ3kBFYkgeXzHg\"",
		"mtime": "2026-12-04T12:53:39.323Z",
		"size": 320,
		"path": "../public/assets/shield-check-CYIDD2sb.js"
	},
	"/assets/site-Db7ggHX8.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"4fb9-BGExWlyrxo3dSiVJYnL3EA3tjQU\"",
		"mtime": "2026-12-04T12:53:39.324Z",
		"size": 20409,
		"path": "../public/assets/site-Db7ggHX8.js"
	},
	"/assets/shopping-cart-CVtSdRCk.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"124-p5zRVQHEfcSEkEg67Bm1VnmHtfg\"",
		"mtime": "2026-12-04T12:53:39.324Z",
		"size": 292,
		"path": "../public/assets/shopping-cart-CVtSdRCk.js"
	},
	"/assets/sparkles-2pwJeH60.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1ee-ft673Txx+SctDtfyeKfP+TvT/+s\"",
		"mtime": "2026-12-04T12:53:39.325Z",
		"size": 494,
		"path": "../public/assets/sparkles-2pwJeH60.js"
	},
	"/assets/subscription.service-Bo9gcNlF.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"19d7-aoYw3IWplLkIA+Z5oLeehm8lBuA\"",
		"mtime": "2026-12-04T12:53:39.325Z",
		"size": 6615,
		"path": "../public/assets/subscription.service-Bo9gcNlF.js"
	},
	"/assets/superadmin.service-DDCnuPXR.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"90c-x2bKSlgEWDOrX9yk448QoptxMZw\"",
		"mtime": "2026-12-04T12:53:39.326Z",
		"size": 2316,
		"path": "../public/assets/superadmin.service-DDCnuPXR.js"
	},
	"/assets/styles-g3F-nESf.css": {
		"type": "text/css; charset=utf-8",
		"etag": "\"176dc-9I0WtFhx/czq+umh32ls1DZijbU\"",
		"mtime": "2026-12-04T12:53:39.332Z",
		"size": 95964,
		"path": "../public/assets/styles-g3F-nESf.css"
	},
	"/assets/superadmin-CEfAZ25v.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7cc3-sTnYVuo22r/PQ3olXnoUhNn3ayk\"",
		"mtime": "2026-12-04T12:53:39.326Z",
		"size": 31939,
		"path": "../public/assets/superadmin-CEfAZ25v.js"
	},
	"/assets/tags-DbocZtro.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"29b-SRbhEOOwFkYSeTDg3kagqqKWUGs\"",
		"mtime": "2026-12-04T12:53:39.327Z",
		"size": 667,
		"path": "../public/assets/tags-DbocZtro.js"
	},
	"/assets/suporte-D_jmougg.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"6a93-iaHco8IPVDtsNECHBy7qGqrcDAA\"",
		"mtime": "2026-12-04T12:53:39.327Z",
		"size": 27283,
		"path": "../public/assets/suporte-D_jmougg.js"
	},
	"/assets/team.repository-rFlgiGN4.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"792-LUiA4OkO9hbi9tQHNukQ6ENH85U\"",
		"mtime": "2026-12-04T12:53:39.327Z",
		"size": 1938,
		"path": "../public/assets/team.repository-rFlgiGN4.js"
	},
	"/assets/trash-2-yp2UqBJC.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"148-JoqXGbYovxXyrkJzyyq/Aloc5GY\"",
		"mtime": "2026-12-04T12:53:39.328Z",
		"size": 328,
		"path": "../public/assets/trash-2-yp2UqBJC.js"
	},
	"/assets/triangle-alert-Bg3Nz-m7.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"109-43AV5wX26/GkBDufTt5SbE9XqkQ\"",
		"mtime": "2026-12-04T12:53:39.328Z",
		"size": 265,
		"path": "../public/assets/triangle-alert-Bg3Nz-m7.js"
	},
	"/assets/store-88USroNS.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1f2-b1a3ByyCmQnjVQQ5dIRkAK8QSA8\"",
		"mtime": "2026-12-04T12:53:39.325Z",
		"size": 498,
		"path": "../public/assets/store-88USroNS.js"
	},
	"/assets/truck-D05o4RBk.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"196-b4dhhxuGvwqeJIrn0maydt3v0Lg\"",
		"mtime": "2026-12-04T12:53:39.328Z",
		"size": 406,
		"path": "../public/assets/truck-D05o4RBk.js"
	},
	"/assets/usePermissions-aGPfp5lg.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"92c-PxjuJ33tYu+PxcZUrYJESTlAyQA\"",
		"mtime": "2026-12-04T12:53:39.329Z",
		"size": 2348,
		"path": "../public/assets/usePermissions-aGPfp5lg.js"
	},
	"/assets/upload-ZoKvKQAL.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"e6-0LaJCj0jj1XszCPcq1Ek2OYffLI\"",
		"mtime": "2026-12-04T12:53:39.329Z",
		"size": 230,
		"path": "../public/assets/upload-ZoKvKQAL.js"
	},
	"/assets/user-plus-KdWBAnFr.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"136-TH0dCdpH/e3uCxM76oqKC03GsRw\"",
		"mtime": "2026-12-04T12:53:39.330Z",
		"size": 310,
		"path": "../public/assets/user-plus-KdWBAnFr.js"
	},
	"/assets/useQuery-C8DFdK0B.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1f43-he18xGKQgqJ/HN0CrUag8UVoMJ8\"",
		"mtime": "2026-12-04T12:53:39.329Z",
		"size": 8003,
		"path": "../public/assets/useQuery-C8DFdK0B.js"
	},
	"/assets/users-BwZkkB-R.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"132-/qxTNuzoVz7CzX59XMdhKdTAMeE\"",
		"mtime": "2026-12-04T12:53:39.330Z",
		"size": 306,
		"path": "../public/assets/users-BwZkkB-R.js"
	},
	"/assets/wallet-BMev7pDJ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"11e-MjpuEljS85uKV4KhGTXPtFYBt+s\"",
		"mtime": "2026-12-04T12:53:39.331Z",
		"size": 286,
		"path": "../public/assets/wallet-BMev7pDJ.js"
	},
	"/assets/vendas-D2CupPAG.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"24c0-rfiyauuDnHx4G/Tt79J2N2KOV4s\"",
		"mtime": "2026-12-04T12:53:39.331Z",
		"size": 9408,
		"path": "../public/assets/vendas-D2CupPAG.js"
	},
	"/assets/usuarios-B7syOA26.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"3be5-ix3K1TbokAbo24URfbVV5ldA6lk\"",
		"mtime": "2026-12-04T12:53:39.331Z",
		"size": 15333,
		"path": "../public/assets/usuarios-B7syOA26.js"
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
