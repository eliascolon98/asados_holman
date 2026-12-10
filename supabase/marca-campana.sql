-- Aplica la marca de la campaña "Del fogón a tu mesa" en la tienda:
-- color rojo de los menús, frase principal y foto de portada de asados.
-- No toca platos, números de WhatsApp/Nequi, horario ni juego.

update public.tienda
set data = jsonb_set(jsonb_set(jsonb_set(data,
      '{config,brandColor}', '"#D62828"'),
      '{config,tagline}',    to_jsonb('Sabor casero, hecho al fogón'::text)),
      '{config,heroImage}',  '"https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=1200&q=70"'),
    updated_at = now()
where id = 1;

-- Debe mostrar: #D62828 | Sabor casero, hecho al fogón
select data->'config'->>'brandColor' as color, data->'config'->>'tagline' as frase
from public.tienda where id = 1;
