
create type public.payment_method as enum ('dinheiro','pix','debito','credito');

create table public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  barcode text unique,
  category text not null default 'Bebidas',
  price numeric(10,2) not null check (price >= 0),
  cost numeric(10,2) not null default 0,
  stock integer not null default 0,
  min_stock integer not null default 0,
  active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.cash_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid(),
  opened_at timestamptz not null default now(),
  opening_amount numeric(10,2) not null default 0,
  closed_at timestamptz,
  counted_amount numeric(10,2),
  expected_amount numeric(10,2),
  notes text
);
create unique index one_open_session on public.cash_sessions ((closed_at is null)) where closed_at is null;

create table public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.cash_sessions(id) on delete cascade,
  kind text not null check (kind in ('sangria','suprimento')),
  amount numeric(10,2) not null check (amount > 0),
  reason text,
  created_at timestamptz not null default now()
);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  number bigserial,
  session_id uuid not null references public.cash_sessions(id),
  user_id uuid not null default auth.uid(),
  subtotal numeric(10,2) not null,
  discount numeric(10,2) not null default 0,
  total numeric(10,2) not null,
  payment_method public.payment_method not null,
  amount_paid numeric(10,2) not null,
  change_amount numeric(10,2) not null default 0,
  status text not null default 'concluida' check (status in ('concluida','cancelada')),
  created_at timestamptz not null default now()
);

create table public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid not null references public.products(id),
  product_name text not null,
  quantity integer not null check (quantity > 0),
  unit_price numeric(10,2) not null,
  total numeric(10,2) not null
);

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  kind text not null check (kind in ('entrada','saida','venda','ajuste','cancelamento')),
  quantity integer not null,
  reason text,
  sale_id uuid references public.sales(id),
  created_at timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['products','cash_sessions','cash_movements','sales','sale_items','stock_movements'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy "auth full access" on public.%I for all to authenticated using (true) with check (true)', t);
  end loop;
end $$;
grant usage on sequence public.sales_number_seq to authenticated;

-- Atomic sale finalization
create or replace function public.finalize_sale(_items jsonb, _payment public.payment_method, _amount_paid numeric, _discount numeric default 0)
returns uuid language plpgsql security invoker set search_path = public as $$
declare
  _session uuid; _sale uuid; _sub numeric := 0; _total numeric; it jsonb; p record; q int;
begin
  if auth.uid() is null then raise exception 'Não autenticado'; end if;
  select id into _session from cash_sessions where closed_at is null limit 1;
  if _session is null then raise exception 'Caixa fechado. Abra o caixa antes de vender.'; end if;
  if jsonb_array_length(_items) = 0 then raise exception 'Carrinho vazio'; end if;

  for it in select * from jsonb_array_elements(_items) loop
    q := (it->>'quantity')::int;
    select * into p from products where id = (it->>'product_id')::uuid and active for update;
    if not found then raise exception 'Produto inválido'; end if;
    if q <= 0 then raise exception 'Quantidade inválida'; end if;
    if p.stock < q then raise exception 'Estoque insuficiente para %', p.name; end if;
    _sub := _sub + p.price * q;
  end loop;

  _discount := coalesce(_discount,0);
  if _discount < 0 or _discount > _sub then raise exception 'Desconto inválido'; end if;
  _total := _sub - _discount;
  if _payment = 'dinheiro' and _amount_paid < _total then raise exception 'Valor pago insuficiente'; end if;
  if _payment <> 'dinheiro' then _amount_paid := _total; end if;

  insert into sales(session_id, subtotal, discount, total, payment_method, amount_paid, change_amount)
  values (_session, _sub, _discount, _total, _payment, _amount_paid, _amount_paid - _total) returning id into _sale;

  for it in select * from jsonb_array_elements(_items) loop
    q := (it->>'quantity')::int;
    select * into p from products where id = (it->>'product_id')::uuid;
    insert into sale_items(sale_id, product_id, product_name, quantity, unit_price, total)
      values (_sale, p.id, p.name, q, p.price, p.price*q);
    update products set stock = stock - q, updated_at = now() where id = p.id;
    insert into stock_movements(product_id, kind, quantity, sale_id) values (p.id, 'venda', -q, _sale);
  end loop;
  return _sale;
end $$;

create or replace function public.cancel_sale(_sale uuid)
returns void language plpgsql security invoker set search_path = public as $$
declare r record;
begin
  update sales set status='cancelada' where id=_sale and status='concluida';
  if not found then raise exception 'Venda não encontrada ou já cancelada'; end if;
  for r in select * from sale_items where sale_id=_sale loop
    update products set stock = stock + r.quantity where id = r.product_id;
    insert into stock_movements(product_id, kind, quantity, sale_id, reason) values (r.product_id,'cancelamento', r.quantity, _sale, 'Cancelamento de venda');
  end loop;
end $$;

create or replace function public.adjust_stock(_product uuid, _kind text, _qty int, _reason text)
returns void language plpgsql security invoker set search_path = public as $$
declare d int;
begin
  if _kind not in ('entrada','saida','ajuste') then raise exception 'Tipo inválido'; end if;
  d := case when _kind='saida' then -abs(_qty) else _qty end;
  update products set stock = stock + d, updated_at=now() where id=_product;
  insert into stock_movements(product_id, kind, quantity, reason) values (_product, _kind, d, _reason);
end $$;

grant execute on function public.finalize_sale, public.cancel_sale, public.adjust_stock to authenticated;
revoke execute on function public.finalize_sale, public.cancel_sale, public.adjust_stock from anon;

insert into public.products (name, barcode, category, price, cost, stock, min_stock, is_demo) values
('Cerveja Lata 350ml (DEMO)','7891000000011','Cervejas',6.00,3.20,120,24,true),
('Cerveja Long Neck (DEMO)','7891000000028','Cervejas',9.00,4.80,60,12,true),
('Cerveja 600ml (DEMO)','7891000000035','Cervejas',14.00,7.50,48,12,true),
('Refrigerante Lata (DEMO)','7891000000042','Refrigerantes',5.00,2.50,72,12,true),
('Água Mineral 500ml (DEMO)','7891000000059','Água',3.00,1.00,80,20,true),
('Porção de Batata (DEMO)','2000000000017','Porções',28.00,9.00,30,5,true),
('Porção de Calabresa (DEMO)','2000000000024','Porções',35.00,12.00,20,5,true),
('Amendoim (DEMO)','2000000000031','Petiscos',4.00,1.50,40,10,true);
