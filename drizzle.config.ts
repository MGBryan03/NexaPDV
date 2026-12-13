import "dotenv/config";
import { defineConfig } from "drizzle-kit";

/**
 * GOVERNANÇA DE BANCO — NEXAERP / NEXAPDV (FASE 36.2)
 *
 * Fonte oficial única de verdade (DDL): `supabase/migrations/`
 * O Drizzle é mantido apenas para preservação do histórico legado (`drizzle/migrations/0000_migration.sql`)
 * e eventuais consultas tipadas de leitura.
 *
 * PROIBIDO executar `drizzle-kit push` ou `drizzle-kit generate` para alterar tabelas gerenciadas
 * pelo Supabase (RLS, Triggers, RPCs e Edge Functions).
 */
export default defineConfig({
  dialect: "postgresql",
  schema: "./drizzle/schema.ts",
  out: "./drizzle/migrations",
  schemaFilter: ["public"],
  tablesFilter: ["__drizzle_managed_disabled__"],
  strict: true,
  verbose: true,
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "",
  },
});
