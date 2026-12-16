import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCart } from '../lib/cart.jsx'
import { useSettings } from '../lib/settings.jsx'
import { formatMoney } from '../lib/format.js'
import { useSendOrder } from '../lib/useSendOrder.js'

export default function Cart() {
  const cart = useCart()
  const { loaded } = useSettings()
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const sender = useSendOrder()
  const { sending, error, adjusted, setAdjusted } = sender
  const sent = cart.lastSent
  const [copied, setCopied] = useState(false)

  // Al abrir el carrito se revisa el stock: si algo ya no alcanza, se ajusta y se avisa
  useEffect(() => {
    cart.refreshLimits().then((l) => l && setAdjusted(cart.fitToStock(l)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function plus(i) {
    if (i.quantity >= cart.maxQtyOf(i)) { cart.addQuery(i, cart.unitsOf(i.id) + (i.units || 1), false); return }
    cart.setQty(i.key, i.quantity + 1)
  }

  const send = () => sender.send({ name, note })


  if (sent) {
    return (
      <div className="card center-box">
        <h2>{sent.id ? `¡Pedido #${sent.id} listo!` : '¡Consulta lista!'}</h2>
        <p>Se abrió WhatsApp con el detalle. Solo falta tocar <b>Enviar</b> en el chat.</p>
        <p className="small muted">
          ¿No se abrió? <a href={sent.link} target="_blank" rel="noreferrer">Abrir WhatsApp</a>
          {' · '}<a href={sent.appLink}>Abrir en la app de la compu</a>
        </p>
        <button className="btn ghost small" onClick={() => navigator.clipboard?.writeText(sent.text).then(() => setCopied(true))}>
          {copied ? 'Mensaje copiado ✓' : 'Copiar mensaje'}
        </button>
        <Link to="/" className="btn" onClick={() => cart.setLastSent(null)}>Volver al catálogo</Link>
      </div>
    )
  }

  if (cart.items.length === 0 && cart.queries.length === 0) {
    return (
      <div className="card center-box">
        <h2>Tu carrito está vacío</h2>
        <Link to="/" className="btn primary">Ver catálogo</Link>
      </div>
    )
  }

  return (
    <div className="cart-layout">
      <section className="card">
        <h2>Tu carrito</h2>
        {adjusted.length > 0 && (
          <p className="notice small">⚠️ Algunos productos ya no tienen tanto stock y ajustamos las cantidades: {adjusted.join(', ')}.</p>
        )}
        <ul className="cart-list">
          {cart.items.map((i) => (
            <li key={i.key}>
              <div className="thumb">{i.image_url ? <img src={i.image_url} alt="" /> : '🎈'}</div>
              <div className="grow">
                <div>{i.name}</div>
                {i.presentation && !(i.units === 1 && /^unidad$/i.test(i.presentation.trim())) && <div className="small pres-single">{i.presentation}</div>}
                <div className="small muted">{formatMoney(i.price)} c/u</div>
              </div>
              <div className="qty">
                <button aria-label="Quitar uno" onClick={() => cart.setQty(i.key, i.quantity - 1)}>−</button>
                <input type="number" min="1" value={i.quantity}
                  onChange={(e) => {
                    const q = Math.max(1, parseInt(e.target.value, 10) || 1)
                    if (q > cart.maxQtyOf(i)) { cart.addQuery(i, cart.unitsOf(i.id) + (q - i.quantity) * (i.units || 1), false) }
                    cart.setQty(i.key, q)
                  }} />
                <button aria-label="Agregar uno" onClick={() => plus(i)} className={i.quantity >= cart.maxQtyOf(i) ? 'at-max' : ''}>+</button>
              </div>
              <strong className="line-total">{formatMoney(i.price * i.quantity)}</strong>
              <button className="icon-btn" aria-label="Eliminar" onClick={() => cart.remove(i.key)}>✕</button>
              {cart.hasQuery(i.id) && cart.itemsOf(i.id).at(-1)?.key === i.key && (
                <div className="limit-msg small full">
                  🎈 ¡Ya tenés todas las unidades que nos quedan de este producto!
                  <button className="link-btn-inline" onClick={send} disabled={sending}>
                    {sending ? 'Preparando…' : '¿Necesitás más? Consultanos'}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
        {cart.items.length === 0 && <p className="muted small">No tenés productos en el carrito, pero podés enviar tu consulta.</p>}
        {/* Productos sin stock por los que consulta (no están en el carrito) */}
        {cart.queries.filter((q) => q.outOfStock && !cart.items.some((i) => i.id === q.id)).map((q) => (
          <div key={q.id} className="limit-msg small sold-out-query">
            <span>🔔 <b>{q.name}</b> está sin stock.</span>
            <button className="link-btn-inline" onClick={send} disabled={sending}>
              {sending ? 'Preparando…' : '¿Querés saber cuándo vuelve? Consultanos'}
            </button>
          </div>
        ))}
      </section>
      <aside className="card checkout">
        <div className="total-row"><span>Total</span><strong>{formatMoney(cart.total)}</strong></div>
        <label>Tu nombre (opcional)
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
        </label>
        <label>Comentario (opcional)
          <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000}
            placeholder="Ej: lo retiro el sábado, ¿tienen en otro color?" />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn whatsapp" onClick={send} disabled={sending || !loaded}>
          {sending ? 'Preparando…' : cart.items.length ? 'Enviar pedido por WhatsApp' : 'Enviar consulta por WhatsApp'}
        </button>
        <p className="small muted">No se cobra nada en la web: el pago y la entrega se coordinan por WhatsApp.</p>
        <button className="btn ghost small" onClick={cart.clear}>Vaciar carrito</button>
      </aside>
    </div>
  )
}
