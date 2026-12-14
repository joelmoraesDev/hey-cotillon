const money = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 2 })
export const formatMoney = (n) => money.format(Number(n) || 0)
export const formatDateTime = (iso) =>
  new Date(iso).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export const MOVEMENT_LABELS = {
  alta: 'Stock inicial',
  venta: 'Venta',
  ingreso: 'Ingreso de mercadería',
  ajuste: 'Ajuste manual',
  devolucion: 'Devolución de cliente',
}

// Arma el texto del pedido para WhatsApp, con estilo de cotillón.
// queries: productos por los que el cliente consulta stock [{ name, wanted, outOfStock }]
const ITEM_EMOJIS = ['🎈', '🎊', '🎁', '🎀', '✨', '🥳']
const LINE = '━━━━━━━━━━━━━━'
const greeting = (storeName) => `🎉🎈 *¡Hola ${String(storeName).replace(/[!¡]+/g, '').trim()}!* 🎈🎉`

function queryLines(queries) {
  if (!queries?.length) return []
  return [
    '🔍 *Consulta de stock*',
    ...queries.map((q, n) => `${ITEM_EMOJIS[n % ITEM_EMOJIS.length]} *${q.name}:* ` + (q.outOfStock
      ? 'figura *sin stock* en la web.'
      : `necesitaría *${q.wanted}* y en la web llegué al máximo disponible.`)),
    '🗓️ ¿Cuándo vuelve a haber? ¿Me avisan? 🙏',
  ]
}

export function buildWhatsAppText({ storeName, orderId, items, total, customerName, note, queries = [] }) {
  // Sin productos en el carrito: solo la consulta de stock
  if (!items.length) {
    const lines = [greeting(storeName), 'Quería hacer una consulta 🔍', LINE, ...queryLines(queries), LINE]
    if (customerName) lines.push(`🙋 *Nombre:* ${customerName}`)
    if (note) lines.push(`💬 *Comentario:* ${note}`)
    lines.push('🎊 _Consulta enviada desde la tienda online_')
    return lines.join('\n')
  }
  const units = items.reduce((s, i) => s + i.quantity, 0)
  const lines = [greeting(storeName), 'Quiero hacer este pedido 🛍️']
  if (orderId) lines.push(`🧾 *Pedido #${orderId}*`)
  lines.push(LINE)
  items.forEach((i, n) => {
    lines.push(`${ITEM_EMOJIS[n % ITEM_EMOJIS.length]} *${i.quantity} x ${i.name}* ➜ *${formatMoney(i.price * i.quantity)}*`)
  })
  lines.push(LINE, `💰 *TOTAL: ${formatMoney(total)}*`, `📦 ${units} ${units === 1 ? 'unidad' : 'unidades'}`)
  if (queries.length) lines.push(LINE, ...queryLines(queries))
  lines.push(LINE)
  if (customerName) lines.push(`🙋 *Nombre:* ${customerName}`)
  if (note) lines.push(`💬 *Comentario:* ${note}`)
  lines.push('🥳 ¿Cómo seguimos con el pago y la entrega?', '🎊 _Pedido enviado desde la tienda online_')
  return lines.join('\n')
}

// Texto corto de la consulta, para guardarlo en el pedido
export const queriesSummary = (queries) => queries.map((q) =>
  q.outOfStock ? `${q.name} (sin stock)` : `${q.name} (quería ${q.wanted})`).join(', ')

// Acepta el número como lo escribe la gente en Argentina (341 306-8050, 0341 15 306 8050, +54 9 341...)
// y lo deja en el formato que pide WhatsApp: 549 + área + número
export function normalizeWhatsApp(number) {
  let d = String(number || '').replace(/\D/g, '')
  if (d.startsWith('00')) d = d.slice(2)
  if (d.startsWith('54')) return d.startsWith('549') ? d : '549' + d.slice(2)
  if (d.startsWith('0')) d = d.slice(1)
  d = d.replace(/^(\d{2,4})15(\d{6,8})$/, (m, a, n) => ((a + n).length === 10 ? a + n : m))
  return d.length === 10 ? '549' + d : d
}

const isMobile = () => typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)

// No usamos wa.me: su redirección rompe los emojis en la compu (aparecen como �).
// En el celular: api.whatsapp.com abre la app. En la compu: WhatsApp Web directo.
export function whatsappLink(number, text, target = isMobile() ? 'mobile' : 'web') {
  const params = `phone=${normalizeWhatsApp(number)}&text=${encodeURIComponent(text)}`
  if (target === 'app') return `whatsapp://send?${params}`
  if (target === 'web') return `https://web.whatsapp.com/send?${params}`
  return `https://api.whatsapp.com/send?${params}`
}
