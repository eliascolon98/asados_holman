-- El Fogón de Jholman · notificaciones push de pedidos nuevos
-- Corre schema.sql y pedidos.sql primero. Luego pega este archivo en SQL Editor → Run.
-- Se puede correr varias veces sin dañar nada.
--
-- Cómo funciona:
--  1. Cada celular donde un admin activa las notificaciones queda guardado en push_subs.
--  2. Cuando entra un pedido, el trigger llama a la función "avisar-pedido" de Supabase.
--  3. La función manda la notificación a todos esos celulares, aunque el navegador esté cerrado.

-- 1) Para llamar a la función desde la base de datos
create extension if not exists pg_net with schema extensions;

-- 2) Marca de "ya avisado" (evita avisar dos veces el mismo pedido)
alter table public.pedidos add column if not exists notified_at timestamptz;

-- 3) Celulares suscritos
create table if not exists public.push_subs (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  device text,
  created_at timestamptz not null default now()
);

alter table public.push_subs enable row level security;
revoke all on public.push_subs from anon, authenticated;
grant select, insert, update, delete on public.push_subs to authenticated;

drop policy if exists "push: admins se suscriben" on public.push_subs;
create policy "push: admins se suscriben" on public.push_subs
  for insert to authenticated with check (user_id = auth.uid() and public.is_admin());
drop policy if exists "push: ver mis celulares" on public.push_subs;
create policy "push: ver mis celulares" on public.push_subs
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "push: actualizar mis celulares" on public.push_subs;
create policy "push: actualizar mis celulares" on public.push_subs
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_admin());
drop policy if exists "push: borrar mis celulares" on public.push_subs;
create policy "push: borrar mis celulares" on public.push_subs
  for delete to authenticated using (user_id = auth.uid());

-- Permisos para la función avisar-pedido (usa el rol service_role; en proyectos nuevos
-- de Supabase las tablas creadas por SQL no le dan acceso automáticamente)
grant select, update (notified_at) on public.pedidos to service_role;
grant select, delete on public.push_subs to service_role;
grant select on public.admins to service_role;

-- 4) Al entrar un pedido, avisar (si algo falla, el pedido se guarda igual)
create or replace function public._avisar_pedido()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform net.http_post(
    url := 'https://dqfcidtrhlcfzyckgxhj.supabase.co/functions/v1/avisar-pedido',
    body := jsonb_build_object('code', new.code),
    headers := jsonb_build_object('Content-Type', 'application/json'),
    timeout_milliseconds := 8000
  );
  return new;
exception when others then
  return new;
end;
$$;
revoke all on function public._avisar_pedido() from public, anon, authenticated;

drop trigger if exists pedidos_avisar on public.pedidos;
create trigger pedidos_avisar
  after insert on public.pedidos
  for each row execute function public._avisar_pedido();
