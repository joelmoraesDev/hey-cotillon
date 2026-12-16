import { useState } from 'react'
import { api } from './api.js'
import { useCart } from './cart.jsx'
import { useSettings } from './settings.jsx'
import { buildWhatsAppText, queriesSummary, whatsappLink } from './format.js'

// Arma el pedido con todo el carrito + la consulta de stock y abre WhatsApp.
// Se usa desde el carrito y desde el aviso de "llegaste al máximo" del catálogo.
export function useSendOrder() {
  const cart = useCart()
  const { settings } = useSettings()
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [adjusted, setAdjusted] = useState([])

  async function send({ name = '', note = '' } = {}) {
    setError('')
    if (!settings.whatsapp_number) {
      setError('La tienda todavía no configuró su número de WhatsApp.')
      return false
    }
    // Abrimos la pestaña antes de esperar a la base, así el navegador no la bloquea
    const win = window.open('', '_blank')
    setSending(true)
    try {
      const l = await cart.refreshLimits()
      const changed = l ? cart.fitToStock(l) : []
      if (changed.length) {
        setAdjusted(changed)
        throw new Error('Ajustamos tu carrito al stock disponible. Revisalo y volvé a tocar Enviar.')
      }
      const queries = cart.queries
      let order = null
      if (cart.items.length) {
        // La consulta de stock también queda anotada en el pedido para el dueño
        const fullNote = [note, queries.length ? `🔍 Consulta de stock: ${queriesSummary(queries)}` : ''].filter(Boolean).join('\n')
        order = await api.createOrder(cart.items, name, fullNote)
      }
      const text = buildWhatsAppText({
        storeName: settings.store_name, orderId: order?.id,
        items: order ? order.items.map((i) => ({ name: i.name, presentation: i.presentation, units: i.units, price: Number(i.price), quantity: i.quantity })) : [],
        total: order?.total || 0, customerName: name, note, queries,
      })
      const link = whatsappLink(settings.whatsapp_number, text)
      if (win) win.location.href = link
      else window.location.href = link
      cart.setLastSent({ id: order?.id, link, text, appLink: whatsappLink(settings.whatsapp_number, text, 'app') })
      cart.clear()
      return true
    } catch (e) {
      if (win) win.close()
      setError(e.message)
      return false
    } finally {
      setSending(false)
    }
  }

  return { send, sending, error, adjusted, setAdjusted }
}
