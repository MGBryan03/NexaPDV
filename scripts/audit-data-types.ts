import { execSync } from "node:child_process";

const container = execSync(
  `docker ps --filter "name=supabase_db_" --format "{{.Names}}"`,
  { encoding: "utf-8" }
)
  .trim()
  .split("\n")[0];

if (!container) {
  console.error("Container supabase_db não encontrado.");
  process.exit(1);
}

const sql = `
SELECT
  c.table_name,
  c.column_name,
  c.data_type,
  c.numeric_precision,
  c.numeric_scale
FROM information_schema.columns c
JOIN information_schema.tables t
  ON t.table_schema = c.table_schema AND t.table_name = c.table_name
WHERE c.table_schema = 'public'
  AND t.table_type = 'BASE TABLE'
  AND (
    c.data_type IN ('real', 'double precision', 'timestamp without time zone')
    OR (c.data_type IN ('integer', 'bigint', 'smallint') AND c.column_name ~* '(qty|quantity|stock|weight|price|cost|amount|total|discount|balance|rate|percent|limit)')
    OR (c.data_type = 'numeric' AND c.numeric_scale IS NULL)
    OR c.column_name = 'status'
  )
ORDER BY c.data_type, c.table_name, c.column_name;
`;

const out = execSync(
  `docker exec -i ${container} psql -U postgres -d postgres -c "${sql.replace(/\n/g, " ")}"`,
  { encoding: "utf-8" }
);
console.log(out);
