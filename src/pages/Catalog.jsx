import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api.js'
import { useCart } from '../lib/cart.jsx'
import { useSettings } from '../lib/settings.jsx'
import { activePresentations, consultText, formatMoney, whatsappLink } from '../lib/format.js'
import { useNavigate } from 'react-router-dom'
import { useSendOrder } from '../lib/useSendOrder.js'

// Botón flotante para consultar por WhatsApp sin armar un pedido. Queda fijo abajo a la derecha.
function WhatsAppFab({ settings }) {
  if (!settings.whatsapp_number) return null
  return (
    <a className="wa-fab" href={whatsappLink(settings.whatsapp_number, consultText(settings.store_name))}
      target="_blank" rel="noopener noreferrer" aria-label="Consultanos por WhatsApp" title="Consultanos por WhatsApp">
      <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
        <path fill="#fff" d="M16 3C9 3 3.3 8.6 3.3 15.6c0 2.4.7 4.7 1.9 6.7L3 29l6.9-2.2c1.9 1 4 1.6 6.1 1.6 7 0 12.7-5.6 12.7-12.6S23 3 16 3zm0 23.1c-1.9 0-3.8-.5-5.4-1.5l-.4-.2-4.1 1.3 1.3-4-.3-.4c-1.1-1.7-1.7-3.6-1.7-5.6C5.4 9.8 10.2 5.1 16 5.1s10.6 4.7 10.6 10.5S21.8 26.1 16 26.1zm5.8-7.8c-.3-.2-1.9-.9-2.2-1s-.5-.2-.7.2-.8 1-1 1.2-.4.2-.7.1c-.3-.2-1.3-.5-2.5-1.5-.9-.8-1.5-1.8-1.7-2.1s0-.5.1-.6l.5-.6c.2-.2.2-.3.3-.5.1-.2 0-.4 0-.6l-1-2.4c-.3-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.2 1.1-1.2 2.8s1.2 3.2 1.4 3.5c.2.2 2.4 3.6 5.8 5 2.8 1.1 3.4.9 4 .8.6-.1 1.9-.8 2.2-1.5.3-.7.3-1.4.2-1.5-.1-.2-.3-.3-.6-.4z"/>
      </svg>
      <span className="wa-fab-text">¿Consultas?</span>
    </a>
  )
}

export default function Catalog() {
  const { settings } = useSettings()
  const cart = useCart()
  const [products, setProducts] = useState(null)
  const [categories, setCategories] = useState([])
  const [category, setCategory] = useState('all')
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')
  const [added, setAdded] = useState(null)
  const [limitHit, setLimitHit] = useState(null)
  const [selected, setSelected] = useState({}) // presentación elegida por producto
  const sender = useSendOrder()
  const navigate = useNavigate()

  // "Consultanos": manda por WhatsApp todo el carrito + la consulta de stock, en un solo mensaje
  async function sendWithQuery() {
    if (await sender.send()) navigate('/carrito')
  }

  // Aviso con el botón para mandar el carrito completo con la consulta
  const QueryBox = ({ title, linkText }) => (
    <div className="limit-msg small">
      {title}
      <button className="link-btn-inline" onClick={sendWithQuery} disabled={sender.sending}>
        {sender.sending ? 'Preparando…' : linkText}
      </button>
      {sender.error && <span className="error">{sender.error}</span>}
    </div>
  )

  useEffect(() => {
    Promise.all([api.listPublicProducts(), api.listCategories()])
      .then(([p, c]) => {
        setProducts(p)
        setCategories(c.filter((x) => x.active))
        cart.sync(p)
      })
      .catch((e) => setError(e.message))
    cart.refreshLimits()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const visible = useMemo(() => {
    if (!products) return []
    const q = search.trim().toLowerCase()
    return products.filter((p) =>
      (category === 'all' || String(p.category_id) === category) &&
      (!q || p.name.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q)))
  }, [products, category, search])

  const usedCategories = categories.filter((c) => products?.some((p) => p.category_id === c.id))

  function addToCart(p, pres) {
    if (!cart.add(p, pres, 1)) { setLimitHit(p.id); setAdded(null); cart.addQuery(p, cart.unitsOf(p.id) + pres.quantity, false); return }
    setAdded(p.id)
    setTimeout(() => setAdded((cur) => (cur === p.id ? null : cur)), 1200)
  }

  if (error) return <p className="error">No se pudo cargar el catálogo: {error}</p>
  if (!products) return <p className="muted">Cargando catálogo…</p>

  return (
    <>
      <WhatsAppFab settings={settings} />
      <section className="hero">
        <img src="/logo.png" alt={settings.store_name} className="hero-logo" />
        {settings.welcome_message && <p className="hero-tagline">{settings.welcome_message}</p>}
      </section>
      <div className="catalog-tools">
        <input type="search" placeholder="Buscar productos…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="chips" role="tablist">
        <button className={category === 'all' ? 'chip active' : 'chip'} onClick={() => setCategory('all')}>Todo</button>
        {usedCategories.map((c) => (
          <button key={c.id} className={category === String(c.id) ? 'chip active' : 'chip'} onClick={() => setCategory(String(c.id))}>
            {c.name}
          </button>
        ))}
      </div>
      {visible.length === 0 && <p className="muted">No hay productos para mostrar.</p>}
      <div className="grid">
        {visible.map((p) => {
          const available = cart.limitOf(p.id)
          // Solo se ofrecen las presentaciones que alcanzan con el stock
          const options = activePresentations(p).filter((x) => x.quantity <= available)
          const soldOut = options.length === 0
          const pres = options.find((x) => x.id === selected[p.id]) || options[0] || activePresentations(p)[0]
          const inCart = cart.itemsOf(p.id)
          const atMax = !soldOut && pres && !cart.canAdd(p.id, pres)
          return (
            <article key={p.id} className={soldOut ? 'card product sold-out' : 'card product'}>
              <div className="product-img">
                {p.image_url ? <img src={p.image_url} alt={p.name} loading="lazy" /> : <span>🎈</span>}
                {soldOut && <span className="sold-out-badge">Sin stock</span>}
              </div>
              <div className="product-body">
                <h3>{p.name}</h3>
                {p.description && <p className="muted small">{p.description}</p>}
                {options.length > 1 && (
                  <div className="pres-chips" role="radiogroup" aria-label="Presentación">
                    {options.map((x) => (
                      <button key={x.id} role="radio" aria-checked={x.id === pres.id}
                        className={x.id === pres.id ? 'pres-chip active' : 'pres-chip'}
                        onClick={() => { setSelected({ ...selected, [p.id]: x.id }); setLimitHit(null) }}>
                        {x.name}
                      </button>
                    ))}
                  </div>
                )}
                {options.length === 1 && !/^unidad$/i.test(pres.name.trim()) && <p className="small pres-single">{pres.name}</p>}
                <div className="product-foot">
                  <div className="price-box">
                    <strong className="price">{pres ? formatMoney(pres.price) : '—'}</strong>
                    {pres && pres.quantity > 1 && <span className="small muted">{formatMoney(pres.price / pres.quantity)} c/u</span>}
                  </div>
                  {soldOut
                    ? (cart.hasQuery(p.id)
                      ? <span className="tag ok center">✓ Consulta agregada a tu pedido</span>
                      : <button className="btn small stock-query" onClick={() => cart.addQuery(p, 1, true)}>🔔 Consultar cuándo hay</button>)
                    : (
                      <button className={atMax ? 'btn' : 'btn primary'} onClick={() => addToCart(p, pres)}>
                        {added === p.id ? '¡Agregado!' : 'Agregar'}
                      </button>
                    )}
                </div>
                {inCart.length > 0 && <p className="small in-cart">En el carrito: {inCart.map((i) => `${i.quantity} × ${i.presentation || 'Unidad'}`).join(' · ')}</p>}
                {atMax && limitHit === p.id && <QueryBox title="🎈 ¡Ya tenés todas las unidades que nos quedan!" linkText="¿Necesitás más? Consultanos" />}
                {soldOut && cart.hasQuery(p.id) && <QueryBox title="🔔 Este producto está sin stock." linkText="¿Querés saber cuándo vuelve? Consultanos" />}
              </div>
            </article>
          )
        })}
      </div>
    </>
  )
}
