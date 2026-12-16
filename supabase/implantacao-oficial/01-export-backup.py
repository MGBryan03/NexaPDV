#!/usr/bin/env python3
"""Implantacao oficial NexaPDV - passo 01: backup logico SOMENTE LEITURA do Supabase oficial (ynmigmkgvcdlzwhcoejn).

Usa o helper RO (GET/SELECT validado). Exporta esquema (catalogo), dados das
7 tabelas publicas em JSONL fiel (row_to_json como texto) e metadados auth
SEM hashes de senha. Gera manifesto com contagens e sha256.
Destino: ~/workspace/nexapdv-migracao-oficial/backup/ (fora do git).
"""
import hashlib
import json
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

HELPER = Path.home() / "workspace/custom-connectors/custom.supabase-oficial/bin/supabase_oficial_ro.py"
OUT = Path.home() / "workspace/nexapdv-migracao-oficial/backup"
TABLES = ["companies", "user_profiles", "products", "sales", "sale_items",
          "cash_sessions", "cash_movements"]
EXPECTED = {"companies": 9, "user_profiles": 2, "products": 229, "sales": 652,
            "sale_items": 1982, "cash_sessions": 11, "cash_movements": 4,
            "auth_users": 2}

SCHEMA_QUERIES = {
    "columns": """
        select c.relname as table_name, a.attname as column_name, a.attnum,
               format_type(a.atttypid, a.atttypmod) as data_type,
               a.attnotnull as not_null,
               pg_get_expr(d.adbin, d.adrelid) as column_default,
               a.attidentity as identity_kind, a.attgenerated as generated_kind
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        join pg_attribute a on a.attrelid = c.oid
        left join pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
        where n.nspname = 'public' and c.relkind = 'r'
          and a.attnum > 0 and not a.attisdropped
        order by c.relname, a.attnum""",
    "constraints": """
        select conrelid::regclass::text as table_name, conname, contype,
               pg_get_constraintdef(oid) as definition
        from pg_constraint
        where connamespace = 'public'::regnamespace
        order by table_name, conname""",
    "indexes": """
        select tablename, indexname, indexdef from pg_indexes
        where schemaname = 'public' order by tablename, indexname""",
    "policies": "select * from pg_policies where schemaname = 'public' order by tablename, policyname",
    "rls_flags": """
        select c.relname as table_name, c.relrowsecurity as rls_enabled,
               c.relforcerowsecurity as rls_forced
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' order by c.relname""",
    "functions": """
        select p.proname as name,
               pg_get_function_identity_arguments(p.oid) as arguments,
               pg_get_functiondef(p.oid) as definition
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' order by p.proname, arguments""",
    "triggers": """
        select tgname as name, tgrelid::regclass::text as table_name,
               pg_get_triggerdef(oid) as definition
        from pg_trigger where not tgisinternal order by tgname""",
    "extensions": "select extname, extversion from pg_extension order by extname",
    "enums": """
        select t.typname as type_name, e.enumlabel as label, e.enumsortorder
        from pg_type t join pg_enum e on e.enumtypid = t.oid
        join pg_namespace n on n.oid = t.typnamespace
        where n.nspname = 'public' order by t.typname, e.enumsortorder""",
    "sequences": """
        select sequence_name, data_type, start_value, increment
        from information_schema.sequences where sequence_schema = 'public'
        order by sequence_name""",
    "views": "select viewname, definition from pg_views where schemaname = 'public' order by viewname",
    "grants": """
        select table_name, grantee, privilege_type
        from information_schema.role_table_grants
        where table_schema = 'public' order by table_name, grantee, privilege_type""",
}

AUTH_QUERIES = {
    # metadados apenas: NUNCA encrypted_password / tokens
    "auth_users": """
        select id, email, phone, aud, role, created_at, updated_at,
               last_sign_in_at, email_confirmed_at, phone_confirmed_at,
               raw_app_meta_data, raw_user_meta_data, is_anonymous,
               banned_until, deleted_at
        from auth.users order by created_at""",
    "auth_identities": """
        select id, user_id, provider, provider_id, created_at, updated_at,
               last_sign_in_at
        from auth.identities order by created_at""",
}


def query(sql):
    with tempfile.NamedTemporaryFile("w", suffix=".sql", delete=False) as fh:
        fh.write(sql)
        path = fh.name
    proc = subprocess.run([sys.executable, str(HELPER), "query", path],
                          capture_output=True, text=True, timeout=180)
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or proc.stdout.strip())
    return json.loads(proc.stdout)


def sha256(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    started = datetime.now(timezone.utc).isoformat()
    manifest = {"project_ref": "ynmigmkgvcdlzwhcoejn", "started_at_utc": started,
                "mode": "somente leitura (SELECT via helper RO)",
                "auth_note": "metadados auth sem hashes de senha; login real nao e restauravel deste backup",
                "files": {}, "counts": {}, "validation": {}}

    schema = {}
    for name, sql in SCHEMA_QUERIES.items():
        schema[name] = query(sql)
        print(f"schema/{name}: {len(schema[name])} linhas")
    (OUT / "schema-catalog.json").write_text(
        json.dumps(schema, indent=2, ensure_ascii=False), encoding="utf-8")

    for name, sql in AUTH_QUERIES.items():
        rows = query(sql)
        (OUT / f"{name}.json").write_text(
            json.dumps(rows, indent=2, ensure_ascii=False), encoding="utf-8")
        manifest["counts"][name] = len(rows)
        print(f"{name}: {len(rows)} linhas")

    for table in TABLES:
        rows = query(f"select row_to_json(t)::text as j from public.{table} t")
        lines = sorted((r["j"] for r in rows),
                       key=lambda s: (json.loads(s).get("created_at") or "",
                                      json.loads(s).get("id") or ""))
        path = OUT / f"data-{table}.jsonl"
        path.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")
        manifest["counts"][table] = len(lines)
        print(f"data/{table}: {len(lines)} linhas")

    for path in sorted(OUT.iterdir()):
        if path.name == "manifest.json":
            continue
        manifest["files"][path.name] = {"sha256": sha256(path),
                                        "bytes": path.stat().st_size}
    for key, expected in EXPECTED.items():
        got = manifest["counts"].get(key)
        manifest["validation"][key] = {"inventario": expected, "backup": got,
                                       "ok": got == expected}
    manifest["finished_at_utc"] = datetime.now(timezone.utc).isoformat()
    manifest["all_counts_match_inventory"] = all(
        v["ok"] for v in manifest["validation"].values())
    (OUT / "manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(manifest["validation"], indent=2))
    print("all_counts_match_inventory:", manifest["all_counts_match_inventory"])


if __name__ == "__main__":
    main()
