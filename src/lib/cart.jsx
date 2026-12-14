import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from './api.js'
import { logDemand } from './demand.js'

const CartContext = createContext(null)
const KEY = 'cotillon-carrito'

export function CartProvider({ children }) {
  const [items, setItems] = useState(() => {
    try { return JSON.parse(localStorage.getItem(KEY)) || [] } catch { return [] }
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
    const qtyOf = (id) => items.find((i) => i.id === id)?.quantity || 0
    // Devuelve false si ya se llegó al máximo disponible
    const add = (product, qty = 1) => {
      if (qtyOf(product.id) + qty > limitOf(product.id)) return false
      setLastSent(null)
      setItems((prev) => {
        const found = prev.find((i) => i.id === product.id)
        if (found) return prev.map((i) => (i.id === product.id ? { ...i, quantity: i.quantity + qty } : i))
        return [...prev, { id: product.id, name: product.name, price: Number(product.price), image_url: product.image_url, quantity: qty }]
      })
      return true
    }
    const setQty = (id, quantity) => {
      if (quantity <= 0) return remove(id)
      setItems((prev) => prev.map((i) => (i.id === id ? { ...i, quantity: Math.min(quantity, limitOf(id)) } : i)))
    }
    const addQuery = (product, wanted, outOfStock) => {
      logDemand(product.id, outOfStock ? 'consulta' : 'limite', wanted)
      setQueries((prev) => ({ ...prev, [product.id]: { id: product.id, name: product.name, wanted, outOfStock: !!outOfStock } }))
    }
    const removeQuery = (id) => setQueries((prev) => { const n = { ...prev }; delete n[id]; return n })
    const remove = (id) => {
      setItems((prev) => prev.filter((i) => i.id !== id))
      // Si saca el producto del carrito, ya no tiene sentido pedir "más unidades" de él
      if (queries[id] && !queries[id].outOfStock) removeQuery(id)
    }
    const clear = () => { setItems([]); setQueries({}) }
    // Actualiza precios/nombres con los datos más recientes del catálogo
    const sync = (products) => setItems((prev) => prev
      .filter((i) => products.some((p) => p.id === i.id))
      .map((i) => {
        const p = products.find((x) => x.id === i.id)
        return { ...i, name: p.name, price: Number(p.price), image_url: p.image_url }
      }))
    // Baja cantidades que ya no hay; devuelve los nombres de lo que se ajustó
    const fitToStock = (l) => {
      const over = items.filter((i) => i.quantity > (l[i.id] ?? 0))
      over.forEach((i) => {
        logDemand(i.id, (l[i.id] ?? 0) > 0 ? 'limite' : 'sin_stock', i.quantity)
        setQueries((prev) => ({ ...prev, [i.id]: { id: i.id, name: i.name, wanted: i.quantity, outOfStock: !(l[i.id] > 0) } }))
      })
      const changed = over.map((i) => i.name)
      if (changed.length) {
        setItems((prev) => prev.map((i) => ({ ...i, quantity: Math.min(i.quantity, l[i.id] ?? 0) })).filter((i) => i.quantity > 0))
      }
      return changed
    }
    const count = items.reduce((s, i) => s + i.quantity, 0)
    const total = items.reduce((s, i) => s + i.quantity * i.price, 0)
    const queryList = Object.values(queries)
    return { items, add, setQty, remove, clear, sync, count, total, limits, limitOf, qtyOf, refreshLimits, fitToStock,
      queries: queryList, addQuery, removeQuery, hasQuery: (id) => !!queries[id], lastSent, setLastSent }
  }, [items, limits, queries, lastSent, refreshLimits])

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export const useCart = () => useContext(CartContext)
