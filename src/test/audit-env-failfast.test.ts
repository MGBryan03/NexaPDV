import { describe, expect, it } from "vitest";
import { validateEnvConfig } from "@/lib/env";

describe("Auditoria v1.20.0 §4.7 — env fail-fast", () => {
  it("produção sem Supabase configurado falha", () => {
    expect(() => validateEnvConfig({ appEnv: "production" })).toThrow(/Publicação bloqueada/);
    expect(() =>
      validateEnvConfig({
        appEnv: "production",
        supabaseUrl: "https://supabase.co",
        supabaseAnonKey: "placeholder-anon-key",
      }),
    ).toThrow(/placeholder/);
  });

  it("staging exige https e chave real", () => {
    expect(() =>
      validateEnvConfig({
        appEnv: "staging",
        supabaseUrl: "http://projeto.supabase.co",
        supabaseAnonKey: "chave-real",
      }),
    ).toThrow(/https/);
  });

  it("produção válida passa; desenvolvimento mantém conveniência rotulada", () => {
    // Pré-piloto 4.5 + Revisão 2 §5.1: produção só o projeto OFICIAL
    // (ynmigmkgvcdlzwhcoejn); egfn é desenvolvimento e é rejeitado
    // como produção.
    expect(
      validateEnvConfig({
        appEnv: "production",
        supabaseUrl: "https://ynmigmkgvcdlzwhcoejn.supabase.co",
        supabaseAnonKey: "sb_publishable_abc123def456",
      }),
    ).toEqual({
      supabaseUrl: "https://ynmigmkgvcdlzwhcoejn.supabase.co",
      supabaseAnonKey: "sb_publishable_abc123def456",
    });
    expect(() =>
      validateEnvConfig({
        appEnv: "production",
        supabaseUrl: "https://egfnckltqroptiefzacz.supabase.co",
        supabaseAnonKey: "sb_publishable_abc123def456",
      }),
    ).toThrow(/não é o projeto de produção autorizado/);
    expect(validateEnvConfig({ appEnv: "development" }).supabaseUrl).toBe("https://supabase.co");
  });
});
