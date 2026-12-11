-- El Fogón de Jholman · autorización para recibir promociones por WhatsApp (Ley 1581 de 2012)
-- Pega este archivo en SQL Editor → Run. Se puede correr varias veces sin dañar nada.
--
-- 1. Cada pedido guarda si el cliente aceptó recibir el menú y promociones.
-- 2. Prende la casilla en el formulario de pedido (solo después de crear la columna,
--    para que ningún pedido falle por intentar guardar un dato que la base no tiene).

alter table public.pedidos add column if not exists acepta_promos boolean;

-- Los clientes pueden enviarlo al crear su pedido (igual que el resto de sus datos)
grant insert (acepta_promos) on public.pedidos to anon, authenticated;

-- Avisa a la tienda que ya puede mostrar la casilla
update public.tienda
set data = jsonb_set(
      data,
      '{config,campaign}',
      coalesce(data #> '{config,campaign}', '{}'::jsonb) || '{"consentReady": true}'::jsonb,
      true
    ),
    updated_at = now()
where id = 1;

-- Revisión: debe salir "true"
select data #> '{config,campaign,consentReady}' as casilla_activa from public.tienda where id = 1;
