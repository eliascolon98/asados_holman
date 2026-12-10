# Landing de almuerzos (React 19 + Vite)

Tienda de pedidos de almuerzo con panel administrable. Los pedidos se envían a WhatsApp con un link `api.whatsapp.com/send` (sin API). No usamos `wa.me` porque su redirección daña los emojis del mensaje.

## Correr

```bash
npm install
npm run dev
```

- Tienda: `http://localhost:5173/#/`
- Panel: `http://localhost:5173/#/admin`

Sin `.env.local` la app corre en **modo local**: todo se guarda en el navegador y el panel pide un PIN (inicial **1234**, solo para demo). Con Supabase configurado pide usuario y contraseña.

## Supabase (menú compartido para todos)

1. Crea un proyecto en supabase.com.
2. En **SQL Editor** pega y corre [`supabase/schema.sql`](supabase/schema.sql) (menú, permisos y bucket de fotos) y luego [`supabase/pedidos.sql`](supabase/pedidos.sql) (registro de pedidos).
3. En **Authentication → Users → Add user** crea el usuario del panel. Supabase pide correo, así que el usuario `jholman` se escribe `jholman@asados-holman.vercel.app` (no se envía ningún correo). Marca *Auto Confirm User*.
4. En **SQL Editor** corre la última línea de `schema.sql` con ese usuario para volverlo administrador.
5. En **Authentication → Sign In / Providers** desactiva *Allow new users to sign up* (solo entran las cuentas que tú crees).
6. Copia `.env.example` a `.env.local` con la *Project URL* y la clave *publishable/anon* (nunca la *secret*).
7. En Vercel → *Settings → Environment Variables* agrega `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` y vuelve a desplegar.

Cómo funciona: el menú y la configuración viven en una sola fila (`tienda.data`, JSON). La tienda la lee con un `fetch` liviano y guarda una copia en el navegador para cargar rápido. El panel carga `@supabase/supabase-js` solo cuando se abre, guarda cada cambio (con una pausa de 0,7 s para agruparlos) y sube las fotos al bucket `fotos`. Solo las cuentas en la tabla `admins` pueden escribir.

Pedidos: cuando el cliente toca *Enviar a WhatsApp* se guarda una fila en `pedidos` (los clientes solo pueden agregar; solo los admins ven y borran). Cada pedido tiene estado (Nuevo → Confirmado → En camino / Listo para recoger → Entregado, o Cancelado) y botón para avisarle al cliente por WhatsApp según el estado. Con el panel abierto suena una campanita con cada pedido nuevo (Supabase Realtime, con revisión cada 30 s de respaldo), se repite mientras haya pedidos sin confirmar y la pestaña muestra un contador. La sección *Pedidos* del panel muestra cantidad, ventas estimadas, ticket promedio, gráfica por hora/día, lo más pedido y el detalle de cada pedido. Cuenta los envíos desde la página, no confirma que el mensaje haya llegado.

## Mini juego "Chispa" (en prueba, solo local)

- Cada pedido trae un **código único para jugar** (ej. `K7P2-Q9XM`) en el mensaje de WhatsApp, con el link `#/juego?c=<código>`.
- El código se activa cuando el admin **confirma** el pedido; los pedidos cancelados o de hace más de 7 días no tienen premio.
- Cada código da **N intentos** por premio (*Negocio → Mini juego*, 3 por defecto) y cuenta el mejor puntaje.
- El servidor calcula el premio con los niveles del admin (por defecto 10 → 5 %, 25 → 10 %, 50 → 15 %), recorta puntajes imposibles para el tiempo jugado y crea un cupón `FOGON-XXXXXX` de **un solo uso** que vence en los días configurados.
- El cupón se aplica solo en el próximo pedido desde ese celular, o se escribe en el resumen. Se descuenta del subtotal.
- Sin código se puede practicar, sin premio.

**Antes de publicarlo** hay que correr `supabase/juego.sql` en Supabase (SQL Editor → Run). Si se publica sin ese paso, los pedidos nuevos no se podrán registrar en el admin porque la tabla no tiene las columnas del juego.

## Notificaciones push (pedidos con el navegador cerrado)

1. **SQL:** pega `supabase/push.sql` en SQL Editor → Run.
2. **Función:** Supabase → Edge Functions → *Deploy a new function* → *Via Editor*, nombre `avisar-pedido`, pega `supabase/functions/avisar-pedido/index.ts` y despliega. En la configuración de la función **apaga "Verify JWT"** (la llama la base de datos).
3. **Claves:** Edge Functions → Secrets: agrega `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` con los valores de `.vapid.local` (archivo local, no está en el repo). La llave pública también está en `src/lib/push.js`; si cambias las claves, cambia ambas.
4. **En cada celular:** admin → Pedidos → *Notificaciones en este celular* → Activar → Enviar prueba. En iPhone primero hay que agregar la tienda a la pantalla de inicio y abrir el admin desde ese ícono (iOS 16.4+).

## Estructura

- `src/data/defaultData.js`: menú de ejemplo y configuración inicial
- `src/lib/store.jsx`: datos de la tienda (Supabase o `localStorage`)
- `src/lib/supabase.js`: lectura del menú, guardado y subida de fotos
- `src/lib/orders.js`: registro, lectura, estados y avisos en vivo de pedidos
- `src/lib/alerts.js`: campanita, notificaciones y pantalla encendida
- `src/lib/push.js`, `public/sw.js` y `supabase/functions/avisar-pedido`: notificaciones push
- `src/lib/game-api.js`, `src/lib/coupon.js` y `src/pages/Game.jsx`: mini juego, códigos y cupones (`supabase/juego.sql`)
- `supabase/schema.sql`: tablas, permisos y bucket
- `supabase/pedidos.sql`: tabla de pedidos
- `src/lib/cart.jsx`: carrito, último pedido y datos del cliente
- `src/lib/whatsapp.js`: arma el mensaje y el link de WhatsApp
- `src/components/`: tienda (hero, menú, hoja de producto, carrito, checkout, pantalla final)
- `src/pages/admin/`: panel (pedidos, menú, categorías, negocio, horario, marca, datos)
