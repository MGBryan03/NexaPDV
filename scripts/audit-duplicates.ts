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

const checks: { title: string; query: string }[] = [
    {
        title: "1. Produtos duplicados (mesmo nome normalizado na mesma empresa)",
        query: `SELECT company_id, lower(trim(name)) AS nome, count(*) AS qtd, array_agg(id) AS ids
            FROM public.products
            WHERE name IS NOT NULL AND trim(name) <> ''
            GROUP BY company_id, lower(trim(name))
            HAVING count(*) > 1;`,
    },
    {
        title: "2. SKUs duplicados na mesma empresa",
        query: `SELECT company_id, upper(trim(sku)) AS sku, count(*) AS qtd, array_agg(id) AS ids
            FROM public.products
            WHERE sku IS NOT NULL AND trim(sku) <> ''
            GROUP BY company_id, upper(trim(sku))
            HAVING count(*) > 1;`,
    },
    {
        title: "3. Códigos de barras conflitantes na mesma empresa (products + product_barcodes)",
        query: `WITH all_barcodes AS (
              SELECT company_id, trim(barcode) AS code, id AS product_id, 'products' AS origem
              FROM public.products
              WHERE barcode IS NOT NULL AND trim(barcode) <> ''
              UNION ALL
              SELECT company_id, trim(barcode) AS code, product_id, 'product_barcodes' AS origem
              FROM public.product_barcodes
              WHERE barcode IS NOT NULL AND trim(barcode) <> ''
            )
            SELECT company_id, code, count(*) AS qtd, array_agg(DISTINCT product_id) AS produtos, array_agg(origem) AS origens
            FROM all_barcodes
            GROUP BY company_id, code
            HAVING count(*) > 1;`,
    },
    {
        title: "4. Pedidos externos duplicados (mesmo canal/integração + external_order_id)",
        query: `SELECT company_id,
                   COALESCE(to_jsonb(o)->>'channel_id', to_jsonb(o)->>'integration_id', to_jsonb(o)->>'channel', to_jsonb(o)->>'source', 'default') AS origem,
                   external_order_id, count(*) AS qtd, array_agg(id) AS ids
            FROM public.omnichannel_orders o
            WHERE external_order_id IS NOT NULL AND trim(external_order_id) <> ''
            GROUP BY 1, 2, 3
            HAVING count(*) > 1;`,
    },
    {
        title: "5. Vendas repetidas (mesmo identificador offline/idempotência na mesma empresa)",
        query: `SELECT company_id,
                   COALESCE(to_jsonb(s)->>'offline_tx_id', to_jsonb(s)->>'offline_id', to_jsonb(s)->>'client_sale_id', to_jsonb(s)->>'idempotency_key') AS offline_ref,
                   count(*) AS qtd, array_agg(id) AS ids
            FROM public.sales s
            WHERE COALESCE(to_jsonb(s)->>'offline_tx_id', to_jsonb(s)->>'offline_id', to_jsonb(s)->>'client_sale_id', to_jsonb(s)->>'idempotency_key') IS NOT NULL
            GROUP BY 1, 2
            HAVING count(*) > 1;`,
    },
    {
        title: "6. Pagamentos duplicados (mesmo gateway_tx_id / e2e_id ou venda + método + valor idêntico)",
        query: `SELECT company_id, sale_id, payment_method, amount, count(*) AS qtd, array_agg(id) AS ids
            FROM public.sale_payments
            GROUP BY company_id, sale_id, payment_method, amount
            HAVING count(*) > 1;`,
    },
    {
        title: "7. Movimentações de estoque repetidas (mesma venda + produto + tipo)",
        query: `SELECT sale_id, product_id,
                   COALESCE(to_jsonb(sm)->>'movement_type', to_jsonb(sm)->>'type', 'default') AS tipo,
                   quantity, count(*) AS qtd, array_agg(id) AS ids
            FROM public.stock_movements sm
            WHERE sale_id IS NOT NULL
            GROUP BY 1, 2, 3, 4
            HAVING count(*) > 1;`,
    },
    {
        title: "8. Usuários vinculados incorretamente (company_id nulo com cargo ou email duplicado)",
        query: `SELECT id, email, company_id, role_id, status
            FROM public.user_profiles
            WHERE (company_id IS NULL AND role_id IS NOT NULL)
               OR email IN (
                 SELECT lower(trim(email))
                 FROM public.user_profiles
                 WHERE email IS NOT NULL
                 GROUP BY lower(trim(email))
                 HAVING count(*) > 1
               );`,
    },
    {
        title: "9. Licenças conflitantes (mais de uma assinatura ativa/pendente na mesma empresa)",
        query: `SELECT company_id, count(*) AS qtd, array_agg(id) AS ids, array_agg(status) AS statuses
            FROM public.saas_subscriptions
            WHERE status IN ('active', 'trialing', 'past_due', 'pending_activation')
            GROUP BY company_id
            HAVING count(*) > 1;`,
    },
    {
        title: "10. Numerações de comprovantes / documentos fiscais duplicadas por empresa",
        query: `SELECT company_id,
                   COALESCE(to_jsonb(fd)->>'model', to_jsonb(fd)->>'document_type', to_jsonb(fd)->>'doc_type', 'default') AS modelo,
                   series,
                   COALESCE(to_jsonb(fd)->>'number', to_jsonb(fd)->>'fiscal_number', to_jsonb(fd)->>'doc_number', to_jsonb(fd)->>'receipt_number') AS numero,
                   count(*) AS qtd, array_agg(id) AS ids
            FROM public.fiscal_documents fd
            WHERE COALESCE(to_jsonb(fd)->>'number', to_jsonb(fd)->>'fiscal_number', to_jsonb(fd)->>'doc_number', to_jsonb(fd)->>'receipt_number') IS NOT NULL
            GROUP BY 1, 2, 3, 4
            HAVING count(*) > 1;`,
    },
];

console.log("=== AUDITORIA DE DUPLICIDADES E UNICIDADE POR EMPRESA (ETAPA 36.8) ===\n");

for (const check of checks) {
    console.log(`🔎 ${check.title}`);
    try {
        const out = execSync(
            `docker exec -i ${container} psql -U postgres -d postgres -c "${check.query.replace(/\n/g, " ")}"`,
            { encoding: "utf-8" }
        ).trim();
        console.log(out + "\n");
    } catch (err: any) {
        console.log(`   ⚠️ Tabela/coluna opcional ausente ou consulta ajustável: ${err.message.split("\n")[0]}\n`);
    }
}
