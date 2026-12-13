const { app } = require("electron");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

let sqliteDb = null;
let jsonStorePath = null;
let jsonState = {
  terminal_id: null,
  license_cache: null,
  products_cache: [],
  customers_cache: [],
  sync_queue: [],
};

function getStorageDir() {
  const dir = path.join(app.getPath("userData"), "nexapdv-offline");
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function getOrCreateTerminalId() {
  const idFile = path.join(getStorageDir(), "terminal.id");
  if (fs.existsSync(idFile)) {
    return fs.readFileSync(idFile, "utf8").trim();
  }
  const newId = `TERM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  fs.writeFileSync(idFile, newId, "utf8");
  return newId;
}

function saveJsonFallback() {
  if (!jsonStorePath) return;
  const tmpFile = `${jsonStorePath}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(jsonState, null, 2), "utf8");
  fs.renameSync(tmpFile, jsonStorePath);
}

function initOfflineDatabase() {
  const dir = getStorageDir();
  const terminalId = getOrCreateTerminalId();

  try {
    // Usa node:sqlite nativo (Electron 33+ / Node 22.5+)
    const { DatabaseSync } = require("node:sqlite");
    const dbPath = path.join(dir, "nexapdv_local.sqlite");
    sqliteDb = new DatabaseSync(dbPath);

    sqliteDb.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;

      CREATE TABLE IF NOT EXISTS meta_config (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS products_cache (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        stock_qty REAL NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS customers_cache (
        id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sync_queue (
        client_operation_id TEXT PRIMARY KEY,
        company_id TEXT NOT NULL,
        terminal_id TEXT NOT NULL,
        operation_type TEXT NOT NULL,
        payload TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        attempts INTEGER NOT NULL DEFAULT 0,
        last_error TEXT,
        created_at TEXT NOT NULL,
        synced_at TEXT
      );
    `);

    sqliteDb
      .prepare("INSERT OR IGNORE INTO meta_config (key, value) VALUES ('terminal_id', ?)")
      .run(terminalId);

    return { engine: "sqlite", terminalId };
  } catch (err) {
    // Fallback ACID via atomic write (arquivo .tmp -> rename)
    jsonStorePath = path.join(dir, "nexapdv_local_store.json");
    if (fs.existsSync(jsonStorePath)) {
      try {
        jsonState = JSON.parse(fs.readFileSync(jsonStorePath, "utf8"));
      } catch {
        // Mantém estado limpo se corrompido
      }
    }
    jsonState.terminal_id = terminalId;
    saveJsonFallback();
    return { engine: "atomic-json", terminalId };
  }
}

function setMeta(key, value) {
  const serialized = JSON.stringify(value);
  if (sqliteDb) {
    sqliteDb
      .prepare(
        "INSERT INTO meta_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      )
      .run(key, serialized);
  } else {
    jsonState[key] = value;
    saveJsonFallback();
  }
}

function getMeta(key) {
  if (sqliteDb) {
    const row = sqliteDb.prepare("SELECT value FROM meta_config WHERE key = ?").get(key);
    return row ? JSON.parse(row.value) : null;
  }
  return jsonState[key] ?? null;
}

function cacheCatalog(companyId, products, customers) {
  const now = new Date().toISOString();
  if (sqliteDb) {
    const delProd = sqliteDb.prepare("DELETE FROM products_cache WHERE company_id = ?");
    const insProd = sqliteDb.prepare(
      "INSERT INTO products_cache (id, company_id, payload, stock_qty, updated_at) VALUES (?, ?, ?, ?, ?)",
    );
    delProd.run(companyId);
    for (const p of products || []) {
      insProd.run(
        String(p.id),
        companyId,
        JSON.stringify(p),
        Number(p.stock_quantity ?? p.stock ?? 0),
        now,
      );
    }

    const delCust = sqliteDb.prepare("DELETE FROM customers_cache WHERE company_id = ?");
    const insCust = sqliteDb.prepare(
      "INSERT INTO customers_cache (id, company_id, payload, updated_at) VALUES (?, ?, ?, ?)",
    );
    delCust.run(companyId);
    for (const c of customers || []) {
      insCust.run(String(c.id), companyId, JSON.stringify(c), now);
    }
  } else {
    jsonState.products_cache = (products || []).map((p) => ({
      ...p,
      company_id: companyId,
    }));
    jsonState.customers_cache = (customers || []).map((c) => ({
      ...c,
      company_id: companyId,
    }));
    saveJsonFallback();
  }
  setMeta(`last_sync_${companyId}`, now);
  return { ok: true, updatedAt: now };
}

function getCachedCatalog(companyId) {
  if (sqliteDb) {
    const prodRows = sqliteDb
      .prepare("SELECT payload, stock_qty FROM products_cache WHERE company_id = ?")
      .all(companyId);
    const custRows = sqliteDb
      .prepare("SELECT payload FROM customers_cache WHERE company_id = ?")
      .all(companyId);
    return {
      products: prodRows.map((r) => ({ ...JSON.parse(r.payload), stock_quantity: r.stock_qty })),
      customers: custRows.map((r) => JSON.parse(r.payload)),
      lastSyncAt: getMeta(`last_sync_${companyId}`),
    };
  }
  return {
    products: (jsonState.products_cache || []).filter((p) => p.company_id === companyId),
    customers: (jsonState.customers_cache || []).filter((c) => c.company_id === companyId),
    lastSyncAt: getMeta(`last_sync_${companyId}`),
  };
}

function enqueueOperation(op) {
  const terminalId = getOrCreateTerminalId();
  const now = new Date().toISOString();

  if (sqliteDb) {
    sqliteDb
      .prepare(
        `INSERT OR IGNORE INTO sync_queue
         (client_operation_id, company_id, terminal_id, operation_type, payload, status, attempts, created_at)
         VALUES (?, ?, ?, ?, ?, 'pending', 0, ?)`,
      )
      .run(
        op.client_operation_id,
        op.company_id,
        terminalId,
        op.operation_type || "sale",
        JSON.stringify(op.payload),
        now,
      );

    // Baixa preventiva no estoque local para evitar venda duplicada no mesmo caixa offline
    if (op.operation_type === "sale" && Array.isArray(op.payload?.items)) {
      const updStock = sqliteDb.prepare(
        "UPDATE products_cache SET stock_qty = MAX(0, stock_qty - ?) WHERE id = ? AND company_id = ?",
      );
      for (const item of op.payload.items) {
        if (item.product_id) {
          updStock.run(Number(item.quantity || 1), String(item.product_id), op.company_id);
        }
      }
    }
  } else {
    const exists = jsonState.sync_queue.some(
      (q) => q.client_operation_id === op.client_operation_id,
    );
    if (!exists) {
      jsonState.sync_queue.push({
        client_operation_id: op.client_operation_id,
        company_id: op.company_id,
        terminal_id: terminalId,
        operation_type: op.operation_type || "sale",
        payload: op.payload,
        status: "pending",
        attempts: 0,
        last_error: null,
        created_at: now,
        synced_at: null,
      });
      if (op.operation_type === "sale" && Array.isArray(op.payload?.items)) {
        for (const item of op.payload.items) {
          const prod = jsonState.products_cache.find(
            (p) => String(p.id) === String(item.product_id) && p.company_id === op.company_id,
          );
          if (prod && typeof prod.stock_quantity === "number") {
            prod.stock_quantity = Math.max(0, prod.stock_quantity - Number(item.quantity || 1));
          }
        }
      }
      saveJsonFallback();
    }
  }

  return { ok: true, terminalId };
}

function listQueue(companyId) {
  if (sqliteDb) {
    const rows = sqliteDb
      .prepare("SELECT * FROM sync_queue WHERE company_id = ? ORDER BY created_at ASC")
      .all(companyId);
    return rows.map((r) => ({ ...r, payload: JSON.parse(r.payload) }));
  }
  return (jsonState.sync_queue || []).filter((q) => q.company_id === companyId);
}

function updateQueueStatus(clientOperationId, status, lastError = null) {
  const now = new Date().toISOString();
  if (sqliteDb) {
    sqliteDb
      .prepare(
        `UPDATE sync_queue
         SET status = ?,
             attempts = attempts + 1,
             last_error = ?,
             synced_at = CASE WHEN ? IN ('synced', 'duplicate_ignored') THEN ? ELSE synced_at END
         WHERE client_operation_id = ?`,
      )
      .run(status, lastError, status, now, clientOperationId);
  } else {
    const item = jsonState.sync_queue.find((q) => q.client_operation_id === clientOperationId);
    if (item) {
      item.status = status;
      item.attempts = (item.attempts || 0) + 1;
      item.last_error = lastError;
      if (status === "synced" || status === "duplicate_ignored") {
        item.synced_at = now;
      }
      saveJsonFallback();
    }
  }
}

module.exports = {
  initOfflineDatabase,
  getOrCreateTerminalId,
  setMeta,
  getMeta,
  cacheCatalog,
  getCachedCatalog,
  enqueueOperation,
  listQueue,
  updateQueueStatus,
};
