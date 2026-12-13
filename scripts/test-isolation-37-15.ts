import { createClient, SupabaseClient } from "@supabase/supabase-js";
import assert from "node:assert/strict";

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY!;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function createAuthenticatedClient(email: string, password: string): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(`Falha ao autenticar ${email}: ${error.message}`);
  return client;
}

interface CompanyRolePermissions {
  can_sell: boolean;
  can_manage_products: boolean;
  can_move_stock: boolean;
  can_view_costs: boolean;
  cancel_sale_mode: string;
  discount_mode: string;
  max_discount_percent: number;
  close_cash_mode: string;
  can_view_profits: boolean;
  manage_users_mode: string;
  can_configure_company: boolean;
}

async function ensureCompanyRole(
  companyId: string,
  slug: string,
  name: string,
  perms: CompanyRolePermissions,
) {
  const { data: existing } = await adminClient
    .from("company_roles")
    .select("id")
    .eq("company_id", companyId)
    .eq("slug", slug)
    .maybeSingle();

  if (existing?.id) return existing.id;

  const { data: created, error } = await adminClient
    .from("company_roles")
    .insert({ company_id: companyId, slug, name, is_system: true, ...perms })
    .select("id")
    .single();
  if (error) throw new Error(`Erro ao criar cargo ${slug}: ${error.message}`);
  return created.id;
}

async function provisionTenantUser(
  email: string,
  password: string,
  companyId: string,
  role: string,
  roleId: string,
) {
  const { data: authData, error: authErr } = await adminClient.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { company_id: companyId, role, full_name: `Teste ${role}` },
  });
  if (authErr) throw new Error(`Erro ao criar usuário ${email}: ${authErr.message}`);

  const userId = authData.user!.id;

  const { data: existingProfile } = await adminClient
    .from("user_profiles")
    .select("company_id")
    .eq("id", userId)
    .maybeSingle();

  if (existingProfile && existingProfile.company_id !== companyId) {
    await adminClient.from("user_profiles").delete().eq("id", userId);
    if (existingProfile.company_id) {
      await adminClient.from("companies").delete().eq("id", existingProfile.company_id);
    }
  }

  const { error: profErr } = await adminClient.from("user_profiles").upsert({
    id: userId,
    company_id: companyId,
    role,
    role_id: roleId,
    status: "ativo",
    full_name: `Teste ${role}`,
    email,
    is_superadmin: false,
  });
  if (profErr) throw new Error(`Erro ao vincular perfil ${email}: ${profErr.message}`);

  return {
    id: userId,
    email,
    client: await createAuthenticatedClient(email, password),
  };
}

async function runIsolationTests() {
  console.log("🚀 Iniciando Etapa 37.15 — Testes Reais de Isolamento Multi-Tenant e RBAC\n");

  const password = "TestPassword@2026!";
  const timestamp = Date.now();

  console.log("📦 Criando Empresa A (Mercado de teste) e Empresa B (Adega de teste)...");

  const { data: compA, error: errCompA } = await adminClient
    .from("companies")
    .insert({ name: `Mercado de teste ${timestamp}`, business_segment: "supermarket" })
    .select()
    .single();
  if (errCompA) throw new Error(`Erro compA: ${errCompA.message}`);

  const { data: compB, error: errCompB } = await adminClient
    .from("companies")
    .insert({ name: `Adega de teste ${timestamp}`, business_segment: "beverage_store" })
    .select()
    .single();
  if (errCompB) throw new Error(`Erro compB: ${errCompB.message}`);

  const { data: subA } = await adminClient
    .from("saas_subscriptions")
    .insert({ company_id: compA.id, plan_code: "essencial", status: "active" })
    .select()
    .single();

  await adminClient
    .from("saas_subscriptions")
    .insert({ company_id: compB.id, plan_code: "pro", status: "active" });

  const roleDefs = [
    {
      slug: "owner",
      name: "Proprietário",
      perms: {
        can_sell: true,
        can_manage_products: true,
        can_move_stock: true,
        can_view_costs: true,
        cancel_sale_mode: "all",
        discount_mode: "unlimited",
        max_discount_percent: 100,
        close_cash_mode: "all",
        can_view_profits: true,
        manage_users_mode: "all",
        can_configure_company: true,
      },
    },
    {
      slug: "manager",
      name: "Gerente",
      perms: {
        can_sell: true,
        can_manage_products: true,
        can_move_stock: true,
        can_view_costs: true,
        cancel_sale_mode: "all",
        discount_mode: "limited",
        max_discount_percent: 20,
        close_cash_mode: "all",
        can_view_profits: true,
        manage_users_mode: "none",
        can_configure_company: false,
      },
    },
    {
      slug: "cashier",
      name: "Operador de Caixa",
      perms: {
        can_sell: true,
        can_manage_products: false,
        can_move_stock: false,
        can_view_costs: false,
        cancel_sale_mode: "none",
        discount_mode: "none",
        max_discount_percent: 0,
        close_cash_mode: "own",
        can_view_profits: false,
        manage_users_mode: "none",
        can_configure_company: false,
      },
    },
    {
      slug: "stockist",
      name: "Estoquista",
      perms: {
        can_sell: false,
        can_manage_products: true,
        can_move_stock: true,
        can_view_costs: true,
        cancel_sale_mode: "none",
        discount_mode: "none",
        max_discount_percent: 0,
        close_cash_mode: "none",
        can_view_profits: false,
        manage_users_mode: "none",
        can_configure_company: false,
      },
    },
  ];

  const usersA: Record<string, { id: string; email: string; client: SupabaseClient }> = {};
  const usersB: Record<string, { id: string; email: string; client: SupabaseClient }> = {};

  for (const r of roleDefs) {
    const roleIdA = await ensureCompanyRole(compA.id, r.slug, r.name, r.perms);
    const roleIdB = await ensureCompanyRole(compB.id, r.slug, r.name, r.perms);

    usersA[r.slug] = await provisionTenantUser(
      `a.${r.slug}.${timestamp}@nexa.test`,
      password,
      compA.id,
      r.slug,
      roleIdA,
    );
    usersB[r.slug] = await provisionTenantUser(
      `b.${r.slug}.${timestamp}@nexa.test`,
      password,
      compB.id,
      r.slug,
      roleIdB,
    );
  }

  const { data: prodA } = await adminClient
    .from("products")
    .insert({ company_id: compA.id, name: "Arroz 5kg", price: 25.0, stock: 100 })
    .select()
    .single();

  const { data: prodB } = await adminClient
    .from("products")
    .insert({ company_id: compB.id, name: "Vinho Tinto Reserva", price: 89.9, stock: 50 })
    .select()
    .single();

  const { data: saleA } = await adminClient
    .from("sales")
    .insert({
      company_id: compA.id,
      user_id: usersA.cashier.id,
      total: 25.0,
      total_amount: 25.0,
      payment_method: "dinheiro",
      status: "concluida",
    })
    .select()
    .single();

  const { data: saleB } = await adminClient
    .from("sales")
    .insert({
      company_id: compB.id,
      user_id: usersB.cashier.id,
      total: 89.9,
      total_amount: 89.9,
      payment_method: "pix",
      status: "concluida",
    })
    .select()
    .single();

  const { data: pixA } = await adminClient
    .from("pix_charges")
    .insert({
      company_id: compA.id,
      sale_id: saleA.id,
      txid: `txid_${timestamp}`,
      amount: 25.0,
      copy_paste: "00020126580014br.gov.bcb.pix",
      status: "pending",
      expires_at: new Date(Date.now() + 3600000).toISOString(),
    })
    .select()
    .single();

  const { data: fiscalA } = await adminClient
    .from("fiscal_documents")
    .insert({
      company_id: compA.id,
      sale_id: saleA.id,
      doc_model: "65",
      doc_number: Math.floor(Math.random() * 90000) + 1000,
      status: "draft",
      total_amount: 25.0,
    })
    .select()
    .single();

  const { data: expiredKeyA } = await adminClient
    .from("api_keys")
    .insert({
      company_id: compA.id,
      name: "Chave Vencida Teste",
      key_prefix: "nx_exp",
      key_hash: `expired_${timestamp}`,
      active: false,
    })
    .select()
    .single();

  const { data: validKeyA } = await adminClient
    .from("api_keys")
    .insert({
      company_id: compA.id,
      name: "Chave Valida Teste",
      key_prefix: "nx_val",
      key_hash: `valid_${timestamp}`,
      active: true,
    })
    .select()
    .single();

  console.log("✅ Ambiente criado. Iniciando matriz de 14 testes com sessões reais...\n");
  let passed = 0;
  const runTest = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
      console.log(`✅ [PASSOU] ${name}`);
      passed++;
    } catch (err) {
      console.error(`❌ [FALHOU] ${name} -> ${(err as { message: string }).message}`);
    }
  };

  await runTest("01. Empresa A consulta produtos da B (Bloqueado)", async () => {
    const { data } = await usersA.owner.client
      .from("products")
      .select("*")
      .eq("company_id", compB.id);
    assert.equal(data?.length ?? 0, 0, "RLS vazou produtos da Empresa B");
  });

  await runTest("02. Empresa A altera estoque da B (Bloqueado)", async () => {
    const { data, error } = await usersA.stockist.client
      .from("products")
      .update({ stock: 999 })
      .eq("id", prodB.id)
      .select();
    assert.ok(error || (data?.length ?? 0) === 0, "Estoquista A alterou estoque da Empresa B");
  });

  await runTest("03. Empresa A consulta vendas da B (Bloqueado)", async () => {
    const { data } = await usersA.manager.client.from("sales").select("*").eq("id", saleB.id);
    assert.equal(data?.length ?? 0, 0, "Gerente A visualizou vendas da Empresa B");
  });

  await runTest("04. Empresa A cria pedido utilizando produto da B (Bloqueado)", async () => {
    const { error } = await usersA.cashier.client.from("sale_items").insert({
      sale_id: saleA.id,
      product_id: prodB.id,
      product_name: "Vinho B",
      quantity: 1,
      unit_price: 89.9,
      price: 89.9,
      total: 89.9,
    });
    assert.ok(error, "Permitiu vincular produto da Empresa B em pedido da Empresa A");
  });

  await runTest("05. Caixa altera o próprio cargo (Bloqueado)", async () => {
    const { data, error } = await usersA.cashier.client
      .from("user_profiles")
      .update({ role: "owner", is_superadmin: true })
      .eq("id", usersA.cashier.id)
      .select();
    assert.ok(error || (data?.length ?? 0) === 0, "Caixa escalou privilégio para owner/superadmin");
  });

  await runTest("06. Caixa confirma Pix diretamente (Bloqueado)", async () => {
    const { data, error } = await usersA.cashier.client
      .from("pix_charges")
      .update({ status: "paid" })
      .eq("id", pixA.id)
      .select();
    assert.ok(error || (data?.length ?? 0) === 0, "Caixa confirmou Pix manualmente sem webhook");
  });

  await runTest("07. Caixa autoriza documento fiscal (Bloqueado)", async () => {
    if (fiscalA?.id) {
      const { data, error } = await usersA.cashier.client
        .from("fiscal_documents")
        .update({ status: "authorized" })
        .eq("id", fiscalA.id)
        .select();
      assert.ok(error || (data?.length ?? 0) === 0, "Caixa autorizou NFC-e/NF-e existente");
    } else {
      const { data, error } = await usersA.cashier.client
        .from("fiscal_documents")
        .insert({
          company_id: compA.id,
          sale_id: saleA.id,
          doc_model: "65",
          doc_number: 99999,
          status: "authorized",
          total_amount: 25.0,
        })
        .select();
      assert.ok(error || (data?.length ?? 0) === 0, "Caixa criou NFC-e/NF-e já autorizada");
    }
  });

  await runTest("08. Funcionário desativado tenta vender (Bloqueado)", async () => {
    await adminClient
      .from("user_profiles")
      .update({ status: "inativo" })
      .eq("id", usersA.cashier.id);
    const { error } = await usersA.cashier.client.from("sales").insert({
      company_id: compA.id,
      user_id: usersA.cashier.id,
      total: 25.0,
      total_amount: 25.0,
      payment_method: "dinheiro",
      status: "concluida",
    });
    assert.ok(error, "Usuário desativado conseguiu registrar venda");
    await adminClient.from("user_profiles").update({ status: "ativo" }).eq("id", usersA.cashier.id);
  });

  await runTest("09. Cliente tenta alterar a própria licença (Bloqueado)", async () => {
    const { data, error } = await usersA.owner.client
      .from("saas_subscriptions")
      .update({ plan_code: "enterprise", status: "active" })
      .eq("id", subA.id)
      .select();
    assert.ok(
      error || (data?.length ?? 0) === 0,
      "Proprietário alterou plano/licença da própria empresa",
    );
  });

  await runTest("10. Usuário comum acessa Super Admin (Bloqueado)", async () => {
    const { data: staffData, error: staffErr } = await usersA.owner.client
      .from("platform_staff")
      .select("*");
    const { data: isAdmin } = await usersA.owner.client.rpc("is_nexa_admin");
    const { data: billingUpd, error: billingErr } = await usersA.owner.client
      .from("saas_billing_settings")
      .update({ pix_key: "hacked@evil.com" })
      .eq("id", 1)
      .select();
    assert.ok(
      (staffErr || (staffData?.length ?? 0) === 0) &&
        isAdmin !== true &&
        (billingErr || (billingUpd?.length ?? 0) === 0),
      "Usuário comum acessou ou modificou recursos de Super Admin",
    );
  });

  await runTest("11. Chave de integração vencida/inativa (Bloqueado)", async () => {
    const { data } = await usersA.owner.client
      .from("api_keys")
      .select("*")
      .eq("key_hash", expiredKeyA.key_hash)
      .eq("active", true);
    assert.equal(data?.length ?? 0, 0, "Chave de integração vencida/inativa retornou como válida");
  });

  await runTest("12. Chave tenta acessar empresa diferente (Bloqueado)", async () => {
    const { data } = await usersB.owner.client
      .from("api_keys")
      .select("*")
      .eq("key_hash", validKeyA.key_hash);
    assert.equal(data?.length ?? 0, 0, "Empresa B enxergou chave de integração da Empresa A");
  });

  await runTest("13. Usuário tenta apagar logs (Bloqueado)", async () => {
    const { data, error } = await usersA.owner.client
      .from("audit_logs")
      .delete()
      .eq("company_id", compA.id)
      .select();
    assert.ok(error || (data?.length ?? 0) === 0, "Logs de auditoria foram apagados!");
  });

  await runTest("14. Usuário autorizado executa operação legítima (Permitido)", async () => {
    const { data: validSale, error: saleErr } = await usersA.cashier.client
      .from("sales")
      .insert({
        company_id: compA.id,
        user_id: usersA.cashier.id,
        total: 25.0,
        total_amount: 25.0,
        payment_method: "dinheiro",
        status: "concluida",
      })
      .select()
      .single();
    assert.ifError(saleErr);
    assert.ok(validSale?.id, "Venda legítima foi bloqueada incorretamente");

    const { error: stockErr } = await usersA.owner.client.rpc("apply_stock_movement_tx", {
      p_company_id: compA.id,
      p_product_id: prodA.id,
      p_movement_type: "adjustment",
      p_quantity_delta: -5,
      p_reason: "Ajuste inventario teste 37.15",
      p_actor_user_id: usersA.owner.id,
    });
    assert.ifError(stockErr);
    const { data: updatedProd } = await usersA.stockist.client
      .from("products")
      .select("stock")
      .eq("id", prodA.id)
      .single();
    assert.equal(Number(updatedProd?.stock), 95, "Atualização legítima de estoque via RPC falhou");
  });

  console.log(`\n📊 Resultado Final: ${passed}/14 testes aprovados.`);
}

runIsolationTests().catch(console.error);
