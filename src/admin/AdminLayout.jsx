import { Link, Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { api } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { useSettings } from '../lib/settings.jsx'
import Products from './Products.jsx'
import Stock from './Stock.jsx'
import Orders from './Orders.jsx'
import Stats from './Stats.jsx'
import Categories from './Categories.jsx'
import History from './History.jsx'
import Settings from './Settings.jsx'
import Demand from './Demand.jsx'
import { useEffect, useState } from 'react'

export default function AdminLayout() {
  const { loading, session, isStaff, isAdmin, profile } = useAuth()
  const { settings } = useSettings()
  const [demandCount, setDemandCount] = useState(0)
  useEffect(() => {
    if (!session || !isStaff) return
    const to = new Date(Date.now() + 60000)
    api.stockDemandSummary(new Date(to.getTime() - 7 * 86400000), to)
      .then((rows) => setDemandCount(rows.reduce((s, r) => s + Number(r.events), 0))).catch(() => {})
  }, [session, isStaff])
  if (loading) return <p className="container muted">Cargando…</p>
  if (!session || !isStaff) return <Navigate to="/login" replace />

  return (
    <div className="admin">
      <aside className="admin-nav">
        <Link to="/" className="brand"><img src="/logo.png" alt="" className="brand-logo" /> {settings.store_name}</Link>
        <nav>
          <NavLink end to="/admin">📦 Productos</NavLink>
          <NavLink to="/admin/stock">📊 Stock</NavLink>
          <NavLink to="/admin/pedidos">🧾 Pedidos</NavLink>
          <NavLink to="/admin/estadisticas">📈 Estadísticas</NavLink>
          <NavLink to="/admin/faltantes">🚫 Sin stock {demandCount > 0 && <span className="nav-badge" title="Últimos 7 días">{demandCount}</span>}</NavLink>
          <NavLink to="/admin/historial">🕘 Historial</NavLink>
          <NavLink to="/admin/categorias">🏷️ Categorías</NavLink>
          {isAdmin && <NavLink to="/admin/configuracion">⚙️ Configuración</NavLink>}
        </nav>
        <div className="admin-user small">
          <div className="muted">{profile?.email}</div>
          <button className="btn ghost small" onClick={() => api.signOut()}>Cerrar sesión</button>
        </div>
      </aside>
      <main className="admin-main">
        <Routes>
          <Route index element={<Products />} />
          <Route path="stock" element={<Stock />} />
          <Route path="pedidos" element={<Orders />} />
          <Route path="estadisticas" element={<Stats />} />
          <Route path="historial" element={<History />} />
          <Route path="faltantes" element={<Demand />} />
          <Route path="categorias" element={<Categories />} />
          {isAdmin && <Route path="configuracion" element={<Settings />} />}
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </main>
    </div>
  )
}
