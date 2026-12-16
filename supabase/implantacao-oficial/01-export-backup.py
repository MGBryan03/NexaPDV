#!/usr/bin/env python3
"""Implantacao oficial NexaPDV - passo 01: backup logico SOMENTE LEITURA do Supabase oficial (ynmigmkgvcdlzwhcoejn).

Usa o helper RO (GET/SELECT validado). Exporta esquema (catalogo), dados das
7 tabelas publicas em JSONL fiel (row_to_json como texto) e metadados auth
SEM hashes de senha. Gera manifesto com contagens e sha256.

4.3 (backup definitivo com numeros atualizados):
- NENHUMA contagem esperada hardcoded: expectativas vem de arquivo de
  inventario gerado no congelamento (--expected-file, JSON com "counts")
  ou nao ha validacao de contagem (modo exploratorio, so registra).
- Cada execucao grava em pasta NOVA com timestamp
  (<out-root>/backup-AAAAMMDD-HHMMSSZ/); se o destino existir, aborta.
  Nunca sobrescreve backup anterior.
- Backup FINAL (--final) exige --operacoes-congeladas e --expected-file:
  so rodar com operacoes congeladas, incluindo integracoes que escrevem
  (app/PDV, Edge Functions, cron/outbox, qualquer escrita externa).
  O inventario do congelamento e gerado minutos antes, ja congelado, e
  as contagens do backup final tem que bater exatamente com ele.
- Gera tambem inventario-congelamento.json + empresas-resumo.json na
  pasta do backup (fora do git; contem UUIDs, nunca commitar) para a
  confirmacao manual de UUIDs (4.5) e para servir de --expected-file
  de uma execucao seguinte.
Destino padrao: ~/workspace/nexapdv-migracao-oficial/ (fora do git).
"""
import argparse
import hashlib
import json
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

HELPER = Path.home() / "workspace/custom-connectors/custom.supabase-oficial/bin/supabase_oficial_ro.py"
OUT_ROOT = Path.home() / "workspace/nexapdv-migracao-oficial"
TABLES = ["companies", "user_profiles", "products", "sales", "sale_items",
          "cash_sessions", "cash_movements"]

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
    "function_grants": """
        select p.proname as name,
               oidvectortypes(p.proargtypes) as arguments,
               case when a.grantee = 0 then 'PUBLIC' else r.rolname end as grantee,
               a.privilege_type, a.is_grantable
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
        left join aclexplode(p.proacl) a on true
        left join pg_roles r on r.oid = a.grantee
        where n.nspname = 'public' order by p.proname, arguments, grantee""",
    "schema_grants": """
        select case when a.grantee = 0 then 'PUBLIC' else r.rolname end as grantee,
               a.privilege_type, a.is_grantable
        from pg_namespace n, aclexplode(n.nspacl) a
        left join pg_roles r on r.oid = a.grantee
        where n.nspname = 'public' and n.nspacl is not null
        order by grantee, a.privilege_type""",
    "empresas_resumo": """
        select c.id, c.name, c.created_at,
               (select count(*) from public.sales s where s.company_id = c.id) as vendas,
               (select count(*) from public.products p where p.company_id = c.id) as produtos,
               (select count(*) from public.user_profiles u where u.company_id = c.id) as perfis
        from public.companies c
        order by vendas desc, c.created_at""",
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
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out-root", default=str(OUT_ROOT),
                    help="raiz fora do git; cria backup-<timestamp>/ dentro dela")
    ap.add_argument("--expected-file",
                    help="inventario do congelamento (JSON com 'counts'); "
                         "contagens do backup tem que bater exatamente")
    ap.add_argument("--final", action="store_true",
                    help="backup definitivo da janela (exige congelamento)")
    ap.add_argument("--operacoes-congeladas", action="store_true",
                    help="atestacao: operacoes e integracoes que escrevem congeladas")
    args = ap.parse_args()
    if args.final and not args.operacoes_congeladas:
        raise SystemExit("Recusado: --final exige --operacoes-congeladas "
                         "(incluindo integracoes que escrevem)")
    if args.final and not args.expected_file:
        raise SystemExit("Recusado: --final exige --expected-file do inventario "
                         "gerado no congelamento (sem contagem hardcoded)")
    expected = None
    if args.expected_file:
        expected = json.loads(Path(args.expected_file).read_text(encoding="utf-8"))["counts"]

    stamp = datetime.now(timezone.utc).strftime("%Y%m%d-%H%M%SZ")
    out = Path(args.out_root) / f"backup-{stamp}"
    out.mkdir(parents=True, exist_ok=False)  # aborta se ja existir; nunca sobrescreve
    print(f"destino (pasta nova): {out}")
    started = datetime.now(timezone.utc).isoformat()
    manifest = {"project_ref": "ynmigmkgvcdlzwhcoejn", "started_at_utc": started,
                "mode": "somente leitura (SELECT via helper RO)",
                "final": bool(args.final),
                "operacoes_congeladas": bool(args.operacoes_congeladas),
                "auth_note": "metadados auth sem hashes de senha; login real nao e restauravel deste backup",
                "files": {}, "counts": {}, "validation": {}}

    schema = {}
    for name, sql in SCHEMA_QUERIES.items():
        schema[name] = query(sql)
        print(f"schema/{name}: {len(schema[name])} linhas")
    (out / "schema-catalog.json").write_text(
        json.dumps(schema, indent=2, ensure_ascii=False), encoding="utf-8")
    (out / "empresas-resumo.json").write_text(
        json.dumps(schema.get("empresas_resumo", []), indent=2, ensure_ascii=False),
        encoding="utf-8")

    for name, sql in AUTH_QUERIES.items():
        rows = query(sql)
        (out / f"{name}.json").write_text(
            json.dumps(rows, indent=2, ensure_ascii=False), encoding="utf-8")
        manifest["counts"][name] = len(rows)
        print(f"{name}: {len(rows)} linhas")

    for table in TABLES:
        rows = query(f"select row_to_json(t)::text as j from public.{table} t")
        lines = sorted((r["j"] for r in rows),
                       key=lambda s: (json.loads(s).get("created_at") or "",
                                      json.loads(s).get("id") or ""))
        path = out / f"data-{table}.jsonl"
        path.write_text("\n".join(lines) + ("\n" if lines else ""), encoding="utf-8")
        manifest["counts"][table] = len(lines)
        print(f"data/{table}: {len(lines)} linhas")

    for path in sorted(out.iterdir()):
        if path.name in ("manifest.json", "inventario-congelamento.json"):
            continue
        manifest["files"][path.name] = {"sha256": sha256(path),
                                        "bytes": path.stat().st_size}
    if expected is not None:
        for key, exp in expected.items():
            got = manifest["counts"].get(key)
            manifest["validation"][key] = {"inventario_congelamento": exp,
                                           "backup": got, "ok": got == exp}
        manifest["all_counts_match_inventory"] = all(
            v["ok"] for v in manifest["validation"].values())
    else:
        manifest["all_counts_match_inventory"] = None
        print("AVISO: sem --expected-file; contagens apenas registradas "
              "(modo exploratorio, nao e backup final validado)")
    manifest["finished_at_utc"] = datetime.now(timezone.utc).isoformat()
    (out / "manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    # Inventario reutilizavel como --expected-file (gerado no congelamento).
    (out / "inventario-congelamento.json").write_text(json.dumps(
        {"gerado_em_utc": manifest["finished_at_utc"],
         "counts": manifest["counts"]}, indent=2, ensure_ascii=False),
        encoding="utf-8")
    print(json.dumps(manifest["validation"], indent=2))
    print("all_counts_match_inventory:", manifest["all_counts_match_inventory"])
    print(f"backup em: {out}")
    if expected is not None and not manifest["all_counts_match_inventory"]:
        raise SystemExit("FALHA: contagens divergem do inventario do congelamento; "
                         "nao usar este backup na janela")


if __name__ == "__main__":
    main()
