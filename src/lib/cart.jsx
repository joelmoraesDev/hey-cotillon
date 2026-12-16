import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from './api.js'
import { logDemand } from './demand.js'
import { activePresentations } from './format.js'

const CartContext = createContext(null)
const KEY = 'cotillon-carrito'

// Cada línea del carrito es un producto en una presentación (ej. "Vasos · Pack x20").
// Todas las presentaciones de un producto comparten el stock, que se cuenta en unidades.
const lineKey = (productId, presentationId) => `${productId}:${presentationId ?? ''}`

export function CartProvider({ children }) {
  const [items, setItems] = useState(() => {
    try {
      // Carritos guardados antes de las presentaciones: se completan y el catálogo los actualiza después
      return (JSON.parse(localStorage.getItem(KEY)) || []).map((i) => ({ units: 1, ...i, key: i.key || lineKey(i.id, i.presentation_id) }))
    } catch { return [] }
  })
  // Consultas de stock que viajan en el mismo mensaje: { [id]: { id, name, wanted, outOfStock } }
  const [queries, setQueries] = useState(() => {
    try { return JSON.parse(localStorage.getItem(KEY + '-consultas')) || {} } catch { return {} }
  })
  useEffect(() => localStorage.setItem(KEY + '-consultas', JSON.stringify(queries)), [queries])
  // Último pedido enviado (para mostrar la pantalla de "¡Pedido listo!")
  const [lastSent, setLastSent] = useState(null)
  // Unidades disponibles por producto (no se muestran al cliente, solo limitan el carrito)
  const [limits, setLimits] = useState(null)
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(items)), [items])

  const refreshLimits = useCallback(async () => {
    try {
      const l = await api.productAvailability()
      setLimits(l)
      return l
    } catch { return null }
  }, [])

  const value = useMemo(() => {
    const limitOf = (id) => (limits ? (limits[id] ?? 0) : Infinity)
    // Unidades de un producto en el carrito, sumando todas sus presentaciones
    const unitsOf = (id) => items.filter((i) => i.id === id).reduce((s, i) => s + i.quantity * (i.units || 1), 0)
    const itemsOf = (id) => items.filter((i) => i.id === id)
    // ¿Entra una presentación más (o qty más) con el stock disponible?
    const canAdd = (productId, presentation, qty = 1) => unitsOf(productId) + qty * (presentation?.quantity || 1) <= limitOf(productId)
    // Devuelve false si ya se llegó al máximo disponible
    const add = (product, presentation, qty = 1) => {
      if (!canAdd(product.id, presentation, qty)) return false
      setLastSent(null)
      const key = lineKey(product.id, presentation.id)
      setItems((prev) => {
        if (prev.some((i) => i.key === key)) return prev.map((i) => (i.key === key ? { ...i, quantity: i.quantity + qty } : i))
        return [...prev, {
          key, id: product.id, name: product.name, image_url: product.image_url,
          presentation_id: presentation.id, presentation: presentation.name, units: presentation.quantity,
          price: Number(presentation.price), quantity: qty,
        }]
      })
      return true
    }
    // Máximo de esa línea que entra con el stock, contando lo que ocupan las otras presentaciones
    const maxQtyOf = (item) => {
      const others = unitsOf(item.id) - item.quantity * (item.units || 1)
      return Math.floor((limitOf(item.id) - others) / (item.units || 1))
    }
    const setQty = (key, quantity) => {
      if (quantity <= 0) return remove(key)
      setItems((prev) => prev.map((i) => (i.key === key ? { ...i, quantity: Math.max(1, Math.min(quantity, maxQtyOf(i))) } : i)))
    }
    const addQuery = (product, wanted, outOfStock) => {
      logDemand(product.id, outOfStock ? 'consulta' : 'limite', wanted)
      setQueries((prev) => ({ ...prev, [product.id]: { id: product.id, name: product.name, wanted, outOfStock: !!outOfStock } }))
    }
    const removeQuery = (id) => setQueries((prev) => { const n = { ...prev }; delete n[id]; return n })
    const remove = (key) => {
      const item = items.find((i) => i.key === key)
      const rest = items.filter((i) => i.key !== key)
      setItems(rest)
      // Si saca el producto del carrito, ya no tiene sentido pedir "más unidades" de él
      if (item && !rest.some((i) => i.id === item.id) && queries[item.id] && !queries[item.id].outOfStock) removeQuery(item.id)
    }
    const clear = () => { setItems([]); setQueries({}) }
    // Actualiza precios/nombres con los datos más recientes del catálogo.
    // Los carritos viejos (sin presentación) pasan a la presentación más chica.
    const sync = (products) => setItems((prev) => prev.map((i) => {
      const p = products.find((x) => x.id === i.id)
      if (!p) return null
      const pres = activePresentations(p)
      const x = i.presentation_id ? pres.find((y) => y.id === i.presentation_id) : pres[0]
      if (!x) return null
      return {
        ...i, key: lineKey(p.id, x.id), name: p.name, image_url: p.image_url,
        presentation_id: x.id, presentation: x.name, units: x.quantity, price: Number(x.price),
      }
    }).filter(Boolean))
    // Baja cantidades que ya no hay; devuelve los nombres de lo que se ajustó
    const fitToStock = (l) => {
      const ids = [...new Set(items.map((i) => i.id))]
      const over = ids.filter((id) => unitsOf(id) > (l[id] ?? 0))
      if (!over.length) return []
      over.forEach((id) => {
        const first = items.find((i) => i.id === id)
        logDemand(id, (l[id] ?? 0) > 0 ? 'limite' : 'sin_stock', unitsOf(id))
        setQueries((prev) => ({ ...prev, [id]: { id, name: first.name, wanted: unitsOf(id), outOfStock: !(l[id] > 0) } }))
      })
      // Se acomoda primero lo más grande (packs) y después lo suelto
      const left = { ...l }
      const fitted = [...items].sort((a, b) => (b.units || 1) - (a.units || 1)).map((i) => {
        if (!over.includes(i.id)) return i
        const q = Math.min(i.quantity, Math.floor((left[i.id] ?? 0) / (i.units || 1)))
        left[i.id] = (left[i.id] ?? 0) - q * (i.units || 1)
        return { ...i, quantity: q }
      })
      setItems(items.map((i) => fitted.find((f) => f.key === i.key)).filter((i) => i.quantity > 0))
      return [...new Set(items.filter((i) => over.includes(i.id)).map((i) => i.name))]
    }
    const count = items.reduce((s, i) => s + i.quantity, 0)
    const total = items.reduce((s, i) => s + i.quantity * i.price, 0)
    const queryList = Object.values(queries)
    return { items, add, setQty, remove, clear, sync, count, total, limits, limitOf, unitsOf, itemsOf, canAdd, maxQtyOf, refreshLimits, fitToStock,
      queries: queryList, addQuery, removeQuery, hasQuery: (id) => !!queries[id], lastSent, setLastSent }
  }, [items, limits, queries, lastSent, refreshLimits])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export const useCart = () => useContext(CartContext)
