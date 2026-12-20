// Recuperação de chunk obsoleto após deploy.
//
// A janela do aplicativo (atalho em modo app) pode ficar aberta com o HTML
// da release anterior. Depois de um deploy os assets ganham hashes novos e
// os antigos somem: o import dinâmico da rota falha com 404 e a tela de
// erro aparece, mesmo com o servidor saudável. Recarregar o documento uma
// única vez busca o HTML novo e resolve; o guarda em sessionStorage evita
// loop de reload se o erro for outro.

const RELOAD_GUARD_KEY = "nexapdv:chunk-reload-attempted";

const CHUNK_ERROR_PATTERNS = [
  /failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /importing a module script failed/i,
  /chunkloaderror/i,
  /loading chunk \S+ failed/i,
  /unable to preload css/i,
];

export function isChunkLoadError(error: unknown): boolean {
  const message = error instanceof Error ? `${error.name} ${error.message}` : String(error ?? "");
  return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

type ReloadDeps = {
  storage: Pick<Storage, "getItem" | "setItem">;
  reload: () => void;
};

/** Recarrega uma vez se for erro de chunk. Retorna true se recarregou. */
export function reloadOnceForChunkError(error: unknown, deps: ReloadDeps): boolean {
  if (!isChunkLoadError(error)) return false;
  try {
    if (deps.storage.getItem(RELOAD_GUARD_KEY)) return false;
    deps.storage.setItem(RELOAD_GUARD_KEY, "1");
  } catch {
    // sessionStorage indisponível: ainda vale uma tentativa de reload.
  }
  deps.reload();
  return true;
}
