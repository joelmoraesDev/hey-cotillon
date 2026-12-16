import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api.js'
import { useCart } from '../lib/cart.jsx'
import { useSettings } from '../lib/settings.jsx'
import { activePresentations, formatMoney } from '../lib/format.js'
import { useNavigate } from 'react-router-dom'
import { useSendOrder } from '../lib/useSendOrder.js'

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
