import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../lib/api.js'
import { formatDateTime } from '../lib/format.js'

const RANGES = [[7, 'Últimos 7 días'], [30, 'Últimos 30 días'], [90, 'Últimos 3 meses'], [365, 'Último año']]
const KIND = { limite: 'Llegó al máximo', sin_stock: 'Sin stock', consulta: 'Consultó por WhatsApp' }
const BAR = '#7a3ea1'
const AXIS = { fontSize: 12, fill: '#646a72' }

export function DemandChart({ rows }) {
  const data = rows.slice(0, 10)
  return (
    <ResponsiveContainer width="100%" height={Math.max(120, data.length * 34 + 30)}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 40, top: 4, bottom: 4 }} barCategoryGap={6}>
        <CartesianGrid horizontal={false} stroke="#eceef0" />
        <XAxis type="number" allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="name" width={160} tick={AXIS} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} content={({ active, payload }) => active && payload?.length ? (
          <div className="chart-tip">
            <b>{payload[0].payload.name}</b>
            <div className="small">{payload[0].payload.events} veces que faltó · {payload[0].payload.queries} consultas</div>
            <div className="small muted">Stock actual: {payload[0].payload.stock}</div>
          </div>
        ) : null} />
        <Bar dataKey="events" fill={BAR} radius={[0, 4, 4, 0]} maxBarSize={22} label={{ position: 'right', fontSize: 12, fill: '#3b3f45' }} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export default function Demand() {
  const [days, setDays] = useState(30)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const range = useMemo(() => {
    const to = new Date(Date.now() + 60000)
    return { from: new Date(to.getTime() - days * 86400000), to }
  }, [days])

  useEffect(() => {
    let alive = true
    Promise.all([api.stockDemandSummary(range.from, range.to), api.listStockDemand(50)])
      .then(([summary, recent]) => alive && setData({ summary: summary.map((r) => ({ ...r, events: Number(r.events), queries: Number(r.queries) })), recent, days }))
      .catch((e) => setError(e.message))
    return () => { alive = false }
  }, [range, days])

  const ready = data && data.days === days
  const totals = ready ? {
    events: data.summary.reduce((s, r) => s + Number(r.events), 0),
    queries: data.summary.reduce((s, r) => s + Number(r.queries), 0),
    missing: data.summary.reduce((s, r) => s + Number(r.missing_units), 0),
  } : null

  return (
    <>
      <div className="page-head"><h1>Demanda sin stock</h1></div>
      <p className="muted small">
        Cada vez que un cliente quiere más unidades de las que hay, o consulta por un producto sin stock, queda registrado acá
        (sin datos del cliente). Así sabés qué reponer aunque no te hayan escrito.
      </p>
      <div className="chips">
        {RANGES.map(([d, l]) => <button key={d} className={days === d ? 'chip active' : 'chip'} onClick={() => setDays(d)}>{l}</button>)}
      </div>
      {error && <p className="error">{error}</p>}
      {!ready ? <p className="muted">Cargando…</p> : (
        <>
          <div className="kpis">
            <div className="kpi"><span>Veces que faltó stock</span><strong>{totals.events}</strong></div>
            <div className="kpi"><span>Productos afectados</span><strong>{data.summary.length}</strong></div>
            <div className="kpi"><span>Consultas por WhatsApp</span><strong>{totals.queries}</strong></div>
            <div className="kpi"><span>Unidades que faltaron (aprox.)</span><strong>{totals.missing}</strong></div>
          </div>
          {data.summary.length === 0 ? <p className="card muted">🎉 En este período nadie se quedó sin lo que buscaba.</p> : (
            <>
              <section className="card chart-card">
                <h2>Productos que más faltaron</h2>
                <DemandChart rows={data.summary} />
              </section>
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Producto</th><th className="num">Veces</th><th className="num">Consultas</th><th className="num">Máx. pedido</th><th className="num">Stock actual</th><th>Última vez</th><th></th></tr></thead>
                  <tbody>
                    {data.summary.map((r) => (
                      <tr key={r.product_id}>
                        <td>{r.name}<div className="small muted">{r.category || ''}</div></td>
                        <td className="num big">{r.events}</td>
                        <td className="num">{r.queries}</td>
                        <td className="num">{r.max_wanted} u.</td>
                        <td className={r.stock <= 0 ? 'num danger' : 'num'}>{r.stock}</td>
                        <td>{formatDateTime(r.last_at)}</td>
                        <td><Link className="btn small" to="/admin/stock">Cargar stock</Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <section className="card">
            <h2>Últimos registros</h2>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Fecha</th><th>Producto</th><th>Qué pasó</th><th className="num">Quería</th><th className="num">Había</th></tr></thead>
                <tbody>
                  {data.recent.map((d) => (
                    <tr key={d.id}>
                      <td>{formatDateTime(d.created_at)}</td>
                      <td>{d.products?.name || '—'}</td>
                      <td>{KIND[d.kind] || d.kind}</td>
                      <td className="num">{d.wanted}</td>
                      <td className="num">{d.available}</td>
                    </tr>
                  ))}
                  {data.recent.length === 0 && <tr><td colSpan={5} className="muted">Sin registros.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  )
}
