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
		"mtime": "2026-12-04T15:29:17.753Z",
		"size": 234,
		"path": "../public/assets/activity-DjASkSWb.js"
	},
	"/assets/badge-sx_IJ4i2.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2fb-yJJSQF1Dhpz2VdzNxF2GZzhFbZ8\"",
		"mtime": "2026-12-04T15:29:17.754Z",
		"size": 763,
		"path": "../public/assets/badge-sx_IJ4i2.js"
	},
	"/assets/book-open-BEBeTA3U.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"117-Lf8KFACar9oKkMBaqyyI/3zBxYw\"",
		"mtime": "2026-12-04T15:29:17.754Z",
		"size": 279,
		"path": "../public/assets/book-open-BEBeTA3U.js"
	},
	"/assets/auth-Ct_r7is9.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1c9f-GqdEd/FfQaVO1MrOOIN/718iB/o\"",
		"mtime": "2026-12-04T15:29:17.754Z",
		"size": 7327,
		"path": "../public/assets/auth-Ct_r7is9.js"
	},
	"/assets/building-2-DlZyMBkq.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"17f-tR0C6Re4Iax2mcsh24vfKKr0Di4\"",
		"mtime": "2026-12-04T15:29:17.755Z",
		"size": 383,
		"path": "../public/assets/building-2-DlZyMBkq.js"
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
		"mtime": "2026-12-04T15:29:17.755Z",
		"size": 23468,
		"path": "../public/assets/browser-AJEKSRUs.js"
	},
	"/assets/business-segments-DyuYjEXD.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"ba9-0NSN3W4qVRSy+86XrINc+z8bRCI\"",
		"mtime": "2026-12-04T15:29:17.756Z",
		"size": 2985,
		"path": "../public/assets/business-segments-DyuYjEXD.js"
	},
	"/assets/button-NSdORj-U.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7f37-EpSidfQqse9TiLYnPggjkeC2iFw\"",
		"mtime": "2026-12-04T15:29:17.756Z",
		"size": 32567,
		"path": "../public/assets/button-NSdORj-U.js"
	},
	"/assets/caixa-DibeZ-9D.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"6c84-Xt8Hm5OpJlM0gnW2I7rNKO2+egI\"",
		"mtime": "2026-12-04T15:29:17.756Z",
		"size": 27780,
		"path": "../public/assets/caixa-DibeZ-9D.js"
	},
	"/assets/catalog.repository-CqgSOQtk.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"ab6-8Zft1VCKwfWYJPVCYsCCAX5bXhg\"",
		"mtime": "2026-12-04T15:29:17.757Z",
		"size": 2742,
		"path": "../public/assets/catalog.repository-CqgSOQtk.js"
	},
	"/assets/chevron-up-DLAqnzyJ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"cb-4Wj4ShqIdnjULhNAJcmCor426Qs\"",
		"mtime": "2026-12-04T15:29:17.757Z",
		"size": 203,
		"path": "../public/assets/chevron-up-DLAqnzyJ.js"
	},
	"/assets/check-CAjzqsDR.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7c-kPU8yuBDe1seV9lo+KNimfJ0hQM\"",
		"mtime": "2026-12-04T15:29:17.757Z",
		"size": 124,
		"path": "../public/assets/check-CAjzqsDR.js"
	},
	"/assets/circle-check-Cio-Ez7v.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"b2-OL+8nS7cabZHdXpXeQ2Omc/fB/Q\"",
		"mtime": "2026-12-04T15:29:17.758Z",
		"size": 178,
		"path": "../public/assets/circle-check-Cio-Ez7v.js"
	},
	"/assets/circle-arrow-up-C2v7c4TK.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"181-VeqngTHg0p9jQWGUWuGcgeYaZwE\"",
		"mtime": "2026-12-04T15:29:17.758Z",
		"size": 385,
		"path": "../public/assets/circle-arrow-up-C2v7c4TK.js"
	},
	"/assets/circle-x-DbYCIVO2.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"cf-6rn34KHfbz9UbjHuRSXKgC7eQxg\"",
		"mtime": "2026-12-04T15:29:17.765Z",
		"size": 207,
		"path": "../public/assets/circle-x-DbYCIVO2.js"
	},
	"/assets/clock-BM_cEcqt.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"a9-idaKT56kMFA52Ckzv/XgSnMeyUw\"",
		"mtime": "2026-12-04T15:29:17.767Z",
		"size": 169,
		"path": "../public/assets/clock-BM_cEcqt.js"
	},
	"/assets/clientes-BbO7n0a2.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"8787-5gOXpvFDE8+6lwGIARRb7yZPL9Y\"",
		"mtime": "2026-12-04T15:29:17.766Z",
		"size": 34695,
		"path": "../public/assets/clientes-BbO7n0a2.js"
	},
	"/assets/compras-ZUNL84QT.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"90f6-hy6oR3ZmjoyZnY4Mcwu7h3bEIYE\"",
		"mtime": "2026-12-04T15:29:17.767Z",
		"size": 37110,
		"path": "../public/assets/compras-ZUNL84QT.js"
	},
	"/assets/createLucideIcon-C_LCJTxh.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"4ab-O9+czQKFHMACYTYdFrR18PV0PjE\"",
		"mtime": "2026-12-04T15:29:17.767Z",
		"size": 1195,
		"path": "../public/assets/createLucideIcon-C_LCJTxh.js"
	},
	"/assets/dashboard-D5ipkJRv.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"5e21-GPTupMVx+vZlYzy462pwde1KkMs\"",
		"mtime": "2026-12-04T15:29:17.806Z",
		"size": 24097,
		"path": "../public/assets/dashboard-D5ipkJRv.js"
	},
	"/assets/credit-card-DAWYy-9i.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"cf-WjRMzIZrYmjQ3oWhrvhwikBa2Lg\"",
		"mtime": "2026-12-04T15:29:17.767Z",
		"size": 207,
		"path": "../public/assets/credit-card-DAWYy-9i.js"
	},
	"/assets/data-CWfl6tVl.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"87a-V1smc86/ZUpxPBnILbOuqk4jqCQ\"",
		"mtime": "2026-12-04T15:29:17.807Z",
		"size": 2170,
		"path": "../public/assets/data-CWfl6tVl.js"
	},
	"/assets/desktop-runtime.service-CR1G2UKE.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"56-vVwbxOEHcr1kR9uakV4EJ/gg6LY\"",
		"mtime": "2026-12-04T15:29:17.807Z",
		"size": 86,
		"path": "../public/assets/desktop-runtime.service-CR1G2UKE.js"
	},
	"/assets/dialog-C2B_PJfp.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"8ec4-hneh6XOKgbCCySfw5kEXMHV1Jw0\"",
		"mtime": "2026-12-04T15:29:17.808Z",
		"size": 36548,
		"path": "../public/assets/dialog-C2B_PJfp.js"
	},
	"/assets/dist-C_IUdKtC.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2bc-9TRfk+gcONnsScvMSCIJf1jON7I\"",
		"mtime": "2026-12-04T15:29:17.808Z",
		"size": 700,
		"path": "../public/assets/dist-C_IUdKtC.js"
	},
	"/assets/download-Cqw83qge.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1c56-WFjMH6mrOveLX007a784NdZxuG4\"",
		"mtime": "2026-12-04T15:29:17.809Z",
		"size": 7254,
		"path": "../public/assets/download-Cqw83qge.js"
	},
	"/assets/dollar-sign-DI48tL07.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"db-GUigB18+YdRQdW7Oes40Lmn13YM\"",
		"mtime": "2026-12-04T15:29:17.809Z",
		"size": 219,
		"path": "../public/assets/dollar-sign-DI48tL07.js"
	},
	"/assets/download-Dcm-PIVS.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"e8-0JDEUs5z4426hNA2jYG7Ty2TQPg\"",
		"mtime": "2026-12-04T15:29:17.809Z",
		"size": 232,
		"path": "../public/assets/download-Dcm-PIVS.js"
	},
	"/assets/eye-1J6KlTQe.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"100-qxymbWAKc808X52umN5IJzCM92w\"",
		"mtime": "2026-12-04T15:29:17.810Z",
		"size": 256,
		"path": "../public/assets/eye-1J6KlTQe.js"
	},
	"/assets/file-check-corner-4qcgYIW0.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"13b-Yh7rBVoesOty6j9MhC5l5II20JI\"",
		"mtime": "2026-12-04T15:29:17.810Z",
		"size": 315,
		"path": "../public/assets/file-check-corner-4qcgYIW0.js"
	},
	"/assets/file-spreadsheet-afgznEYH.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1ac-PjzuAHyv85jg5CdZOdKjFtRydpk\"",
		"mtime": "2026-12-04T15:29:17.810Z",
		"size": 428,
		"path": "../public/assets/file-spreadsheet-afgznEYH.js"
	},
	"/assets/file-text-BsrP2OTl.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"181-2Jqpz5mE3PKDd94tjOJ7sGa135M\"",
		"mtime": "2026-12-04T15:29:17.810Z",
		"size": 385,
		"path": "../public/assets/file-text-BsrP2OTl.js"
	},
	"/assets/fiscal-BiVNqRiZ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"5b3c-PVLizrSziNcgDbhWIMTfi1ssfns\"",
		"mtime": "2026-12-04T15:29:17.813Z",
		"size": 23356,
		"path": "../public/assets/fiscal-BiVNqRiZ.js"
	},
	"/assets/financeiro-6XRZ8QQr.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"dfbb-k+TEODxmxrSvYbzoQA+0yOct+Io\"",
		"mtime": "2026-12-04T15:29:17.812Z",
		"size": 57275,
		"path": "../public/assets/financeiro-6XRZ8QQr.js"
	},
	"/assets/flame-Bv66Bamf.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"c7-+fS3GBKuCNer7gcYjkCBiRIbIZo\"",
		"mtime": "2026-12-04T15:29:17.814Z",
		"size": 199,
		"path": "../public/assets/flame-Bv66Bamf.js"
	},
	"/assets/fiscal.service-leOWOh1b.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2c97-WBNhSobp8BHdEAmbnYHSKuZDPBA\"",
		"mtime": "2026-12-04T15:29:17.813Z",
		"size": 11415,
		"path": "../public/assets/fiscal.service-leOWOh1b.js"
	},
	"/assets/gift-8OC7lpZ8.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"15d-BiTw72sS8VMWvs6WBqPlyQ4ekQ0\"",
		"mtime": "2026-12-04T15:29:17.815Z",
		"size": 349,
		"path": "../public/assets/gift-8OC7lpZ8.js"
	},
	"/assets/format-BpATjN2L.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1295-ZbjTWmMn4CsVssV9NreM+mdkOfk\"",
		"mtime": "2026-12-04T15:29:17.814Z",
		"size": 4757,
		"path": "../public/assets/format-BpATjN2L.js"
	},
	"/assets/history-CtpgvZZd.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"ed-naLoO+3LQpiZ9y/kJkmGfY19BwU\"",
		"mtime": "2026-12-04T15:29:17.815Z",
		"size": 237,
		"path": "../public/assets/history-CtpgvZZd.js"
	},
	"/assets/jsx-runtime-Dk72oS4N.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2246-jdmifwUklrWzVvkkm/k29uuTwFE\"",
		"mtime": "2026-12-04T15:29:17.817Z",
		"size": 8774,
		"path": "../public/assets/jsx-runtime-Dk72oS4N.js"
	},
	"/assets/input-Cm_rLKnl.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"26c-v3c8OTdzwX5fayW2RVEdFaKyz1w\"",
		"mtime": "2026-12-04T15:29:17.816Z",
		"size": 620,
		"path": "../public/assets/input-Cm_rLKnl.js"
	},
	"/assets/integracoes-BQCrlpT7.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7667-Sv1DV0eJRdjKfDouHBXBjgDvPgM\"",
		"mtime": "2026-12-04T15:29:17.816Z",
		"size": 30311,
		"path": "../public/assets/integracoes-BQCrlpT7.js"
	},
	"/assets/label-CrRAcv7M.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2ae-PY/zJWRvk9fHLgFsXwfKofhzFwo\"",
		"mtime": "2026-12-04T15:29:17.817Z",
		"size": 686,
		"path": "../public/assets/label-CrRAcv7M.js"
	},
	"/assets/layers-BlizBqH_.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1a5-iqhdkpUvsl+YjP5lam1Js2BuIxk\"",
		"mtime": "2026-12-04T15:29:17.817Z",
		"size": 421,
		"path": "../public/assets/layers-BlizBqH_.js"
	},
	"/assets/log-out-CsqgZYtD.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"e6-Bp4R1n4o0l0fN2DyRFCf1Acsj0M\"",
		"mtime": "2026-12-04T15:29:17.818Z",
		"size": 230,
		"path": "../public/assets/log-out-CsqgZYtD.js"
	},
	"/assets/message-square-Biy44ChI.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"e9-JaBLPHNIkkrNHlvgxmuBP8SG1cM\"",
		"mtime": "2026-12-04T15:29:17.818Z",
		"size": 233,
		"path": "../public/assets/message-square-Biy44ChI.js"
	},
	"/assets/minha-assinatura-DZTUTf9C.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7bfd-bMG7XafdhtdRSt3jxz++tLaUss4\"",
		"mtime": "2026-12-04T15:29:17.819Z",
		"size": 31741,
		"path": "../public/assets/minha-assinatura-DZTUTf9C.js"
	},
	"/assets/index-CPt5IoFs.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"9782f-9mtp6ogOJ1B9TIZrC+JTUKZQldU\"",
		"mtime": "2026-12-04T15:29:17.744Z",
		"size": 620591,
		"path": "../public/assets/index-CPt5IoFs.js"
	},
	"/assets/offline-sync.service-DXHE8sL4.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2497-thdWIT12LB7PpPK2+ajupLDXRoI\"",
		"mtime": "2026-12-04T15:29:17.820Z",
		"size": 9367,
		"path": "../public/assets/offline-sync.service-DXHE8sL4.js"
	},
	"/assets/onboarding-0Q9iL-b3.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"283a-rgOIcdm4CNjvmXGMTn5sCAkCn/M\"",
		"mtime": "2026-12-04T15:29:17.820Z",
		"size": 10298,
		"path": "../public/assets/onboarding-0Q9iL-b3.js"
	},
	"/assets/monitor-dNuPyKvL.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"103-laoO5Ydf2T9nBoHWVMqtVZLSGH4\"",
		"mtime": "2026-12-04T15:29:17.819Z",
		"size": 259,
		"path": "../public/assets/monitor-dNuPyKvL.js"
	},
	"/assets/package-check-0FIF6C3g.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1aa-R0KDF+qxRjAEwFiIje/X8QtDTx4\"",
		"mtime": "2026-12-04T15:29:17.822Z",
		"size": 426,
		"path": "../public/assets/package-check-0FIF6C3g.js"
	},
	"/assets/operacao-CcTU6W3W.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"31e2-PzG8/CVnVlf1QDYj5QfBrFBo2bk\"",
		"mtime": "2026-12-04T15:29:17.820Z",
		"size": 12770,
		"path": "../public/assets/operacao-CcTU6W3W.js"
	},
	"/assets/payments.service-cPez-0eu.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"45a-AdSczshRRKLZXxPIARsNKA9n0KU\"",
		"mtime": "2026-12-04T15:29:17.822Z",
		"size": 1114,
		"path": "../public/assets/payments.service-cPez-0eu.js"
	},
	"/assets/PageFeedback-Bq8oEm4S.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"849-p74uyl6aydJ1kjNkbAuncreI1WY\"",
		"mtime": "2026-12-04T15:29:17.744Z",
		"size": 2121,
		"path": "../public/assets/PageFeedback-Bq8oEm4S.js"
	},
	"/assets/pen-line-Clt_qHz_.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"115-JycujHvC7ZQ1qTacQwlUv6WduTA\"",
		"mtime": "2026-12-04T15:29:17.823Z",
		"size": 277,
		"path": "../public/assets/pen-line-Clt_qHz_.js"
	},
	"/assets/plug-CeHl8_oQ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"11e-j5KnDmFov8lVsPzY8KH1oBACFTU\"",
		"mtime": "2026-12-04T15:29:17.824Z",
		"size": 286,
		"path": "../public/assets/plug-CeHl8_oQ.js"
	},
	"/assets/pdv-CfKTjmUa.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1967f-eNrIETP/oiKslLJoSmcGv5tTg/w\"",
		"mtime": "2026-12-04T15:29:17.822Z",
		"size": 104063,
		"path": "../public/assets/pdv-CfKTjmUa.js"
	},
	"/assets/plus-CHXFBTJV.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"99-9PMiyrW6hvk+qCdlyo3QNd1ui0E\"",
		"mtime": "2026-12-04T15:29:17.824Z",
		"size": 153,
		"path": "../public/assets/plus-CHXFBTJV.js"
	},
	"/assets/play-CObsjM3R.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"be-OXmEhug6EiYmFFCoY1OAHT/NTSA\"",
		"mtime": "2026-12-04T15:29:17.823Z",
		"size": 190,
		"path": "../public/assets/play-CObsjM3R.js"
	},
	"/assets/qr-code-Bw9umrHv.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"28a-dIH+aWe8qz8fqg3UFAM5Md6EmIk\"",
		"mtime": "2026-12-04T15:29:17.825Z",
		"size": 650,
		"path": "../public/assets/qr-code-Bw9umrHv.js"
	},
	"/assets/receipt-Cuo-yJkj.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"124-i3koAyU+AkBD/ghUVH5Ug7w4Vtw\"",
		"mtime": "2026-12-04T15:29:17.826Z",
		"size": 292,
		"path": "../public/assets/receipt-Cuo-yJkj.js"
	},
	"/assets/printer-UzOkcdXl.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"13f-/aqXLAbiZpiwhMACBcWwswGAeyc\"",
		"mtime": "2026-12-04T15:29:17.824Z",
		"size": 319,
		"path": "../public/assets/printer-UzOkcdXl.js"
	},
	"/assets/produtos-BhBOpTBh.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7f12-4K8gWaYe8N/9YDMOJvFRADPz4Rs\"",
		"mtime": "2026-12-04T15:29:17.825Z",
		"size": 32530,
		"path": "../public/assets/produtos-BhBOpTBh.js"
	},
	"/assets/receipt.repository-Dyu9U80x.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"40b-65WrGLIC4XzBoaTI0pDxWXia/N4\"",
		"mtime": "2026-12-04T15:29:17.826Z",
		"size": 1035,
		"path": "../public/assets/receipt.repository-Dyu9U80x.js"
	},
	"/assets/ReceiptPreviewModal-C2N1W-cX.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"3991-6N2sZmsO94ph9lo2tYCUipIhrBM\"",
		"mtime": "2026-12-04T15:29:17.753Z",
		"size": 14737,
		"path": "../public/assets/ReceiptPreviewModal-C2N1W-cX.js"
	},
	"/assets/refresh-cw-Dog8qxKe.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"141-bVOn0cqhv/wc12+2anQe8O4lIqg\"",
		"mtime": "2026-12-04T15:29:17.827Z",
		"size": 321,
		"path": "../public/assets/refresh-cw-Dog8qxKe.js"
	},
	"/assets/relatorios-CVCE3N0r.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"62be-vpHNJrBB4+/+Q4J10pCN13r92I0\"",
		"mtime": "2026-12-04T15:29:17.827Z",
		"size": 25278,
		"path": "../public/assets/relatorios-CVCE3N0r.js"
	},
	"/assets/rocket-DZvVvHgf.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1c4-gnQzRfNC9+kq0dNBtk73ISr6mR0\"",
		"mtime": "2026-12-04T15:29:17.827Z",
		"size": 452,
		"path": "../public/assets/rocket-DZvVvHgf.js"
	},
	"/assets/rotate-ccw-DJ3uRpZV.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"c8-QtFgN2qC23910tEFmXcfhQ41dHo\"",
		"mtime": "2026-12-04T15:29:17.827Z",
		"size": 200,
		"path": "../public/assets/rotate-ccw-DJ3uRpZV.js"
	},
	"/assets/scale-DhiVz4PN.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"14c-nQM/XQ6ILV1hDE2NoPJRLFxrSYQ\"",
		"mtime": "2026-12-04T15:29:17.828Z",
		"size": 332,
		"path": "../public/assets/scale-DhiVz4PN.js"
	},
	"/assets/route-DHddjw2B.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"8efd-zDh715nZpof2QccyKEB1Yl4Y8h8\"",
		"mtime": "2026-12-04T15:29:17.828Z",
		"size": 36605,
		"path": "../public/assets/route-DHddjw2B.js"
	},
	"/assets/search-BfnvExII.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"ae-J+m1+o1gTqjs1kxwUFOBRANg4Vs\"",
		"mtime": "2026-12-04T15:29:17.829Z",
		"size": 174,
		"path": "../public/assets/search-BfnvExII.js"
	},
	"/assets/settings-2-cI5Kzm3r.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"17c-vivIa4sLVXr9IYPsBadMCJ6kMkU\"",
		"mtime": "2026-12-04T15:29:17.830Z",
		"size": 380,
		"path": "../public/assets/settings-2-cI5Kzm3r.js"
	},
	"/assets/send-Cb4BT6Hj.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"122-rvRnq6ctvEtl/R9GNwqx6capH0o\"",
		"mtime": "2026-12-04T15:29:17.829Z",
		"size": 290,
		"path": "../public/assets/send-Cb4BT6Hj.js"
	},
	"/assets/shield-CgCaoYYH.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"110-kwyUJP3TaQmNEQSt7p4skw7o1WI\"",
		"mtime": "2026-12-04T15:29:17.859Z",
		"size": 272,
		"path": "../public/assets/shield-CgCaoYYH.js"
	},
	"/assets/shopping-bag-JXNfKkw5.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"154-DQMlxUsRBOBXfNaIgUygbhnT/3g\"",
		"mtime": "2026-12-04T15:29:17.860Z",
		"size": 340,
		"path": "../public/assets/shopping-bag-JXNfKkw5.js"
	},
	"/assets/shield-check-CYIDD2sb.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"140-/8RrycWmkeYHtAQ3kBFYkgeXzHg\"",
		"mtime": "2026-12-04T15:29:17.859Z",
		"size": 320,
		"path": "../public/assets/shield-check-CYIDD2sb.js"
	},
	"/assets/select-1TT4Oiou.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"dd95-vipi3rDoxmAYZbg37oy53ZOvjsI\"",
		"mtime": "2026-12-04T15:29:17.829Z",
		"size": 56725,
		"path": "../public/assets/select-1TT4Oiou.js"
	},
	"/assets/shopping-cart-CVtSdRCk.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"124-p5zRVQHEfcSEkEg67Bm1VnmHtfg\"",
		"mtime": "2026-12-04T15:29:17.861Z",
		"size": 292,
		"path": "../public/assets/shopping-cart-CVtSdRCk.js"
	},
	"/assets/site-D8amzyxD.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"4fb9-q1vF4jU90QkClvteaBYKJGRNtp0\"",
		"mtime": "2026-12-04T15:29:17.862Z",
		"size": 20409,
		"path": "../public/assets/site-D8amzyxD.js"
	},
	"/assets/sparkles-2pwJeH60.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1ee-ft673Txx+SctDtfyeKfP+TvT/+s\"",
		"mtime": "2026-12-04T15:29:17.862Z",
		"size": 494,
		"path": "../public/assets/sparkles-2pwJeH60.js"
	},
	"/assets/store-88USroNS.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1f2-b1a3ByyCmQnjVQQ5dIRkAK8QSA8\"",
		"mtime": "2026-12-04T15:29:17.863Z",
		"size": 498,
		"path": "../public/assets/store-88USroNS.js"
	},
	"/assets/subscription.service-MLv8Wu8n.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"19d7-JKwrqrN2iefUo9hE61jvmywMjL0\"",
		"mtime": "2026-12-04T15:29:17.864Z",
		"size": 6615,
		"path": "../public/assets/subscription.service-MLv8Wu8n.js"
	},
	"/assets/styles-g3F-nESf.css": {
		"type": "text/css; charset=utf-8",
		"etag": "\"176dc-9I0WtFhx/czq+umh32ls1DZijbU\"",
		"mtime": "2026-12-04T15:29:17.873Z",
		"size": 95964,
		"path": "../public/assets/styles-g3F-nESf.css"
	},
	"/assets/superadmin-GFgCgihm.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"7c93-HEAybh/ckXDn8JvQ89tEdEmbamo\"",
		"mtime": "2026-12-04T15:29:17.864Z",
		"size": 31891,
		"path": "../public/assets/superadmin-GFgCgihm.js"
	},
	"/assets/superadmin.service-qbYBm9cH.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"90c-oaPkAKQfHDDyrBdqHscQJiJRmTo\"",
		"mtime": "2026-12-04T15:29:17.865Z",
		"size": 2316,
		"path": "../public/assets/superadmin.service-qbYBm9cH.js"
	},
	"/assets/suporte-DxWOiqkd.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"6a64-+2cXdMOW2By4JIfymQE9OPy3vHw\"",
		"mtime": "2026-12-04T15:29:17.865Z",
		"size": 27236,
		"path": "../public/assets/suporte-DxWOiqkd.js"
	},
	"/assets/tags-DbocZtro.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"29b-SRbhEOOwFkYSeTDg3kagqqKWUGs\"",
		"mtime": "2026-12-04T15:29:17.866Z",
		"size": 667,
		"path": "../public/assets/tags-DbocZtro.js"
	},
	"/assets/trash-2-yp2UqBJC.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"148-JoqXGbYovxXyrkJzyyq/Aloc5GY\"",
		"mtime": "2026-12-04T15:29:17.866Z",
		"size": 328,
		"path": "../public/assets/trash-2-yp2UqBJC.js"
	},
	"/assets/team.repository-BznlU67b.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"792-bcVFB1LhZRiZUDR3Kt28+YMZD+U\"",
		"mtime": "2026-12-04T15:29:17.866Z",
		"size": 1938,
		"path": "../public/assets/team.repository-BznlU67b.js"
	},
	"/assets/triangle-alert-Bg3Nz-m7.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"109-43AV5wX26/GkBDufTt5SbE9XqkQ\"",
		"mtime": "2026-12-04T15:29:17.866Z",
		"size": 265,
		"path": "../public/assets/triangle-alert-Bg3Nz-m7.js"
	},
	"/assets/truck-D05o4RBk.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"196-b4dhhxuGvwqeJIrn0maydt3v0Lg\"",
		"mtime": "2026-12-04T15:29:17.868Z",
		"size": 406,
		"path": "../public/assets/truck-D05o4RBk.js"
	},
	"/assets/upload-ZoKvKQAL.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"e6-0LaJCj0jj1XszCPcq1Ek2OYffLI\"",
		"mtime": "2026-12-04T15:29:17.868Z",
		"size": 230,
		"path": "../public/assets/upload-ZoKvKQAL.js"
	},
	"/assets/usePermissions-Djbeo37J.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"92c-HkGqJ4Q9VK7sY17h1kRj6yQN3MQ\"",
		"mtime": "2026-12-04T15:29:17.869Z",
		"size": 2348,
		"path": "../public/assets/usePermissions-Djbeo37J.js"
	},
	"/assets/useQuery-CJJmG8MO.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"1f14-qspcU1uW9w1JwHn6h63ouAwrqzg\"",
		"mtime": "2026-12-04T15:29:17.870Z",
		"size": 7956,
		"path": "../public/assets/useQuery-CJJmG8MO.js"
	},
	"/assets/user-plus-KdWBAnFr.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"136-TH0dCdpH/e3uCxM76oqKC03GsRw\"",
		"mtime": "2026-12-04T15:29:17.870Z",
		"size": 310,
		"path": "../public/assets/user-plus-KdWBAnFr.js"
	},
	"/assets/users-BwZkkB-R.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"132-/qxTNuzoVz7CzX59XMdhKdTAMeE\"",
		"mtime": "2026-12-04T15:29:17.871Z",
		"size": 306,
		"path": "../public/assets/users-BwZkkB-R.js"
	},
	"/assets/usuarios-C7_ZNWKV.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"3bb6-w2JCUwK4u73XQnyWADQRwSw97QA\"",
		"mtime": "2026-12-04T15:29:17.871Z",
		"size": 15286,
		"path": "../public/assets/usuarios-C7_ZNWKV.js"
	},
	"/assets/vendas-BrOpUXUP.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"2491-v8o0zBKEuOm769uTrOyzfl0U2Vs\"",
		"mtime": "2026-12-04T15:29:17.872Z",
		"size": 9361,
		"path": "../public/assets/vendas-BrOpUXUP.js"
	},
	"/assets/wallet-BMev7pDJ.js": {
		"type": "text/javascript; charset=utf-8",
		"etag": "\"11e-MjpuEljS85uKV4KhGTXPtFYBt+s\"",
		"mtime": "2026-12-04T15:29:17.873Z",
		"size": 286,
		"path": "../public/assets/wallet-BMev7pDJ.js"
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
