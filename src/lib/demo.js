// Modo demo: imita a Supabase guardando todo en el navegador (localStorage).
// Sirve para probar la tienda antes de conectar la base real.
// Login de demo: cualquier email con la contraseña "demo".

const KEY = 'cotillon-demo-db-v6'
const SESSION_KEY = 'cotillon-demo-session'
const DEMO_USER = { id: 'demo-admin', email: 'dueno@demo.com' }

const listeners = new Set()
const wait = (v) => new Promise((r) => setTimeout(() => r(structuredClone(v)), 120))

function emoji(e, bg) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="${bg}"/><text x="100" y="128" font-size="96" text-anchor="middle">${e}</text></svg>`
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
}

function seed() {
  const now = Date.now()
  const day = 86400000
  const categories = [
    { id: 1, name: 'Globos', sort_order: 1, active: true },
    { id: 2, name: 'Velas', sort_order: 2, active: true },
    { id: 3, name: 'Decoración', sort_order: 3, active: true },
    { id: 4, name: 'Descartables', sort_order: 4, active: true },
    { id: 5, name: 'Disfraces y accesorios', sort_order: 5, active: true },
  ]
  // [categoría, nombre, descripción, stock en unidades, emoji, fondo, unidad de compra, unidades que trae, costo de compra, presentaciones]
  const raw = [
    [1, 'Globos perlados', 'Colores surtidos, 12 pulgadas. Sueltos o en bolsa.', 1000, '🎈', '#ffe3ec', 'Bolsa x100', 100, 6500, [['Unidad', 1, 150], ['Bolsa x25', 25, 3200]]],
    [1, 'Globo número metalizado', 'Dorado o plateado, 40 cm.', 30, '🔢', '#fff4cc', 'Unidad', 1, 1400, [['Unidad', 1, 2500]]],
    [1, 'Globo corazón metalizado', 'Ideal para aniversarios.', 25, '❤️', '#ffe0e0', 'Unidad', 1, 1000, [['Unidad', 1, 1800]]],
    [2, 'Vela número', 'Del 0 al 9, varios colores.', 60, '🕯️', '#e8f0ff', 'Caja x12', 12, 6000, [['Unidad', 1, 900]]],
    [2, 'Velas bengala', 'Chispas frías, 15 cm.', 140, '✨', '#f3e8ff', 'Caja x24', 24, 4800, [['Pack x4', 4, 1500]]],
    [3, 'Guirnalda Feliz Cumpleaños', 'Letras de cartón, 2 m.', 18, '🎉', '#e6fbef', 'Unidad', 1, 1500, [['Unidad', 1, 2800]]],
    [3, 'Piñata estrella', 'Para rellenar con golosinas.', 6, '⭐', '#fff4cc', 'Unidad', 1, 4200, [['Unidad', 1, 7500]]],
    [3, 'Cortina metalizada', '1 x 2 m, brillante.', 20, '🎊', '#ffe3ec', 'Bolsa x10', 10, 12000, [['Unidad', 1, 2200]]],
    [4, 'Platos de cartón 23 cm', 'Lisos, blancos.', 500, '🍽️', '#e8f0ff', 'Paquete x100', 100, 9000, [['Unidad', 1, 150], ['Pack x10', 10, 1400]]],
    [4, 'Vasos descartables 250 cc', 'Plástico duro.', 2000, '🥤', '#e6fbef', 'Caja x1.000', 1000, 15000, [['Unidad', 1, 25], ['Pack x20', 20, 400]]],
    [5, 'Antifaces con plumas', 'Varios colores.', 15, '🎭', '#f3e8ff', '', 1, null, [['Unidad', 1, 1900]]],
    [5, 'Gorritos de cumpleaños', 'Con elástico.', 0, '🥳', '#ffe0e0', 'Bolsa x60', 60, 3600, [['Pack x6', 6, 1300]]],
  ]
  let presId = 1
  const products = raw.map(([category_id, name, description, stock, e, bg, purchase_name, purchase_qty, purchase_cost, pres], i) => ({
    id: i + 1, category_id, name, description, stock, image_url: emoji(e, bg), image_path: null,
    purchase_name, purchase_qty, purchase_cost,
    presentations: pres.map(([pn, quantity, price], k) => ({ id: presId++, name: pn, quantity, price, active: true, sort_order: k })),
    price: pres[0][2],
    active: true, created_at: new Date(now - 400 * day).toISOString(), updated_at: new Date(now - 400 * day).toISOString(),
  }))
  // Historial: los precios y costos subieron un 25% hace 60 días; los costos se empezaron a cargar hace 90 días
  const price_history = []
  const cost_history = []
  products.forEach((p) => {
    p.presentations.forEach((x) => {
      const old = Math.round(x.price * 0.8)
      price_history.push({ id: price_history.length + 1, product_id: p.id, presentation_id: x.id, presentation_name: x.name, old_price: null, new_price: old, changed_at: p.created_at, actor: DEMO_USER.email })
      price_history.push({ id: price_history.length + 1, product_id: p.id, presentation_id: x.id, presentation_name: x.name, old_price: old, new_price: x.price, changed_at: new Date(now - 60 * day).toISOString(), actor: DEMO_USER.email })
    })
    if (p.purchase_cost != null) {
      const oldPc = Math.round(p.purchase_cost * 0.8)
      const base = { product_id: p.id, purchase_name: p.purchase_name, purchase_qty: p.purchase_qty, actor: DEMO_USER.email }
      cost_history.push({ ...base, id: cost_history.length + 1, old_cost: null, new_cost: oldPc / p.purchase_qty, old_purchase_cost: null, new_purchase_cost: oldPc,
        note: 'Carga inicial de costos', changed_at: new Date(now - 90 * day).toISOString() })
      cost_history.push({ ...base, id: cost_history.length + 1, old_cost: oldPc / p.purchase_qty, new_cost: p.purchase_cost / p.purchase_qty, old_purchase_cost: oldPc,
        new_purchase_cost: p.purchase_cost, note: 'Ingreso de mercadería: aumento del proveedor', changed_at: new Date(now - 60 * day).toISOString() })
    }
  })
  // Ventas de ejemplo de los últimos 14 meses (sin afectar el stock actual)
  const stock_movements = []
  let mid = 1
  let seedN = 7
  const rnd = () => ((seedN = (seedN * 9301 + 49297) % 233280) / 233280)
  const popularity = [5, 3, 2, 6, 3, 2, 0.4, 1, 4, 4, 0.6, 1.5]
  for (let d = 420; d >= 0; d--) {
    const t = now - d * day
    products.forEach((p, i) => {
      if (rnd() < popularity[i] / 12) {
        const x = p.presentations[Math.floor(rnd() * p.presentations.length)]
        const q = 1 + Math.floor(rnd() * 3)
        const factor = d > 60 ? 0.8 : 1
        const cost = d > 90 || p.purchase_cost == null ? null : (p.purchase_cost * factor) / p.purchase_qty
        stock_movements.push({
          id: mid++, product_id: p.id, type: 'venta', quantity: -q * x.quantity, stock_before: p.stock + q * x.quantity, stock_after: p.stock,
          unit_price: Math.round(x.price * factor) / x.quantity, unit_cost: cost, presentation_name: `${q} x ${x.name}`,
          note: 'Venta de ejemplo', order_id: null,
          created_at: new Date(t - Math.floor(rnd() * 8) * 3600000).toISOString(),
        })
      }
    })
  }
  // Demanda sin stock de ejemplo
  const stock_demand = []
  for (let k = 0; k < 18; k++) {
    const pid = [12, 12, 12, 7, 7, 3][k % 6]
    stock_demand.push({ id: k + 1, product_id: pid, kind: k % 3 === 0 ? 'consulta' : 'limite', wanted: pid === 12 ? 2 + (k % 3) : 8 + (k % 4),
      available: pid === 12 ? 0 : products[pid - 1].stock, created_at: new Date(now - Math.floor(rnd() * 40) * day - k * 3600000).toISOString() })
  }
  return {
    settings: { id: 1, store_name: 'Hey Cotillón!', whatsapp_number: '5493411234567', welcome_message: 'Globos, velas, decoración y todo para tu fiesta' },
    profiles: [{ id: DEMO_USER.id, email: DEMO_USER.email, full_name: 'Dueño', role: 'admin', created_at: new Date().toISOString() }],
    categories, products, price_history, cost_history, stock_movements, stock_demand, orders: [],
    seq: { categories: 6, products: products.length + 1, price_history: price_history.length + 1, cost_history: cost_history.length + 1,
      presentations: presId, stock_movements: mid, orders: 1 },
  }
}

function load() {
  try {
    const db = JSON.parse(localStorage.getItem(KEY))
    if (db) return db
  } catch { /* datos corruptos: se regeneran */ }
  const db = seed()
  save(db)
  return db
}
function save(db) {
  localStorage.setItem(KEY, JSON.stringify(db))
}
function nextId(db, table) {
  return db.seq[table]++
}
function requireStaff() {
  if (!localStorage.getItem(SESSION_KEY)) throw new Error('Sin permiso')
}
function nowIso() {
  return new Date().toISOString()
}

const actor = () => DEMO_USER.email
const costOf = (p) => (p.purchase_cost == null || p.purchase_cost === '' ? null : Number(p.purchase_cost) / (Number(p.purchase_qty) || 1))
const activePres = (p) => (p.presentations || []).filter((x) => x.active).sort((a, b) => a.quantity - b.quantity || a.sort_order - b.sort_order || a.id - b.id)
// Precio por unidad de referencia: el de la presentación más chica
const refUnitPrice = (p) => { const x = activePres(p)[0]; return x ? x.price / x.quantity : p.price }
function syncPrice(p) { const x = activePres(p)[0]; if (x) p.price = x.price }
function applyStockChange(db, product, newStock, type, note, orderId, unitPrice, presentationName) {
  if (newStock < 0) throw new Error(`No hay stock suficiente de "${product.name}": hay ${product.stock}, no puede quedar en ${newStock}.`)
  db.stock_movements.push({ actor: actor(),
    id: nextId(db, 'stock_movements'), product_id: product.id, type, quantity: newStock - product.stock,
    stock_before: product.stock, stock_after: newStock, unit_price: unitPrice ?? refUnitPrice(product), unit_cost: costOf(product),
    presentation_name: presentationName || null, note: note || '', order_id: orderId ?? null, created_at: nowIso(),
  })
  product.stock = newStock
}
function setCost(db, p, purchaseCost, purchaseQty, purchaseName, note) {
  const oldCost = costOf(p)
  const oldPc = p.purchase_cost
  p.purchase_cost = purchaseCost === '' || purchaseCost == null ? null : Number(purchaseCost)
  p.purchase_qty = Number(purchaseQty) || 1
  p.purchase_name = purchaseName ?? p.purchase_name ?? ''
  const newCost = costOf(p)
  if (oldCost !== newCost || oldPc !== p.purchase_cost) {
    db.cost_history.push({ id: nextId(db, 'cost_history'), product_id: p.id, old_cost: oldCost, new_cost: newCost, purchase_name: p.purchase_name,
      purchase_qty: p.purchase_qty, old_purchase_cost: oldPc ?? null, new_purchase_cost: p.purchase_cost, note, changed_at: nowIso(), actor: actor() })
  }
}
function setPresPrice(db, p, x, price) {
  if (Number(x.price) === price) return
  db.price_history.push({ id: nextId(db, 'price_history'), product_id: p.id, presentation_id: x.id, presentation_name: x.name,
    old_price: x.price, new_price: price, changed_at: nowIso(), actor: actor() })
  x.price = price
}
const publicProduct = ({ stock: _s, image_path: _p, purchase_cost: _c, purchase_qty: _q, purchase_name: _n, ...rest }) =>
  ({ ...rest, presentations: activePres(rest).map(({ id, name, quantity, price, sort_order }) => ({ id, name, quantity, price, active: true, sort_order })) })

// ---------- Sesión ----------
export async function getSession() {
  return localStorage.getItem(SESSION_KEY) ? { user: DEMO_USER } : null
}
export function onAuthChange(cb) {
  listeners.add(cb)
  return () => listeners.delete(cb)
}
export async function signIn(email, password) {
  if (password !== 'demo') throw new Error('En el modo demo la contraseña es "demo"')
  localStorage.setItem(SESSION_KEY, '1')
  listeners.forEach((cb) => cb({ user: DEMO_USER }))
}
export async function signOut() {
  localStorage.removeItem(SESSION_KEY)
  listeners.forEach((cb) => cb(null))
}
export async function getMyProfile() {
  const p = load().profiles[0]
  DEMO_USER.email = p.email
  return wait(p)
}
export async function listProfiles() {
  return wait(load().profiles)
}
export async function setRole(id, role) {
  if (id === DEMO_USER.id) throw new Error('No podés cambiar tu propio permiso')
  const db = load()
  const p = db.profiles.find((x) => x.id === id)
  if (p) p.role = role
  save(db)
}

export async function signUp() {
  throw new Error('En el modo demo no se crean cuentas: entrá con cualquier email y la contraseña "demo".')
}
export async function updateMyEmail(email) {
  const db = load()
  db.profiles[0].email = email.trim()
  DEMO_USER.email = email.trim()
  save(db)
  return { needsConfirmation: false }
}
export async function updateMyPassword() {}
// En demo, "autorizar" a alguien lo agrega directo como usuario para poder probar los permisos
export async function listInvites() {
  return wait(load().invites || [])
}
export async function saveInvite(email, role) {
  const db = load()
  email = email.trim().toLowerCase()
  if (db.profiles.some((p) => p.email.toLowerCase() === email)) throw new Error('Ya hay un usuario con ese email')
  db.profiles.push({ id: 'demo-' + Date.now(), email, full_name: '', role, created_at: nowIso() })
  save(db)
}
export async function deleteInvite() {}

// ---------- Configuración ----------
export async function getSettings() {
  return wait(load().settings)
}
export async function saveSettings(values) {
  const db = load()
  db.settings = { ...db.settings, ...values }
  save(db)
}

// ---------- Categorías ----------
export async function listCategories() {
  return wait([...load().categories].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)))
}
export async function saveCategory(cat) {
  requireStaff()
  const db = load()
  if (cat.id) Object.assign(db.categories.find((c) => c.id === cat.id), cat)
  else db.categories.push({ sort_order: 0, active: true, ...cat, id: nextId(db, 'categories') })
  save(db)
}
export async function deleteCategory(id) {
  requireStaff()
  const db = load()
  db.categories = db.categories.filter((c) => c.id !== id)
  db.products.forEach((p) => { if (p.category_id === id) p.category_id = null })
  save(db)
}

// ---------- Productos ----------
export async function listPublicProducts() {
  return wait(load().products.filter((p) => p.active).map(publicProduct).sort((a, b) => a.name.localeCompare(b.name)))
}
export async function productAvailability() {
  return wait(Object.fromEntries(load().products.filter((p) => p.active).map((p) => [p.id, Math.max(0, p.stock)])))
}
export async function logStockDemand(productId, kind, wanted) {
  const db = load()
  const p = db.products.find((x) => x.id === productId)
  if (!p) return
  db.stock_demand = db.stock_demand || []
  db.stock_demand.push({ id: db.stock_demand.length + 1, product_id: productId, kind, wanted: wanted || 1, available: Math.max(0, p.stock), created_at: nowIso() })
  save(db)
}
export async function stockDemandSummary(from, to) {
  requireStaff()
  const db = load()
  const map = new Map()
  ;(db.stock_demand || []).filter((d) => new Date(d.created_at) >= from && new Date(d.created_at) < to).forEach((d) => {
    const p = db.products.find((x) => x.id === d.product_id)
    if (!p) return
    const r = map.get(p.id) || { product_id: p.id, name: p.name, stock: p.stock, category: db.categories.find((c) => c.id === p.category_id)?.name || null,
      events: 0, queries: 0, max_wanted: 0, missing_units: 0, last_at: d.created_at }
    r.events++
    if (d.kind === 'consulta') r.queries++
    r.max_wanted = Math.max(r.max_wanted, d.wanted)
    r.missing_units += Math.max(d.wanted - d.available, 1)
    if (d.created_at > r.last_at) r.last_at = d.created_at
    map.set(p.id, r)
  })
  return wait([...map.values()].sort((a, b) => b.events - a.events || b.last_at.localeCompare(a.last_at)))
}
export async function listStockDemand(limit = 100) {
  requireStaff()
  const db = load()
  const rows = [...(db.stock_demand || [])].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit)
  return wait(withProductName(db, rows))
}
export async function listProducts() {
  return wait([...load().products].map((p) => ({ ...p, cost: costOf(p), presentations: [...p.presentations].sort((a, b) => a.quantity - b.quantity || a.sort_order - b.sort_order) }))
    .sort((a, b) => a.name.localeCompare(b.name)))
}
export async function saveProduct(product, presentations = []) {
  requireStaff()
  const db = load()
  const { stock: _ignored, presentations: _pr, cost: _c, purchase_cost, purchase_qty, purchase_name, ...values } = product
  let p
  if (product.id) {
    p = db.products.find((x) => x.id === product.id)
    Object.assign(p, values, { updated_at: nowIso() })
    setCost(db, p, purchase_cost, purchase_qty, purchase_name, 'Edición del producto')
  } else {
    p = {
      description: '', image_url: null, image_path: null, active: true, ...values, price: 0, presentations: [], purchase_cost: null, purchase_qty: 1, purchase_name: '',
      stock: 0, id: nextId(db, 'products'), created_at: nowIso(), updated_at: nowIso(),
    }
    db.products.push(p)
    setCost(db, p, purchase_cost, purchase_qty, purchase_name, 'Alta del producto')
  }
  presentations.forEach((x, i) => {
    const row = { name: x.name.trim(), quantity: Number(x.quantity), active: x.active !== false, sort_order: i }
    const found = x.id && p.presentations.find((y) => y.id === x.id)
    if (found && x._remove) {
      const used = db.orders.some((o) => o.items.some((it) => it.presentation_id === found.id))
      if (used) found.active = false
      else p.presentations = p.presentations.filter((y) => y !== found)
    } else if (found) {
      Object.assign(found, row)
      setPresPrice(db, p, found, Number(x.price))
    } else if (!x._remove) {
      const n = { ...row, id: nextId(db, 'presentations'), price: Number(x.price) }
      p.presentations.push(n)
      db.price_history.push({ id: nextId(db, 'price_history'), product_id: p.id, presentation_id: n.id, presentation_name: n.name, old_price: null, new_price: n.price, changed_at: nowIso(), actor: actor() })
    }
  })
  syncPrice(p)
  const initial = Number(product.stock) || 0
  if (!product.id && initial) applyStockChange(db, p, initial, 'alta', 'Stock inicial')
  save(db)
  return wait(p)
}
export async function deleteProduct(id) {
  requireStaff()
  const db = load()
  const p = db.products.find((x) => x.id === id)
  if (db.stock_movements.some((m) => m.product_id === id && m.type !== 'alta')
    || db.price_history.some((h) => h.product_id === id && h.old_price != null)
    || db.cost_history.some((h) => h.product_id === id && h.old_cost != null)
    || db.orders.some((o) => o.items.some((i) => i.product_id === id))) {
    throw new Error(`"${p.name}" tiene historial (ventas, pedidos o cambios). Para que no se vea en el catálogo, desmarcá "Visible en el catálogo".`)
  }
  db.products = db.products.filter((p) => p.id !== id)
  db.stock_movements = db.stock_movements.filter((m) => m.product_id !== id)
  db.price_history = db.price_history.filter((m) => m.product_id !== id)
  db.cost_history = db.cost_history.filter((m) => m.product_id !== id)
  save(db)
}
export async function uploadImage(file) {
  requireStaff()
  // En demo la imagen se achica y se guarda dentro del navegador
  const dataUrl = await new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const max = 600
      const scale = Math.min(1, max / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * scale)
      c.height = Math.round(img.height * scale)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      resolve(c.toDataURL('image/jpeg', 0.8))
    }
    img.onerror = reject
    img.src = URL.createObjectURL(file)
  })
  return { url: dataUrl, path: null }
}
export async function removeImage() {}

// ---------- Stock ----------
export async function registerMovement(productId, type, quantity, note, presentationId = null) {
  requireStaff()
  quantity = Number(quantity)
  if (!quantity) throw new Error('La cantidad no puede ser 0')
  let delta = type === 'venta' ? -Math.abs(quantity) : type === 'ajuste' ? quantity : Math.abs(quantity)
  const db = load()
  const p = db.products.find((x) => x.id === productId)
  let price, presName
  if (presentationId && (type === 'venta' || type === 'devolucion')) {
    const x = p.presentations.find((y) => y.id === presentationId)
    if (!x) throw new Error('Presentación inexistente')
    delta *= x.quantity
    price = x.price / x.quantity
    presName = `${Math.abs(quantity)} x ${x.name}`
  }
  applyStockChange(db, p, p.stock + delta, type, note, null, price, presName)
  save(db)
  return wait(p)
}
export async function registerPurchase(productId, packs, units, purchaseCost, reprice, note) {
  requireStaff()
  const db = load()
  const p = db.products.find((x) => x.id === productId)
  packs = Number(packs) || 0
  units = Number(units) || 0
  if (packs < 0 || units < 0) throw new Error('Las cantidades no pueden ser negativas')
  const total = packs * (Number(p.purchase_qty) || 1) + units
  const costChanged = purchaseCost != null && Number(purchaseCost) !== Number(p.purchase_cost)
  if (!total && !costChanged) throw new Error('Cargá cuánta mercadería entró')
  if (costChanged) {
    const old = Number(p.purchase_cost)
    setCost(db, p, Number(purchaseCost), p.purchase_qty, p.purchase_name, 'Ingreso de mercadería' + (note ? ': ' + note : ''))
    if (reprice && old > 0) {
      const ratio = Number(purchaseCost) / old
      p.presentations.filter((x) => x.active).forEach((x) => {
        const v = x.price * ratio
        setPresPrice(db, p, x, v >= 100 ? Math.round(v) : Math.round(v * 100) / 100)
      })
      syncPrice(p)
    }
  }
  if (total) {
    const label = packs ? `${packs} x ${p.purchase_name || 'unidad de compra'}${units ? ` + ${units} sueltas` : ''}` : null
    applyStockChange(db, p, p.stock + total, 'ingreso', note, null, null, label)
  }
  save(db)
  return wait(p)
}
function withProductName(db, rows) {
  return rows.map((r) => ({ ...r, products: { name: db.products.find((p) => p.id === r.product_id)?.name } }))
}
export async function listMovements(productId, limit = 200) {
  const db = load()
  const rows = db.stock_movements.filter((m) => !productId || m.product_id === productId)
    .sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, limit)
  return wait(withProductName(db, rows))
}
export async function listCostHistory(productId, limit = 200) {
  const db = load()
  const rows = db.cost_history.filter((m) => !productId || m.product_id === productId)
    .sort((a, b) => b.changed_at.localeCompare(a.changed_at)).slice(0, limit)
  return wait(withProductName(db, rows))
}
export async function listPriceHistory(productId, limit = 200) {
  const db = load()
  const rows = db.price_history.filter((m) => !productId || m.product_id === productId)
    .sort((a, b) => b.changed_at.localeCompare(a.changed_at)).slice(0, limit)
  return wait(withProductName(db, rows))
}

// ---------- Pedidos ----------
export async function createOrder(items, customerName, note) {
  const db = load()
  const used = {}
  const lines = items.map((i) => {
    const p = db.products.find((x) => x.id === i.id && x.active)
    if (!p) return null
    const x = i.presentation_id ? p.presentations.find((y) => y.id === i.presentation_id && y.active) : activePres(p)[0]
    if (!x) throw new Error(`Una presentación de "${p.name}" ya no está disponible. Actualizá el carrito.`)
    used[p.id] = (used[p.id] || 0) + i.quantity * x.quantity
    if (used[p.id] > Math.max(0, p.stock)) throw new Error(`Sin stock suficiente de "${p.name}": ya no quedan tantas unidades. Actualizá el carrito.`)
    return { product_id: p.id, name: p.name, presentation_id: x.id, presentation: x.name, units: x.quantity, price: x.price, quantity: i.quantity, subtotal: x.price * i.quantity }
  }).filter(Boolean)
  if (!lines.length) throw new Error('El carrito está vacío')
  const order = {
    id: nextId(db, 'orders'), customer_name: customerName || '', customer_note: note || '', items: lines,
    total: lines.reduce((s, l) => s + l.subtotal, 0), status: 'pendiente', created_at: nowIso(),
  }
  db.orders.push(order)
  save(db)
  return wait(order)
}
export async function listOrders(status) {
  return wait(load().orders.filter((o) => !status || o.status === status).sort((a, b) => b.created_at.localeCompare(a.created_at)))
}
export async function confirmOrder(id) {
  requireStaff()
  const db = load()
  const o = db.orders.find((x) => x.id === id)
  if (o.status !== 'pendiente') throw new Error('El pedido ya fue ' + o.status)
  const need = {}
  o.items.forEach((it) => { need[it.product_id] = (need[it.product_id] || 0) + it.quantity * (it.units || 1) })
  o.items.forEach((it) => {
    const p = db.products.find((x) => x.id === it.product_id)
    if (p && p.stock < need[p.id]) throw new Error(`No alcanza el stock de "${it.name}" (hay ${p.stock}, el pedido pide ${need[p.id]}). Modificá el pedido o cargá stock antes de confirmar.`)
  })
  o.items.forEach((it) => {
    const p = db.products.find((x) => x.id === it.product_id)
    const u = it.units || 1
    if (p) applyStockChange(db, p, p.stock - it.quantity * u, 'venta', 'Pedido #' + o.id, o.id, it.price / u, it.presentation ? `${it.quantity} x ${it.presentation}` : null)
  })
  o.status = 'confirmado'
  o.resolved_at = nowIso()
  save(db)
  return wait(o)
}
export async function updateOrderItems(id, items, note) {
  requireStaff()
  const db = load()
  const o = db.orders.find((x) => x.id === id)
  if (o.status !== 'pendiente') throw new Error('Solo se pueden modificar pedidos pendientes')
  const lines = items.filter((i) => i.quantity > 0).map((i) => {
    const old = o.items.find((x) => x.product_id === i.product_id && (x.presentation_id ?? null) === (i.presentation_id ?? null))
    if (old) return { ...old, quantity: i.quantity, subtotal: old.price * i.quantity }
    const p = db.products.find((x) => x.id === i.product_id)
    const x = i.presentation_id ? p.presentations.find((y) => y.id === i.presentation_id) : activePres(p)[0]
    return { product_id: p.id, name: p.name, presentation_id: x.id, presentation: x.name, units: x.quantity, price: x.price, quantity: i.quantity, subtotal: x.price * i.quantity }
  })
  if (!lines.length) throw new Error('El pedido tiene que tener al menos un producto (si no compró nada, cancelalo)')
  o.original_items = o.original_items || o.items
  o.original_total = o.original_total ?? o.total
  o.items = lines
  o.total = lines.reduce((s, l) => s + l.subtotal, 0)
  o.edited_at = nowIso()
  o.edit_note = note || ''
  save(db)
  return wait(o)
}
export async function cancelOrder(id) {
  requireStaff()
  const db = load()
  const o = db.orders.find((x) => x.id === id)
  o.status = 'cancelado'
  o.resolved_at = nowIso()
  save(db)
  return wait(o)
}

// ---------- Estadísticas ----------
function periodKey(iso, bucket) {
  const d = new Date(iso)
  const pad = (n) => String(n).padStart(2, '0')
  const y = d.getFullYear()
  if (bucket === 'year') return String(y)
  if (bucket === 'month') return `${y}-${pad(d.getMonth() + 1)}`
  if (bucket === 'hour') return `${y}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:00`
  return `${y}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
function salesIn(db, from, to) {
  return db.stock_movements.filter((m) => (m.type === 'venta' || m.type === 'devolucion') && new Date(m.created_at) >= from && new Date(m.created_at) < to)
}
export async function salesByPeriod(from, to, bucket) {
  requireStaff()
  const map = new Map()
  salesIn(load(), from, to).forEach((m) => {
    const k = periodKey(m.created_at, bucket)
    const r = map.get(k) || { period: k, units: 0, revenue: 0, cost: 0, revenue_costed: 0 }
    r.units += -m.quantity
    r.revenue += -m.quantity * (m.unit_price || 0)
    if (m.unit_cost != null) { r.cost += -m.quantity * m.unit_cost; r.revenue_costed += -m.quantity * (m.unit_price || 0) }
    map.set(k, r)
  })
  return wait([...map.values()].sort((a, b) => a.period.localeCompare(b.period)))
}
export async function productRanking(from, to) {
  requireStaff()
  const db = load()
  const sales = salesIn(db, from, to)
  const rows = db.products.filter((p) => p.active).map((p) => {
    const ms = sales.filter((m) => m.product_id === p.id)
    return {
      product_id: p.id, name: p.name, stock: p.stock,
      category: db.categories.find((c) => c.id === p.category_id)?.name || null,
      units: ms.reduce((s, m) => s - m.quantity, 0),
      revenue: ms.reduce((s, m) => s - m.quantity * (m.unit_price || 0), 0),
      cost: ms.reduce((s, m) => s - m.quantity * (m.unit_cost ?? 0), 0),
      revenue_costed: ms.reduce((s, m) => s - (m.unit_cost == null ? 0 : m.quantity * (m.unit_price || 0)), 0),
    }
  })
  return wait(rows.sort((a, b) => b.units - a.units || a.name.localeCompare(b.name)))
}

// ---------- Backup ----------
const r2 = (n) => (n == null ? null : Math.round(n * 100) / 100)
export async function exportBackup() {
  requireStaff()
  const db = load()
  const catName = (id) => db.categories.find((c) => c.id === id)?.name ?? null
  return wait({
    formato: 'hey-cotillon-backup', version: 1, generado: nowIso(), demo: true,
    configuracion: db.settings,
    categorias: db.categories,
    productos: db.products.map(({ presentations, ...p }) => {
      const cost = costOf(p)
      return {
        ...p, cost, categoria: catName(p.category_id),
        presentaciones: (presentations || []).map((x) => ({
          ...x,
          costo: cost == null ? null : r2(cost * x.quantity),
          ganancia: cost == null ? null : r2(x.price - cost * x.quantity),
          margen_pct: cost == null || !x.price ? null : r2((x.price - cost * x.quantity) / x.price * 100),
          recargo_pct: !cost ? null : r2((x.price / (cost * x.quantity) - 1) * 100),
        })),
      }
    }),
    movimientos_stock: db.stock_movements,
    historial_precios: db.price_history,
    historial_costos: db.cost_history,
    pedidos: db.orders,
    demanda_sin_stock: db.stock_demand,
    usuarios: db.profiles.map((u) => ({ email: u.email, permiso: u.role, creado: u.created_at })),
    autorizados_sin_cuenta: [],
  })
}
export async function backupStatus() {
  return wait({ active: false, demo: true })
}
export async function newBackupKey() {
  throw new Error('La copia automática a Google Drive funciona solo con la base real (Supabase), no en el modo demo.')
}
export async function disableBackupKey() {}

export function resetDemo() {
  localStorage.removeItem(KEY)
}
