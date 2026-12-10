-- El Fogón de Jholman · base de datos en Supabase
-- Pégalo completo en Supabase → SQL Editor → New query → Run.
-- Se puede correr varias veces sin dañar nada.

-- 1) Todo el menú y la configuración de la tienda, en una sola fila
create table if not exists public.tienda (
  id int primary key default 1 check (id = 1),
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- 2) Quién puede administrar (cuentas creadas en Authentication → Users)
create table if not exists public.admins (
  user_id uuid primary key references auth.users on delete cascade
);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;

alter table public.tienda enable row level security;
alter table public.admins enable row level security;

grant select on public.tienda to anon, authenticated;
grant insert, update on public.tienda to authenticated;
grant select on public.admins to authenticated;
grant execute on function public.is_admin() to anon, authenticated;

-- Cualquiera puede ver el menú; solo los administradores lo cambian
drop policy if exists "tienda: todos leen" on public.tienda;
create policy "tienda: todos leen" on public.tienda
  for select to anon, authenticated using (true);

drop policy if exists "tienda: admins crean" on public.tienda;
create policy "tienda: admins crean" on public.tienda
  for insert to authenticated with check (public.is_admin());

drop policy if exists "tienda: admins editan" on public.tienda;
create policy "tienda: admins editan" on public.tienda
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admins: ver mi fila" on public.admins;
create policy "admins: ver mi fila" on public.admins
  for select to authenticated using (user_id = auth.uid());

-- 3) Fotos de los platos (públicas para ver, solo admins suben)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "fotos: admins suben" on storage.objects;
create policy "fotos: admins suben" on storage.objects
  for insert to authenticated with check (bucket_id = 'fotos' and public.is_admin());

drop policy if exists "fotos: admins cambian" on storage.objects;
create policy "fotos: admins cambian" on storage.objects
  for update to authenticated using (bucket_id = 'fotos' and public.is_admin());

drop policy if exists "fotos: admins borran" on storage.objects;
create policy "fotos: admins borran" on storage.objects
  for delete to authenticated using (bucket_id = 'fotos' and public.is_admin());

-- 4) Usuarios del panel. Se entra con usuario + contraseña; por dentro el
--    usuario es un correo interno: el usuario «jholman» es jholman@asados-holman.vercel.app.
--    a) Authentication → Users → Add user → Create new user:
--       Email: jholman@asados-holman.vercel.app · Password: la que quieras · ✔ Auto Confirm User
--    b) Cambia «jholman» por tu usuario y corre solo esta línea:
-- insert into public.admins (user_id) select id from auth.users where email = 'jholman@asados-holman.vercel.app';
