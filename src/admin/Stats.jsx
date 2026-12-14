import { useEffect, useMemo, useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api } from '../lib/api.js'
import { formatMoney } from '../lib/format.js'
import { Link } from 'react-router-dom'
import { DemandChart } from './Demand.jsx'

const BAR = '#e0472f'
const BAR_LOW = '#868e96'
const AXIS = { fontSize: 12, fill: '#6b6f76' }
const pad = (n) => String(n).padStart(2, '0')
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

function todayStr() {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

// Calcula el rango de fechas, la agrupación y todas las "rebanadas" del período (para mostrar ceros)
function rangeFor(mode, day, month, year) {
  if (mode === 'day') {
    const [y, m, d] = day.split('-').map(Number)
    const from = new Date(y, m - 1, d)
    const keys = Array.from({ length: 24 }, (_, h) => [`${day} ${pad(h)}:00`, `${pad(h)} h`])
    return { from, to: new Date(y, m - 1, d + 1), bucket: 'hour', keys, label: from.toLocaleDateString('es-AR', { dateStyle: 'full' }) }
  }
  if (mode === 'month') {
    const [y, m] = month.split('-').map(Number)
    const days = new Date(y, m, 0).getDate()
    const keys = Array.from({ length: days }, (_, i) => [`${month}-${pad(i + 1)}`, String(i + 1)])
    return { from: new Date(y, m - 1, 1), to: new Date(y, m, 1), bucket: 'day', keys, label: `${MONTHS[m - 1]} ${y}` }
  }
  const y = Number(year)
  const keys = MONTHS.map((name, i) => [`${y}-${pad(i + 1)}`, name])
  return { from: new Date(y, 0, 1), to: new Date(y + 1, 0, 1), bucket: 'month', keys, label: `año ${y}` }
}

function ChartTooltip({ active, payload, label, metric }) {
  if (!active || !payload?.length) return null
  const r = payload[0].payload
  return (
    <div className="chart-tip">
      <div className="muted small">{r.fullLabel || label}</div>
      <div><b>{metric === 'revenue' ? formatMoney(r.revenue) : `${r.units} u.`}</b></div>
      <div className="small muted">{metric === 'revenue' ? `${r.units} unidades` : formatMoney(r.revenue)}</div>
    </div>
  )
}

function RankingChart({ rows, color }) {
  const height = Math.max(120, rows.length * 34 + 30)
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 40, top: 4, bottom: 4 }} barCategoryGap={6}>
        <CartesianGrid horizontal={false} stroke="#eceef0" />
        <XAxis type="number" allowDecimals={false} tick={AXIS} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="name" width={160} tick={AXIS} axisLine={false} tickLine={false} />
        <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} content={<ChartTooltip metric="units" />} />
        <Bar dataKey="units" fill={color} radius={[0, 4, 4, 0]} maxBarSize={22}
          label={{ position: 'right', fontSize: 12, fill: '#3b3f45' }} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export default function Stats() {
  const now = new Date()
  const [mode, setMode] = useState('month')
  const [day, setDay] = useState(todayStr())
  const [month, setMonth] = useState(`${now.getFullYear()}-${pad(now.getMonth() + 1)}`)
  const [year, setYear] = useState(String(now.getFullYear()))
  const [metric, setMetric] = useState('revenue')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')

  const range = useMemo(() => rangeFor(mode, day, month, year), [mode, day, month, year])

  useEffect(() => {
    setData(null)
    setError('')
    Promise.all([api.salesByPeriod(range.from, range.to, range.bucket), api.productRanking(range.from, range.to), api.stockDemandSummary(range.from, range.to)])
      .then(([series, ranking, demand]) => {
        const byKey = new Map(series.map((s) => [s.period, s]))
        const filled = range.keys.map(([k, short]) => ({
          label: short, fullLabel: k,
          units: Number(byKey.get(k)?.units || 0), revenue: Number(byKey.get(k)?.revenue || 0),
        }))
        setData({ series: filled, demand: demand.map((d) => ({ ...d, events: Number(d.events), queries: Number(d.queries) })), ranking: ranking.map((r) => ({ ...r, units: Number(r.units), revenue: Number(r.revenue) })) })
      })
      .catch((e) => setError(e.message))
  }, [range])

  const totals = useMemo(() => {
    if (!data) return null
    const revenue = data.series.reduce((s, r) => s + r.revenue, 0)
    const units = data.series.reduce((s, r) => s + r.units, 0)
    const best = data.series.reduce((b, r) => (r.revenue > (b?.revenue || 0) ? r : b), null)
    const sold = data.ranking.filter((r) => r.units > 0).length
    return { revenue, units, best, sold }
  }, [data])

  const top = data?.ranking.filter((r) => r.units > 0).slice(0, 10) || []
  const bottom = data ? [...data.ranking].sort((a, b) => a.units - b.units || a.name.localeCompare(b.name)).slice(0, 10) : []
  const years = Array.from({ length: 6 }, (_, i) => String(now.getFullYear() - i))

  return (
    <>
      <div className="page-head"><h1>Estadísticas de ventas</h1></div>
      <div className="toolbar stats-filters">
        <div className="chips">
          {[['day', 'Día'], ['month', 'Mes'], ['year', 'Año']].map(([k, l]) => (
            <button key={k} className={mode === k ? 'chip active' : 'chip'} onClick={() => setMode(k)}>{l}</button>
          ))}
        </div>
        {mode === 'day' && <input type="date" value={day} max={todayStr()} onChange={(e) => e.target.value && setDay(e.target.value)} />}
        {mode === 'month' && <input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />}
        {mode === 'year' && (
          <select value={year} onChange={(e) => setYear(e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select>
        )}
        <span className="muted small">Ventas de {range.label}</span>
      </div>
      <p className="small muted">Cuentan como ventas los pedidos confirmados y las ventas cargadas en Stock. Las devoluciones de clientes se restan.</p>
      {error && <p className="error">{error}</p>}
      {!data ? <p className="muted">Cargando…</p> : (
        <>
          <div className="kpis">
            <div className="kpi"><span>Facturación</span><strong>{formatMoney(totals.revenue)}</strong></div>
            <div className="kpi"><span>Unidades vendidas</span><strong>{totals.units}</strong></div>
            <div className="kpi"><span>Productos distintos vendidos</span><strong>{totals.sold}</strong></div>
            <div className="kpi"><span>Mejor {mode === 'day' ? 'hora' : mode === 'month' ? 'día' : 'mes'}</span><strong>{totals.best ? totals.best.label : '—'}</strong></div>
          </div>

          <section className="card chart-card">
            <div className="chart-head">
              <h2>{metric === 'revenue' ? 'Facturación' : 'Unidades vendidas'} por {mode === 'day' ? 'hora' : mode === 'month' ? 'día' : 'mes'}</h2>
              <div className="chips">
                <button className={metric === 'revenue' ? 'chip active' : 'chip'} onClick={() => setMetric('revenue')}>$</button>
                <button className={metric === 'units' ? 'chip active' : 'chip'} onClick={() => setMetric('units')}>Unidades</button>
              </div>
            </div>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={data.series} margin={{ left: 8, right: 8, top: 8, bottom: 0 }} barCategoryGap={2}>
                <CartesianGrid vertical={false} stroke="#eceef0" />
                <XAxis dataKey="label" tick={AXIS} axisLine={{ stroke: '#d0d4d9' }} tickLine={false} interval="preserveStartEnd" minTickGap={8} />
                <YAxis tick={AXIS} axisLine={false} tickLine={false} width={metric === 'revenue' ? 80 : 40} allowDecimals={false}
                  tickFormatter={(v) => (metric === 'revenue' ? formatMoney(v).replace(/,00$/, '') : v)} />
                <Tooltip cursor={{ fill: 'rgba(0,0,0,0.04)' }} content={<ChartTooltip metric={metric} />} />
                <Bar dataKey={metric} fill={BAR} radius={[4, 4, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          </section>

          <div className="two-col">
            <section className="card chart-card">
              <h2>🏆 Más vendidos</h2>
              {top.length ? <RankingChart rows={top} color={BAR} /> : <p className="muted">Sin ventas en este período.</p>}
            </section>
            <section className="card chart-card">
              <h2>🐢 Menos vendidos</h2>
              <RankingChart rows={bottom} color={BAR_LOW} />
            </section>
          </div>

          <section className="card chart-card">
            <div className="chart-head">
              <h2>🚫 Ventas perdidas por falta de stock</h2>
              <Link to="/admin/faltantes" className="small">Ver detalle</Link>
            </div>
            <p className="small muted">Veces que un cliente quiso más de lo que había o consultó por un producto sin stock.</p>
            {data.demand.length ? <DemandChart rows={data.demand} /> : <p className="muted">🎉 Nadie se quedó sin stock en este período.</p>}
          </section>

          <section className="card">
            <h2>Detalle por producto</h2>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>#</th><th>Producto</th><th>Categoría</th><th className="num">Unidades</th><th className="num">Facturación</th><th className="num">Stock actual</th></tr></thead>
                <tbody>
                  {data.ranking.map((r, i) => (
                    <tr key={r.product_id}>
                      <td>{i + 1}</td><td>{r.name}</td><td>{r.category || '—'}</td>
                      <td className="num">{r.units}</td><td className="num">{formatMoney(r.revenue)}</td><td className="num">{r.stock}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </>
  )
}
