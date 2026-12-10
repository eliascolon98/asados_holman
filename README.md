# Landing de almuerzos (React 19 + Vite)

Tienda de pedidos de almuerzo con panel administrable. Los pedidos se envían a WhatsApp con un link `api.whatsapp.com/send` (sin API). No usamos `wa.me` porque su redirección daña los emojis del mensaje.

## Correr

```bash
npm install
npm run dev
```

- Tienda: `http://localhost:5173/#/`
- Panel: `http://localhost:5173/#/admin` (PIN inicial **1234**, se cambia en *Datos*)

## Estructura

- `src/data/defaultData.js`: menú de ejemplo y configuración inicial
- `src/lib/store.jsx`: datos de la tienda (hoy en `localStorage`; aquí se conecta el backend)
- `src/lib/cart.jsx`: carrito, último pedido y datos del cliente
- `src/lib/whatsapp.js`: arma el mensaje y el link de WhatsApp
- `src/components/`: tienda (hero, menú, hoja de producto, carrito, checkout, pantalla final)
- `src/pages/admin/`: panel (menú, categorías, negocio, horario, marca, datos)

## Pendiente

Los cambios del admin se guardan en el navegador donde se hacen. Para que lleguen a todos los clientes hay que conectar un backend (Supabase, Firebase o API propia) en `src/lib/store.jsx`. El PIN del panel solo sirve para la demo y no es seguridad real.
