import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { isChunkLoadError, reloadOnceForChunkError } from "@/lib/chunk-reload";

const src = (path: string) => readFileSync(path, "utf8");

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

describe("Recuperação de chunk obsoleto após deploy", () => {
  it("reconhece erros de import dinâmico/chunk", () => {
    expect(
      isChunkLoadError(new Error("Failed to fetch dynamically imported module: /assets/pdv-x.js")),
    ).toBe(true);
    expect(isChunkLoadError(new Error("Importing a module script failed"))).toBe(true);
    expect(isChunkLoadError(new Error("Loading chunk 42 failed"))).toBe(true);
    expect(isChunkLoadError(new Error("Erro de rede qualquer"))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });

  it("recarrega uma única vez e não entra em loop", () => {
    const storage = fakeStorage();
    const reload = vi.fn();
    const error = new Error("Failed to fetch dynamically imported module");
    expect(reloadOnceForChunkError(error, { storage, reload })).toBe(true);
    expect(reloadOnceForChunkError(error, { storage, reload })).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("não recarrega para erro que não é de chunk", () => {
    const reload = vi.fn();
    expect(reloadOnceForChunkError(new Error("boom"), { storage: fakeStorage(), reload })).toBe(
      false,
    );
    expect(reload).not.toHaveBeenCalled();
  });

  it("tela de erro usa a recuperação e HTML sai com no-cache", () => {
    expect(src("src/routes/__root.tsx")).toContain("reloadOnceForChunkError");
    expect(src("src/server.ts")).toContain('"cache-control", "no-cache"');
  });
});
