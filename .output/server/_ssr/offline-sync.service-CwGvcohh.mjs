import { i as supabase } from "./client-CXoBwr5G.mjs";
import { n as checkoutSaleV2 } from "./payments.service-C-lD7-Dv.mjs";
//#region node_modules/.nitro/vite/services/ssr/assets/offline-sync.service-CwGvcohh.mjs
async function resolveOfflineCompanyId() {
	try {
		const id = await resolveOfflineCompanyId();
		if (id) {
			localStorage.setItem("nexapdv_cached_company_id", id);
			return id;
		}
	} catch {}
	return localStorage.getItem("nexapdv_cached_company_id");
}
var IDB_NAME = "nexapdv_offline_idb";
var IDB_STORE = "kv_store";
function openWebIdb() {
	return new Promise((resolve, reject) => {
		const req = indexedDB.open(IDB_NAME, 1);
		req.onupgradeneeded = () => {
			if (!req.result.objectStoreNames.contains(IDB_STORE)) req.result.createObjectStore(IDB_STORE);
		};
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
}
async function idbGet(key, fallback) {
	const db = await openWebIdb();
	return new Promise((resolve) => {
		const req = db.transaction(IDB_STORE, "readonly").objectStore(IDB_STORE).get(key);
		req.onsuccess = () => resolve(req.result !== void 0 ? req.result : fallback);
		req.onerror = () => resolve(fallback);
	});
}
async function idbSet(key, val) {
	const db = await openWebIdb();
	return new Promise((resolve, reject) => {
		const tx = db.transaction(IDB_STORE, "readwrite");
		tx.objectStore(IDB_STORE).put(val, key);
		tx.oncomplete = () => resolve();
		tx.onerror = () => reject(tx.error);
	});
}
async function getOfflineEngineInfo() {
	if (window.nexaOffline?.isElectron) return window.nexaOffline.getStatus();
	let termId = await idbGet("terminal_id", "");
	if (!termId) {
		termId = `WEB-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
		await idbSet("terminal_id", termId);
	}
	return {
		engine: "indexeddb-web",
		terminalId: termId
	};
}
async function refreshOfflineLicenseAndCatalog() {
	const companyId = await resolveOfflineCompanyId();
	if (!companyId) return;
	localStorage.setItem("nexapdv_cached_company_id", companyId);
	if (!navigator.onLine) return;
	const [{ data: comp }, { data: prods }, { data: custs }] = await Promise.all([
		supabase.from("companies").select("offline_enabled, offline_max_hours, offline_max_sales").eq("id", companyId).maybeSingle(),
		supabase.from("products").select("*").eq("company_id", companyId).eq("active", true),
		supabase.from("customers").select("*").eq("company_id", companyId)
	]);
	const policy = {
		offline_enabled: comp?.offline_enabled ?? true,
		offline_max_hours: Number(comp?.offline_max_hours ?? 72),
		offline_max_sales: Number(comp?.offline_max_sales ?? 500),
		last_online_at: (/* @__PURE__ */ new Date()).toISOString()
	};
	if (window.nexaOffline?.isElectron) {
		await window.nexaOffline.setMeta(`license_${companyId}`, policy);
		await window.nexaOffline.cacheCatalog(companyId, prods || [], custs || []);
	} else {
		await idbSet(`license_${companyId}`, policy);
		await idbSet(`catalog_${companyId}`, {
			products: prods || [],
			customers: custs || [],
			lastSyncAt: policy.last_online_at
		});
	}
}
async function listOfflineQueue() {
	const companyId = await resolveOfflineCompanyId();
	if (!companyId) return [];
	if (window.nexaOffline?.isElectron) return window.nexaOffline.listQueue(companyId);
	return idbGet(`queue_${companyId}`, []);
}
async function validateOfflineAllowance() {
	const companyId = await resolveOfflineCompanyId();
	if (!companyId) return {
		allowed: false,
		reason: "Empresa não identificada."
	};
	const policy = window.nexaOffline?.isElectron ? await window.nexaOffline.getMeta(`license_${companyId}`) : await idbGet(`license_${companyId}`, null);
	if (!policy) return {
		allowed: false,
		reason: "Nenhuma sincronização inicial encontrada. Conecte-se à internet ao menos uma vez."
	};
	if (!policy.offline_enabled) return {
		allowed: false,
		reason: "O modo offline não está habilitado no plano desta empresa."
	};
	if ((Date.now() - new Date(policy.last_online_at).getTime()) / 36e5 > policy.offline_max_hours) return {
		allowed: false,
		reason: `Limite de ${policy.offline_max_hours}h sem internet atingido. Conecte-se para renovar a licença offline.`
	};
	if ((await listOfflineQueue()).filter((q) => q.status === "pending").length >= policy.offline_max_sales) return {
		allowed: false,
		reason: `Limite de ${policy.offline_max_sales} vendas offline pendentes atingido.`
	};
	return { allowed: true };
}
async function enqueueOfflineSale(salePayload) {
	const companyId = await resolveOfflineCompanyId();
	if (!companyId) throw new Error("Empresa não identificada.");
	const allowance = await validateOfflineAllowance();
	if (!allowance.allowed) throw new Error(allowance.reason || "Operação offline bloqueada pela política da empresa.");
	const clientOperationId = salePayload.client_operation_id || crypto.randomUUID();
	const enrichedPayload = {
		...salePayload,
		company_id: companyId,
		client_operation_id: clientOperationId,
		offline_created_at: (/* @__PURE__ */ new Date()).toISOString()
	};
	if (window.nexaOffline?.isElectron) return {
		clientOperationId,
		terminalId: (await window.nexaOffline.enqueueOperation({
			client_operation_id: clientOperationId,
			company_id: companyId,
			operation_type: "sale",
			payload: enrichedPayload
		})).terminalId
	};
	const info = await getOfflineEngineInfo();
	const queue = await listOfflineQueue();
	if (!queue.some((q) => q.client_operation_id === clientOperationId)) {
		queue.push({
			client_operation_id: clientOperationId,
			company_id: companyId,
			terminal_id: info.terminalId,
			operation_type: "sale",
			payload: enrichedPayload,
			status: "pending",
			attempts: 0,
			last_error: null,
			created_at: (/* @__PURE__ */ new Date()).toISOString(),
			synced_at: null
		});
		await idbSet(`queue_${companyId}`, queue);
	}
	return {
		clientOperationId,
		terminalId: info.terminalId
	};
}
async function markQueueItem(companyId, clientOperationId, status, lastError = null) {
	if (window.nexaOffline?.isElectron) {
		await window.nexaOffline.updateQueueStatus(clientOperationId, status, lastError);
		return;
	}
	const updated = (await listOfflineQueue()).map((item) => item.client_operation_id === clientOperationId ? {
		...item,
		status,
		attempts: item.attempts + 1,
		last_error: lastError,
		synced_at: status === "synced" || status === "duplicate_ignored" ? (/* @__PURE__ */ new Date()).toISOString() : item.synced_at
	} : item);
	await idbSet(`queue_${companyId}`, updated);
}
var syncInProgress = false;
async function syncPendingOfflineOperations() {
	if (!navigator.onLine || syncInProgress) return {
		synced: 0,
		duplicates: 0,
		conflicts: 0
	};
	const companyId = await resolveOfflineCompanyId();
	if (!companyId) return {
		synced: 0,
		duplicates: 0,
		conflicts: 0
	};
	syncInProgress = true;
	let synced = 0;
	let duplicates = 0;
	let conflicts = 0;
	try {
		const pending = (await listOfflineQueue()).filter((q) => q.status === "pending" || q.status === "error");
		for (const op of pending) try {
			const { data: existingSale } = await supabase.from("sales").select("id").eq("company_id", companyId).eq("client_operation_id", op.client_operation_id).maybeSingle();
			if (existingSale) {
				await markQueueItem(companyId, op.client_operation_id, "duplicate_ignored");
				duplicates++;
				continue;
			}
			const items = op.payload?.items || [];
			const conflictReasons = [];
			for (const item of items) {
				if (!item.product_id) continue;
				const { data: prod } = await supabase.from("products").select("id, name, stock").eq("id", item.product_id).maybeSingle();
				if (prod && Number(prod.stock ?? 0) < Number(item.quantity || 1)) conflictReasons.push(`${prod.name}: estoque atual (${prod.stock}) menor que vendido offline (${item.quantity})`);
			}
			const paymentsList = Array.isArray(op.payload.payments) && op.payload.payments.length > 0 ? op.payload.payments : [{
				method: op.payload.payment_method || "dinheiro",
				amount: Number(op.payload.total || 0)
			}];
			const checkoutRes = await checkoutSaleV2({
				items: items.map((it) => ({
					id: it.product_id,
					qty: Number(it.quantity || 1),
					price: Number(it.unit_price || 0)
				})),
				payments: paymentsList,
				discount: Number(op.payload.discount || 0),
				surcharge: Number(op.payload.surcharge || 0),
				delivery_fee: Number(op.payload.delivery_fee || 0),
				service_fee: Number(op.payload.service_fee || 0),
				idempotency_key: op.client_operation_id,
				customer_name: op.payload.customer_name || "",
				customer_address: op.payload.customer_address || "",
				customer_phone: op.payload.customer_phone || ""
			});
			if (checkoutRes?.sale_id) await supabase.from("sales").update({
				client_operation_id: op.client_operation_id,
				synced_from_offline: true,
				offline_created_at: op.payload.offline_created_at || op.created_at
			}).eq("id", checkoutRes.sale_id);
			const finalStatus = conflictReasons.length > 0 ? "conflict_stock" : "synced";
			const conflictText = conflictReasons.length > 0 ? conflictReasons.join(" | ") : null;
			await supabase.from("offline_sync_logs").insert({
				company_id: companyId,
				terminal_id: op.terminal_id,
				client_operation_id: op.client_operation_id,
				operation_type: "sale",
				status: finalStatus,
				payload: op.payload,
				conflict_details: conflictText
			});
			await markQueueItem(companyId, op.client_operation_id, finalStatus, conflictText);
			if (finalStatus === "conflict_stock") conflicts++;
			else synced++;
		} catch (err) {
			await markQueueItem(companyId, op.client_operation_id, "error", err?.message || "Erro de rede");
		}
		await refreshOfflineLicenseAndCatalog();
	} finally {
		syncInProgress = false;
	}
	return {
		synced,
		duplicates,
		conflicts
	};
}
//#endregion
export { syncPendingOfflineOperations as a, refreshOfflineLicenseAndCatalog as i, getOfflineEngineInfo as n, listOfflineQueue as r, enqueueOfflineSale as t };
