const url = process.env.SUPABASE_URL!;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;

async function inspect() {
  const res = await fetch(`${url}/rest/v1/`, {
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      Accept: 'application/openapi+json',
    },
  });
  const spec = await res.json();
  const schemas = spec.definitions || spec.components?.schemas || {};
  const tables = Object.keys(schemas);

  if (tables.length === 0) {
    console.log('Resposta bruta:', JSON.stringify(spec).slice(0, 500));
    return;
  }

  for (const t of tables) {
    const def = schemas[t];
    const cols = Object.keys(def.properties || {});
    const req = def.required || [];
    console.log(`\n📋 ${t}:`);
    console.log(`   Colunas: ${cols.join(', ')}`);
    if (req.length) console.log(`   Obrigatórias: ${req.join(', ')}`);
  }
}

inspect().catch(console.error);
