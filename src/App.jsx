import { lazy, Suspense } from 'react'
import { Link, NavLink, Route, Routes } from 'react-router-dom'
import { isDemo } from './lib/api.js'
import { useAuth } from './lib/auth.jsx'
import { useCart } from './lib/cart.jsx'
import { useSettings } from './lib/settings.jsx'
import Catalog from './pages/Catalog.jsx'
import Cart from './pages/Cart.jsx'
import Login from './pages/Login.jsx'
const AdminLayout = lazy(() => import('./admin/AdminLayout.jsx'))

function Header() {
  const { settings } = useSettings()
  const { count } = useCart()
  const { isStaff } = useAuth()
  return (
    <header className="site-header">
      <Link to="/" className="brand"><img src="/logo.png" alt="" className="brand-logo" /> {settings.store_name}</Link>
      <nav className="header-nav">
        {isStaff && <NavLink to="/admin" className="link-btn">Panel</NavLink>}
        <NavLink to="/carrito" className="cart-btn" aria-label="Ver carrito">
          🛒 Carrito {count > 0 && <span className="badge">{count}</span>}
        </NavLink>
      </nav>
    </header>
  )
}

export default function App() {
  return (
    <>
      {isDemo && (
        <div className="demo-banner">
          Modo demo: los datos se guardan solo en este navegador. Para el panel usá cualquier email y la contraseña <b>demo</b>.
        </div>
      )}
      <Routes>
        <Route path="/admin/*" element={<Suspense fallback={<p className="container muted">Cargando…</p>}><AdminLayout /></Suspense>} />
        <Route path="*" element={
          <>
            <Header />
            <main className="container">
              <Routes>
                <Route path="/" element={<Catalog />} />
                <Route path="/carrito" element={<Cart />} />
                <Route path="/login" element={<Login />} />
                <Route path="*" element={<p>Página no encontrada. <Link to="/">Volver al catálogo</Link></p>} />
              </Routes>
            </main>
          </>
        } />
      </Routes>
    </>
  )
}
