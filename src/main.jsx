import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Route, Routes } from 'react-router'
import { StoreProvider } from './lib/store'
import { CartProvider } from './lib/cart'
import { ToastProvider } from './lib/toast'
import Shop from './pages/Shop'
import { openAdminFromIcon, registerServiceWorker } from './lib/homescreen'

const Admin = lazy(() => import('./pages/admin/Admin'))
const Game = lazy(() => import('./pages/Game'))
import './styles/base.css'
import './styles/shop.css'

openAdminFromIcon()
registerServiceWorker()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <StoreProvider>
      <ToastProvider>
        <HashRouter>
          <Routes>
            <Route
              path="/"
              element={
                <CartProvider>
                  <Shop />
                </CartProvider>
              }
            />
            <Route
              path="/juego"
              element={
                <Suspense fallback={<div className="game" />}>
                  <Game />
                </Suspense>
              }
            />
            <Route
              path="/admin/*"
              element={
                <Suspense fallback={<div className="pin-page" />}>
                  <Admin />
                </Suspense>
              }
            />
          </Routes>
        </HashRouter>
      </ToastProvider>
    </StoreProvider>
  </StrictMode>,
)
