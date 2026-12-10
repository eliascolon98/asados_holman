-- El Fogón de Jholman · registro de pedidos enviados a WhatsApp
-- Corre schema.sql primero. Luego pega este archivo en SQL Editor → Run.
-- Se puede correr varias veces sin dañar nada.

create table if not exists public.pedidos (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  code text not null check (char_length(code) <= 20),
  customer_name text check (char_length(customer_name) <= 80),
  customer_phone text check (char_length(customer_phone) <= 20),
  mode text not null check (mode in ('delivery', 'pickup')),
  payment text check (char_length(payment) <= 20),
  address text check (char_length(address) <= 240),
  items jsonb not null check (jsonb_typeof(items) = 'array' and pg_column_size(items) < 16000),
  item_count int not null check (item_count between 1 and 200),
  subtotal int not null check (subtotal between 0 and 10000000),
  delivery_fee int check (delivery_fee between 0 and 1000000),
  total int not null check (total between 0 and 10000000)
);

create index if not exists pedidos_created_at_idx on public.pedidos (created_at desc);

alter table public.pedidos enable row level security;

-- Los clientes solo pueden AGREGAR pedidos (sin elegir la fecha ni el id);
-- verlos y borrarlos es solo para administradores.
revoke all on public.pedidos from anon, authenticated;
grant insert (code, customer_name, customer_phone, mode, payment, address, items, item_count, subtotal, delivery_fee, total)
  on public.pedidos to anon, authenticated;
grant select, delete on public.pedidos to authenticated;

drop policy if exists "pedidos: todos registran" on public.pedidos;
create policy "pedidos: todos registran" on public.pedidos
  for insert to anon, authenticated with check (true);

drop policy if exists "pedidos: admins ven" on public.pedidos;
create policy "pedidos: admins ven" on public.pedidos
  for select to authenticated using (public.is_admin());

drop policy if exists "pedidos: admins borran" on public.pedidos;
create policy "pedidos: admins borran" on public.pedidos
  for delete to authenticated using (public.is_admin());
