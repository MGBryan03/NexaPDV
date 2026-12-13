/**
 * Identificador único da operação de venda (38.6).
 *
 * A venda nasce com um UUID permanente, persistido no terminal antes de
 * qualquer tentativa. A tentativa online, a fila offline, retries e
 * reinicializações usam a MESMA operação: se a resposta se perder depois do
 * commit, a sincronização reenvia o mesmo `client_operation_id` e o servidor
 * devolve a venda já registrada em vez de criar uma segunda.
 *
 * O ID só é descartado após confirmação do servidor, enfileiramento offline
 * (a fila passa a ser dona do ID) ou cancelamento explícito da venda. Se o
 * carrinho mudar DEPOIS de uma tentativa, já não é a mesma operação: nasce
 * um ID novo, para o servidor nunca devolver a venda antiga de um carrinho
 * diferente.
 */

export const CHECKOUT_OPERATION_KEY = "nexapdv.pdv.checkout_operation.v1";

export interface CheckoutOperationState {
  operationId: string;
  createdAt: string;
  /** Impressão do carrinho na primeira tentativa (online ou offline). */
  attemptedFingerprint: string | null;
}

export interface OperationStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function defaultStorage(): OperationStorage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function createOperationId(): string {
  return crypto.randomUUID();
}

/** Impressão estável do conteúdo da venda (itens + desconto + cliente). */
export function saleFingerprint(input: {
  items: { id: string; variantId?: string | null; qty: number }[];
  discount?: number;
  customerName?: string;
  customerPhone?: string;
}): string {
  const items = [...input.items]
    .map((i) => `${i.id}:${i.variantId || ""}:${Number(i.qty || 0)}`)
    .sort()
    .join("|");
  return [
    items,
    `desc=${Number(input.discount || 0).toFixed(2)}`,
    `cli=${(input.customerName || "").trim().toLowerCase()}`,
    `tel=${(input.customerPhone || "").replace(/\D/g, "")}`,
  ].join(";");
}

export function readCheckoutOperation(
  storage: OperationStorage | null = defaultStorage(),
): CheckoutOperationState | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(CHECKOUT_OPERATION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CheckoutOperationState>;
    if (!parsed.operationId || typeof parsed.operationId !== "string") return null;
    return {
      operationId: parsed.operationId,
      createdAt: parsed.createdAt || new Date().toISOString(),
      attemptedFingerprint: parsed.attemptedFingerprint ?? null,
    };
  } catch {
    return null;
  }
}

function writeCheckoutOperation(
  state: CheckoutOperationState,
  storage: OperationStorage | null,
): void {
  try {
    storage?.setItem(CHECKOUT_OPERATION_KEY, JSON.stringify(state));
  } catch {
    // Sem persistência (quota/modo privado) o ID vive só nesta sessão.
  }
}

/**
 * Garante o ID da venda atual: reutiliza o persistido (inclusive após
 * reiniciar o terminal) e só cria outro quando não há ID ou quando o
 * carrinho mudou depois de uma tentativa já feita com o ID anterior.
 */
export function ensureCheckoutOperation(params: {
  fingerprint: string;
  storage?: OperationStorage | null;
  createId?: () => string;
  now?: () => Date;
}): CheckoutOperationState {
  const storage = params.storage === undefined ? defaultStorage() : params.storage;
  const existing = readCheckoutOperation(storage);
  if (
    existing &&
    (existing.attemptedFingerprint === null || existing.attemptedFingerprint === params.fingerprint)
  ) {
    return existing;
  }
  const created: CheckoutOperationState = {
    operationId: (params.createId ?? createOperationId)(),
    createdAt: (params.now ?? (() => new Date()))().toISOString(),
    attemptedFingerprint: null,
  };
  writeCheckoutOperation(created, storage);
  return created;
}

/** Marca que uma tentativa (online ou fila offline) usou este ID. */
export function markCheckoutAttempted(params: {
  operationId: string;
  fingerprint: string;
  storage?: OperationStorage | null;
}): CheckoutOperationState {
  const storage = params.storage === undefined ? defaultStorage() : params.storage;
  const existing = readCheckoutOperation(storage);
  const state: CheckoutOperationState = {
    operationId: params.operationId,
    createdAt: existing?.createdAt || new Date().toISOString(),
    attemptedFingerprint: params.fingerprint,
  };
  writeCheckoutOperation(state, storage);
  return state;
}

/** Restaura o ID de uma venda suspensa/recuperada, com a mesma operação. */
export function restoreCheckoutOperation(params: {
  operationId: string;
  attemptedFingerprint?: string | null;
  storage?: OperationStorage | null;
}): CheckoutOperationState {
  const storage = params.storage === undefined ? defaultStorage() : params.storage;
  const state: CheckoutOperationState = {
    operationId: params.operationId,
    createdAt: new Date().toISOString(),
    attemptedFingerprint: params.attemptedFingerprint ?? null,
  };
  writeCheckoutOperation(state, storage);
  return state;
}

/**
 * Descarta o ID após confirmação/enfileiramento/cancelamento explícito.
 * Com `operationId`, só descarta se for o ID ativo (não apaga a próxima
 * venda que já tenha começado).
 */
export function clearCheckoutOperation(params?: {
  operationId?: string;
  storage?: OperationStorage | null;
}): void {
  const storage = params?.storage === undefined ? defaultStorage() : params.storage;
  if (!storage) return;
  if (params?.operationId) {
    const existing = readCheckoutOperation(storage);
    if (existing && existing.operationId !== params.operationId) return;
  }
  try {
    storage.removeItem(CHECKOUT_OPERATION_KEY);
  } catch {
    // ignora
  }
}

export interface ExistingSaleRef {
  id: string;
  number: number;
  clientOperationId?: string | null;
  idempotencyKey?: string | null;
}

/**
 * Replay idempotente (regra pura): se já existe venda com o mesmo
 * identificador permanente da operação, o resultado é a venda anterior —
 * nenhuma segunda venda, baixa ou pagamento é criado.
 */
export function resolveIdempotentReplay(
  existing: ExistingSaleRef | null | undefined,
  operationId: string,
): { replay: true; saleId: string; number: number } | { replay: false } {
  if (!existing || !operationId) return { replay: false };
  const matches =
    existing.clientOperationId === operationId || existing.idempotencyKey === operationId;
  if (!matches) return { replay: false };
  return { replay: true, saleId: existing.id, number: existing.number };
}
