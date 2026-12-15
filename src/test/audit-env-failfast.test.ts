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
    expect(
      validateEnvConfig({
        appEnv: "production",
        supabaseUrl: "https://abc.supabase.co",
        supabaseAnonKey: "anon-real",
      }),
    ).toEqual({ supabaseUrl: "https://abc.supabase.co", supabaseAnonKey: "anon-real" });
    expect(validateEnvConfig({ appEnv: "development" }).supabaseUrl).toBe("https://supabase.co");
  });
});
