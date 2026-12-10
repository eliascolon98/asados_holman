import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Dominios de ngrok permitidos para mostrar la demo con un link público
const tunnels = ['.ngrok-free.app', '.ngrok-free.dev', '.ngrok.app', '.ngrok.dev']

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: { allowedHosts: tunnels },
  preview: { allowedHosts: tunnels },
})
