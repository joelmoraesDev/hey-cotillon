import { useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import { formatDateTime, formatMoney, formatPct, formatUnits, MOVEMENT_LABELS } from '../lib/format.js'
import Modal from './Modal.jsx'

export default function ProductHistory({ product, onClose }) {
  const [data, setData] = useState(null)
  const [tab, setTab] = useState('stock')
  useEffect(() => {
    Promise.all([api.listMovements(product.id, 300), api.listPriceHistory(product.id, 300), api.listCostHistory(product.id, 300)])
      .then(([movements, prices, costs]) => setData({ movements, prices, costs }))
  }, [product.id])

  return (
    <Modal title={`Historial: ${product.name}`} onClose={onClose} wide>
      <div className="chips">
        <button className={tab === 'stock' ? 'chip active' : 'chip'} onClick={() => setTab('stock')}>Stock</button>
        <button className={tab === 'price' ? 'chip active' : 'chip'} onClick={() => setTab('price')}>Precios</button>
        <button className={tab === 'cost' ? 'chip active' : 'chip'} onClick={() => setTab('cost')}>Costos</button>
      </div>
      {!data ? <p className="muted">Cargando…</p> : tab === 'stock' ? <MovementsTable rows={data.movements} />
        : tab === 'price' ? <PricesTable rows={data.prices} /> : <CostsTable rows={data.costs} />}
    </Modal>
  )
}

export function MovementsTable({ rows, showProduct }) {
  return (
    <div className="table-wrap">
      <table className="table stack-mobile">
        <thead><tr><th>Fecha</th>{showProduct && <th>Producto</th>}<th>Tipo</th><th>Detalle</th><th className="num">Unidades</th><th className="num">Stock</th><th className="num">Precio u.</th><th className="num">Costo u.</th><th>Nota</th><th>Usuario</th></tr></thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.id}>
              <td className="m-title">{formatDateTime(m.created_at)}</td>
              {showProduct && <td className="m-full" data-label="Producto">{m.products?.name || '—'}</td>}
              <td data-label="Tipo">{MOVEMENT_LABELS[m.type] || m.type}</td>
              <td className="small" data-label="Detalle">{m.presentation_name || '—'}</td>
              <td className={m.quantity < 0 ? 'num danger' : 'num ok-text'} data-label="Unidades">{m.quantity > 0 ? '+' : ''}{formatUnits(m.quantity)}</td>
              <td className="num" data-label="Stock">{formatUnits(m.stock_before)} → {formatUnits(m.stock_after)}</td>
              <td className="num small" data-label="Precio u.">{m.type === 'venta' || m.type === 'devolucion' ? formatMoney(m.unit_price) : ''}</td>
              <td className="num small" data-label="Costo u.">{m.unit_cost == null ? '—' : formatMoney(m.unit_cost)}</td>
              <td data-label="Nota">{m.note || '—'}</td>
              <td className="small muted" data-label="Usuario">{m.actor || '—'}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={11} className="muted">Sin movimientos.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

export function PricesTable({ rows, showProduct }) {
  return (
    <div className="table-wrap">
      <table className="table stack-mobile">
        <thead><tr><th>Fecha</th>{showProduct && <th>Producto</th>}<th>Presentación</th><th className="num">Antes</th><th className="num">Después</th><th className="num">Variación</th><th>Usuario</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const pct = r.old_price ? ((r.new_price - r.old_price) / r.old_price) * 100 : null
            return (
              <tr key={r.id}>
                <td className="m-title">{formatDateTime(r.changed_at)}</td>
                {showProduct && <td className="m-full" data-label="Producto">{r.products?.name || '—'}</td>}
                <td data-label="Presentación">{r.presentation_name || '—'}</td>
                <td className="num" data-label="Antes">{r.old_price == null ? 'Alta' : formatMoney(r.old_price)}</td>
                <td className="num" data-label="Después">{formatMoney(r.new_price)}</td>
                <td className="num" data-label="Variación">{pct == null ? '—' : `${pct > 0 ? '+' : ''}${pct.toFixed(1)}%`}</td>
                <td className="small muted" data-label="Usuario">{r.actor || '—'}</td>
              </tr>
            )
          })}
          {rows.length === 0 && <tr><td colSpan={7} className="muted">Sin cambios de precio.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

export function CostsTable({ rows, showProduct }) {
  return (
    <div className="table-wrap">
      <table className="table stack-mobile">
        <thead><tr><th>Fecha</th>{showProduct && <th>Producto</th>}<th>Compra</th><th className="num">Costo de compra</th><th className="num">Costo por unidad</th><th className="num">Variación</th><th>Motivo</th><th>Usuario</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const pct = r.old_cost && r.new_cost != null ? ((r.new_cost - r.old_cost) / r.old_cost) * 100 : null
            return (
              <tr key={r.id}>
                <td className="m-title">{formatDateTime(r.changed_at)}</td>
                {showProduct && <td className="m-full" data-label="Producto">{r.products?.name || '—'}</td>}
                <td className="small" data-label="Compra">{r.purchase_name || (r.purchase_qty > 1 ? `x${formatUnits(r.purchase_qty)}` : '—')}</td>
                <td className="num" data-label="Costo de compra">{r.old_purchase_cost == null ? '' : `${formatMoney(r.old_purchase_cost)} → `}{r.new_purchase_cost == null ? '—' : formatMoney(r.new_purchase_cost)}</td>
                <td className="num" data-label="Costo por unidad">{r.old_cost == null ? '' : `${formatMoney(r.old_cost)} → `}<b>{r.new_cost == null ? '—' : formatMoney(r.new_cost)}</b></td>
                <td className="num" data-label="Variación">{pct == null ? '—' : `${pct > 0 ? '+' : ''}${formatPct(pct)}`}</td>
                <td className="small m-full" data-label="Motivo">{r.note}</td>
                <td className="small muted m-full" data-label="Usuario">{r.actor || '—'}</td>
              </tr>
            )
          })}
          {rows.length === 0 && <tr><td colSpan={8} className="muted">Sin cambios de costo.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}
