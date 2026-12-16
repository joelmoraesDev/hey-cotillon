import { useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import { activePresentations, formatDateTime, formatMoney, itemLabel } from '../lib/format.js'
import Modal from './Modal.jsx'

// Editor de un pedido pendiente: el cliente termina llevando menos, más u otra cosa
function OrderEditor({ order, onClose, onSaved }) {
  const [lines, setLines] = useState(order.items.map((i) => ({ ...i })))
  const [products, setProducts] = useState([])
  const [toAdd, setToAdd] = useState('')
  const [note, setNote] = useState(order.edit_note || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { api.listProducts().then(setProducts) }, [])

  const lineKey = (l) => `${l.product_id}:${l.presentation_id ?? ''}`
  const setQty = (key, q) => setLines(lines.map((l) => (lineKey(l) === key ? { ...l, quantity: Math.max(0, q) } : l)))
  const total = lines.reduce((s, l) => s + l.price * l.quantity, 0)
  // Opciones para agregar: cada producto en cada presentación que todavía no está en el pedido
  const available = products.filter((p) => p.active).flatMap((p) => activePresentations(p).map((x) => ({ p, x, key: `${p.id}:${x.id}` })))
    .filter((o) => !lines.some((l) => lineKey(l) === o.key))

  function add() {
    const o = available.find((a) => a.key === toAdd)
    if (!o) return
    setLines([...lines, { product_id: o.p.id, name: o.p.name, presentation_id: o.x.id, presentation: o.x.name, units: o.x.quantity, price: Number(o.x.price), quantity: 1 }])
    setToAdd('')
  }

  async function save() {
    setBusy(true)
    setError('')
    try {
      await api.updateOrderItems(order.id, lines.filter((l) => l.quantity > 0), note)
      onSaved()
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }

  return (
    <Modal title={`Modificar pedido #${order.id}`} onClose={onClose} wide>
      <p className="small muted">Ajustá lo que el cliente se lleva de verdad. Lo que pidió originalmente queda guardado. El stock se descuenta recién al confirmar la venta.</p>
      <div className="table-wrap">
        <table className="table stack-mobile">
          <thead><tr><th>Producto</th><th className="num">Precio</th><th>Cantidad</th><th className="num">Subtotal</th><th></th></tr></thead>
          <tbody>
            {lines.map((l) => (
              <tr key={lineKey(l)} className={l.quantity === 0 ? 'removed' : ''}>
                <td className="m-title">{itemLabel(l)}</td>
                <td className="num" data-label="Precio">{formatMoney(l.price)}</td>
                <td data-label="Cantidad">
                  <div className="qty">
                    <button type="button" onClick={() => setQty(lineKey(l), l.quantity - 1)}>−</button>
                    <input type="number" min="0" value={l.quantity} onChange={(e) => setQty(lineKey(l), parseInt(e.target.value, 10) || 0)} />
                    <button type="button" onClick={() => setQty(lineKey(l), l.quantity + 1)}>+</button>
                  </div>
                </td>
                <td className="num" data-label="Subtotal">{formatMoney(l.price * l.quantity)}</td>
                <td>{l.quantity > 0
                  ? <button className="btn small ghost danger" onClick={() => setQty(lineKey(l), 0)}>Quitar</button>
                  : <span className="tag">Quitado</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="toolbar" style={{ marginTop: 12 }}>
        <select value={toAdd} onChange={(e) => setToAdd(e.target.value)}>
          <option value="">Agregar otro producto…</option>
          {available.map((o) => <option key={o.key} value={o.key}>{itemLabel({ name: o.p.name, presentation: o.x.name, units: o.x.quantity })} ({formatMoney(o.x.price)})</option>)}
        </select>
        <button className="btn small" onClick={add} disabled={!toAdd}>Agregar</button>
      </div>
      <label style={{ marginTop: 12 }}>Motivo del cambio (opcional)
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej: no quiso las velas, llevó 1 globo menos" maxLength={500} />
      </label>
      <div className="total-row" style={{ margin: '14px 0' }}>
        <span>Total nuevo <span className="small muted">(antes {formatMoney(order.original_total ?? order.total)})</span></span>
        <strong>{formatMoney(total)}</strong>
      </div>
      {error && <p className="error">{error}</p>}
      <div className="actions">
        <button className="btn ghost" onClick={onClose}>Cancelar</button>
        <button className="btn primary" onClick={save} disabled={busy}>{busy ? 'Guardando…' : 'Guardar cambios'}</button>
      </div>
    </Modal>
  )
}

const TABS = [['pendiente', 'Pendientes'], ['confirmado', 'Confirmados'], ['cancelado', 'Cancelados']]

export default function Orders() {
  const [status, setStatus] = useState('pendiente')
  const [orders, setOrders] = useState(null)
  const [error, setError] = useState('')
  const [editing, setEditing] = useState(null)
  const load = () => { setOrders(null); api.listOrders(status).then(setOrders).catch((e) => setError(e.message)) }
  useEffect(load, [status])

  async function act(order, action) {
    const msg = action === 'confirm'
      ? `¿Confirmar el pedido #${order.id}? Se descuenta el stock y se cuenta como venta.`
      : `¿Cancelar el pedido #${order.id}? No se toca el stock.`
    if (!confirm(msg)) return
    setError('')
    try {
      if (action === 'confirm') await api.confirmOrder(order.id)
      else await api.cancelOrder(order.id)
      load()
    } catch (e) { setError(e.message) }
  }

  return (
    <>
      <div className="page-head"><h1>Pedidos por WhatsApp</h1></div>
      <p className="muted small">Cada vez que un cliente toca "Enviar pedido por WhatsApp" queda acá. Si el cliente termina llevando otra cosa, tocá Modificar antes de confirmar. Cuando se concreta la venta, confirmalo para descontar el stock.</p>
      <div className="chips">
        {TABS.map(([k, label]) => <button key={k} className={status === k ? 'chip active' : 'chip'} onClick={() => setStatus(k)}>{label}</button>)}
      </div>
      {error && <p className="error">{error}</p>}
      {!orders ? <p className="muted">Cargando…</p> : orders.length === 0 ? <p className="muted">No hay pedidos.</p> : (
        <div className="orders">
          {orders.map((o) => (
            <article key={o.id} className="card order">
              <div className="order-head">
                <strong>Pedido #{o.id}</strong>
                <span className="muted small">{formatDateTime(o.created_at)}</span>
              </div>
              {o.customer_name && <div>👤 {o.customer_name}</div>}
              {o.customer_note && <div className="small">💬 {o.customer_note}</div>}
              <ul className="order-items">
                {o.items.map((i) => (
                  <li key={`${i.product_id}:${i.presentation_id ?? ''}`}><span>{i.quantity} × {itemLabel(i)}</span><span>{formatMoney(i.subtotal)}</span></li>
                ))}
              </ul>
              <div className="total-row"><span>Total</span><strong>{formatMoney(o.total)}</strong></div>
              {o.original_items && (
                <details className="small">
                  <summary>✏️ Modificado el {formatDateTime(o.edited_at)} · pidió {formatMoney(o.original_total)}</summary>
                  {o.edit_note && <div className="muted">Motivo: {o.edit_note}</div>}
                  <ul className="order-items muted">
                    {o.original_items.map((i) => (
                      <li key={`${i.product_id}:${i.presentation_id ?? ''}`}><span>{i.quantity} × {itemLabel(i)}</span><span>{formatMoney(i.subtotal)}</span></li>
                    ))}
                  </ul>
                </details>
              )}
              {o.status === 'pendiente' && (
                <div className="order-actions">
                  <button className="btn primary" onClick={() => act(o, 'confirm')}>Confirmar venta</button>
                  <button className="btn" onClick={() => setEditing(o)}>✏️ Modificar</button>
                  <button className="btn ghost danger" onClick={() => act(o, 'cancel')}>Cancelar</button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      {editing && <OrderEditor order={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />}
    </>
  )
}
