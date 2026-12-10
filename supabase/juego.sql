-- El Fogón de Jholman · mini juego "Chispa" con códigos únicos y cupones
-- Corre schema.sql y pedidos.sql primero. Luego pega este archivo en SQL Editor → Run.
-- Se puede correr varias veces sin dañar nada.
--
-- Reglas:
--  * Cada pedido trae un código para jugar (pedidos.game_code).
--  * El código solo sirve cuando el admin CONFIRMA el pedido (pedidos inventados no ganan nada).
--  * Cada código da N intentos (config.game.attempts, 3 por defecto); cuenta el mejor puntaje.
--  * El servidor calcula el premio con los niveles del admin y crea un cupón de un solo uso.
--  * El cliente nunca toca estas tablas directo: solo a través de las funciones de abajo.

-- 1) Columnas nuevas en pedidos
alter table public.pedidos add column if not exists game_code text;
alter table public.pedidos add column if not exists coupon_code text;
alter table public.pedidos add column if not exists discount int;
do $$
begin
  alter table public.pedidos add constraint pedidos_game_code_key unique (game_code);
exception when duplicate_object or duplicate_table then null;
end $$;
do $$
begin
  alter table public.pedidos add constraint pedidos_game_code_check check (game_code ~ '^[A-Z0-9]{8}$');
exception when duplicate_object then null;
end $$;
do $$
begin
  alter table public.pedidos add constraint pedidos_discount_check check (discount between 0 and 1000000);
exception when duplicate_object then null;
end $$;
grant insert (game_code, coupon_code, discount) on public.pedidos to anon, authenticated;

-- 2) Partidas y cupones (solo los admins pueden mirarlas)
create table if not exists public.juego_partidas (
  game_code text primary key references public.pedidos (game_code) on delete cascade,
  attempts int not null default 0,
  best int not null default 0,
  started_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.cupones (
  code text primary key,
  game_code text unique references public.juego_partidas (game_code) on delete cascade,
  pct int not null check (pct between 1 and 100),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  used_in text
);

alter table public.juego_partidas enable row level security;
alter table public.cupones enable row level security;
revoke all on public.juego_partidas, public.cupones from anon, authenticated;
grant select on public.juego_partidas, public.cupones to authenticated;

drop policy if exists "partidas: admins ven" on public.juego_partidas;
create policy "partidas: admins ven" on public.juego_partidas for select to authenticated using (public.is_admin());
drop policy if exists "cupones: admins ven" on public.cupones;
create policy "cupones: admins ven" on public.cupones for select to authenticated using (public.is_admin());

-- 3) Lógica del juego (security definer: corre con permisos propios, el cliente solo llama)

-- Configuración del juego guardada por el admin
create or replace function public._juego_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select data -> 'config' -> 'game' from public.tienda where id = 1), '{}'::jsonb)
$$;

-- Porcentaje ganado con un puntaje según los niveles configurados
create or replace function public._juego_premio(p_score int, p_cfg jsonb)
returns int
language sql
immutable
set search_path = ''
as $$
  select coalesce(max((t ->> 'pct')::int), 0)
  from jsonb_array_elements(coalesce(p_cfg -> 'tiers', '[]'::jsonb)) t
  where (t ->> 'score')::int > 0 and (t ->> 'pct')::int > 0 and p_score >= (t ->> 'score')::int
$$;

-- Estado de un código: ¿se puede jugar por premio?
create or replace function public.juego_estado(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_cfg jsonb := public._juego_config();
  v_max int := greatest(1, coalesce((v_cfg ->> 'attempts')::int, 3));
  v_ped record;
  v_par record;
  v_cup record;
  v_coupon jsonb;
begin
  if coalesce((v_cfg ->> 'enabled')::boolean, true) = false then
    return jsonb_build_object('ok', false, 'reason', 'off');
  end if;
  select code, status, created_at into v_ped from public.pedidos where game_code = v_code;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  if v_ped.status = 'cancelado' then
    return jsonb_build_object('ok', false, 'reason', 'cancelled');
  end if;
  if v_ped.status = 'nuevo' then
    return jsonb_build_object('ok', false, 'reason', 'pending', 'order', v_ped.code);
  end if;
  if v_ped.created_at < now() - interval '7 days' then
    return jsonb_build_object('ok', false, 'reason', 'expired');
  end if;
  select attempts, best into v_par from public.juego_partidas where game_code = v_code;
  select code, pct, expires_at into v_cup from public.cupones where game_code = v_code;
  v_coupon := case when v_cup.code is null then null else jsonb_build_object('code', v_cup.code, 'pct', v_cup.pct, 'expires_at', v_cup.expires_at) end;
  if coalesce(v_par.attempts, 0) >= v_max then
    return jsonb_build_object('ok', false, 'reason', 'used', 'best', coalesce(v_par.best, 0), 'coupon', v_coupon, 'order', v_ped.code);
  end if;
  return jsonb_build_object(
    'ok', true,
    'order', v_ped.code,
    'attempts_left', v_max - coalesce(v_par.attempts, 0),
    'attempts', v_max,
    'best', coalesce(v_par.best, 0),
    'coupon', v_coupon
  );
end;
$$;

-- Empieza un intento (marca la hora para revisar que el puntaje sea posible)
create or replace function public.juego_iniciar(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_estado jsonb := public.juego_estado(v_code);
begin
  if not (v_estado ->> 'ok')::boolean then
    return v_estado;
  end if;
  insert into public.juego_partidas (game_code, started_at)
  values (v_code, now())
  on conflict (game_code) do update set started_at = now(), updated_at = now();
  return v_estado;
end;
$$;

-- Termina un intento: guarda el puntaje (con tope según el tiempo jugado) y crea/mejora el cupón
create or replace function public.juego_terminar(p_code text, p_score int)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_estado jsonb := public.juego_estado(v_code);
  v_cfg jsonb := public._juego_config();
  v_days int := greatest(1, coalesce((v_cfg ->> 'validDays')::int, 30));
  v_par record;
  v_secs numeric;
  v_score int;
  v_pct int;
  v_cup record;
begin
  if not (v_estado ->> 'ok')::boolean then
    return v_estado;
  end if;
  select * into v_par from public.juego_partidas where game_code = v_code for update;
  if v_par.started_at is null then
    return jsonb_build_object('ok', false, 'reason', 'not_started');
  end if;
  -- Nadie pasa más de ~1,3 torres por segundo: un puntaje mayor al posible se recorta
  v_secs := extract(epoch from now() - v_par.started_at);
  v_score := least(greatest(coalesce(p_score, 0), 0), floor(v_secs * 1.3)::int + 2, 500);

  update public.juego_partidas
  set attempts = attempts + 1, best = greatest(best, v_score), started_at = null, updated_at = now()
  where game_code = v_code
  returning * into v_par;

  v_pct := public._juego_premio(v_par.best, v_cfg);
  select * into v_cup from public.cupones where game_code = v_code for update;
  if v_pct > 0 then
    if v_cup.code is null then
      insert into public.cupones (code, game_code, pct, expires_at)
      values ('FOGON-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6)), v_code, v_pct, now() + make_interval(days => v_days))
      returning * into v_cup;
    elsif v_cup.used_at is null and v_pct > v_cup.pct then
      update public.cupones set pct = v_pct where code = v_cup.code returning * into v_cup;
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'score', v_score,
    'best', v_par.best,
    'attempts_left', greatest(0, (v_estado ->> 'attempts')::int - v_par.attempts),
    'coupon', case when v_cup.code is null then null else jsonb_build_object('code', v_cup.code, 'pct', v_cup.pct, 'expires_at', v_cup.expires_at) end
  );
end;
$$;

-- ¿El cupón sirve? (para mostrarlo en el checkout)
create or replace function public.cupon_validar(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cup record;
begin
  select code, pct, expires_at, used_at into v_cup from public.cupones where code = upper(trim(coalesce(p_code, '')));
  if not found then return jsonb_build_object('ok', false, 'reason', 'invalid'); end if;
  if v_cup.used_at is not null then return jsonb_build_object('ok', false, 'reason', 'used'); end if;
  if v_cup.expires_at < now() then return jsonb_build_object('ok', false, 'reason', 'expired'); end if;
  return jsonb_build_object('ok', true, 'code', v_cup.code, 'pct', v_cup.pct, 'expires_at', v_cup.expires_at);
end;
$$;

-- Canjea el cupón (una sola vez) en un pedido
create or replace function public.cupon_usar(p_code text, p_pedido text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cup record;
begin
  update public.cupones
  set used_at = now(), used_in = left(coalesce(p_pedido, ''), 20)
  where code = upper(trim(coalesce(p_code, ''))) and used_at is null and expires_at >= now()
  returning code, pct into v_cup;
  if not found then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true, 'code', v_cup.code, 'pct', v_cup.pct);
end;
$$;

revoke all on function public._juego_config() from public, anon, authenticated;
revoke all on function public._juego_premio(int, jsonb) from public, anon, authenticated;
grant execute on function public.juego_estado(text) to anon, authenticated;
grant execute on function public.juego_iniciar(text) to anon, authenticated;
grant execute on function public.juego_terminar(text, int) to anon, authenticated;
grant execute on function public.cupon_validar(text) to anon, authenticated;
grant execute on function public.cupon_usar(text, text) to anon, authenticated;
