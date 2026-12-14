import { useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import { formatDateTime, formatMoney, MOVEMENT_LABELS } from '../lib/format.js'
import Modal from './Modal.jsx'

export default function ProductHistory({ product, onClose }) {
  const [data, setData] = useState(null)
  const [tab, setTab] = useState('stock')
  useEffect(() => {
    Promise.all([api.listMovements(product.id, 300), api.listPriceHistory(product.id, 300)])
      .then(([movements, prices]) => setData({ movements, prices }))
  }, [product.id])

  return (
    <Modal title={`Historial: ${product.name}`} onClose={onClose} wide>
      <div className="chips">
        <button className={tab === 'stock' ? 'chip active' : 'chip'} onClick={() => setTab('stock')}>Stock</button>
        <button className={tab === 'price' ? 'chip active' : 'chip'} onClick={() => setTab('price')}>Precios</button>
      </div>
      {!data ? <p className="muted">Cargando…</p> : tab === 'stock' ? <MovementsTable rows={data.movements} /> : <PricesTable rows={data.prices} />}
    </Modal>
  )
}

export function MovementsTable({ rows, showProduct }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>Fecha</th>{showProduct && <th>Producto</th>}<th>Tipo</th><th className="num">Cantidad</th><th className="num">Stock</th><th>Nota</th><th>Usuario</th></tr></thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.id}>
              <td>{formatDateTime(m.created_at)}</td>
              {showProduct && <td>{m.products?.name || '—'}</td>}
              <td>{MOVEMENT_LABELS[m.type] || m.type}</td>
              <td className={m.quantity < 0 ? 'num danger' : 'num ok-text'}>{m.quantity > 0 ? '+' : ''}{m.quantity}</td>
              <td className="num">{m.stock_before} → {m.stock_after}</td>
              <td>{m.note}</td>
              <td className="small muted">{m.actor || '—'}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={7} className="muted">Sin movimientos.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

export function PricesTable({ rows, showProduct }) {
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>Fecha</th>{showProduct && <th>Producto</th>}<th className="num">Antes</th><th className="num">Después</th><th className="num">Variación</th><th>Usuario</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const pct = r.old_price ? ((r.new_price - r.old_price) / r.old_price) * 100 : null
            return (
              <tr key={r.id}>
                <td>{formatDateTime(r.changed_at)}</td>
                {showProduct && <td>{r.products?.name || '—'}</td>}
                <td className="num">{r.old_price == null ? 'Alta' : formatMoney(r.old_price)}</td>
                <td className="num">{formatMoney(r.new_price)}</td>
                <td className="num">{pct == null ? '—' : `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`}</td>
                <td className="small muted">{r.actor || '—'}</td>
              </tr>
            )
          })}
          {rows.length === 0 && <tr><td colSpan={6} className="muted">Sin cambios de precio.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}
