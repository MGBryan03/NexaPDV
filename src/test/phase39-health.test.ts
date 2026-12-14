import { describe, expect, it } from "vitest";
import { buildHealthPayload } from "@/lib/health";

describe("Fase 39.19 — health payload", () => {
  it("configurado: ok, sem vazar URL/chave", () => {
    const p = buildHealthPayload({
      version: "1.20.0",
      environment: "production",
      supabaseUrl: "https://exemplo.supabase.co",
      supabaseAnonKey: "chave-publica",
      now: new Date("2026-12-14T12:00:00Z"),
    });
    expect(p.status).toBe("ok");
    expect(p.checks).toEqual({ app: "ok", supabaseConfigured: true });
    expect(JSON.stringify(p)).not.toContain("supabase.co");
    expect(JSON.stringify(p)).not.toContain("chave-publica");
  });

  it("placeholder/ausente: degraded", () => {
    expect(buildHealthPayload({ version: "1.20.0", environment: "development" }).status).toBe(
      "degraded",
    );
    expect(
      buildHealthPayload({
        version: "1.20.0",
        environment: "development",
        supabaseUrl: "https://supabase.co",
        supabaseAnonKey: "placeholder-anon-key",
      }).checks.supabaseConfigured,
    ).toBe(false);
  });
});
