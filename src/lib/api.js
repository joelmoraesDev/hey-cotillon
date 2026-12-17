// Capa de datos. Si hay credenciales de Supabase usa la base real;
// si no, funciona en "modo demo" guardando todo en el navegador.
import { createClient } from '@supabase/supabase-js'
import * as demo from './demo.js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const isDemo = !url || !key
export const supabaseConfig = { url, key }
const sb = isDemo ? null : createClient(url, key)

const PUBLIC_PRODUCT_COLS = 'id, category_id, name, description, price, image_url, active, product_presentations(id, name, quantity, price, active, sort_order)'

// Las presentaciones vienen anidadas: se ordenan de la más chica a la más grande
const sortPres = (list) => [...(list || [])].sort((a, b) => a.quantity - b.quantity || a.sort_order - b.sort_order || a.id - b.id)
const withPresentations = (rows, onlyActive) => rows.map(({ product_presentations, ...p }) => ({
  ...p, presentations: sortPres(product_presentations).filter((x) => !onlyActive || x.active),
}))

function check({ data, error }) {
  if (error) throw new Error(error.message)
  return data
}

const real = {
  // ---------- Sesión ----------
  async getSession() {
    const { data } = await sb.auth.getSession()
    return data.session
  },
  onAuthChange(cb) {
    const { data } = sb.auth.onAuthStateChange((_e, session) => cb(session))
    return () => data.subscription.unsubscribe()
  },
  async signIn(email, password) {
    check(await sb.auth.signInWithPassword({ email, password }))
  },
  async signOut() {
    await sb.auth.signOut()
  },
  async getMyProfile(userId) {
    return check(await sb.from('profiles').select('*').eq('id', userId).maybeSingle())
  },
  async listProfiles() {
    return check(await sb.from('profiles').select('*').order('created_at'))
  },
  async setRole(id, role) {
    check(await sb.from('profiles').update({ role }).eq('id', id))
  },
  async signUp(email, password) {
    const data = check(await sb.auth.signUp({ email, password }))
    return { needsConfirmation: !data.session }
  },
  async updateMyEmail(email) {
    check(await sb.auth.updateUser({ email }))
    return { needsConfirmation: true }
  },
  async updateMyPassword(password) {
    check(await sb.auth.updateUser({ password }))
  },
  async listInvites() {
    return check(await sb.from('staff_invites').select('*').order('created_at'))
  },
  async saveInvite(email, role) {
    check(await sb.from('staff_invites').upsert({ email: email.trim().toLowerCase(), role }))
  },
  async deleteInvite(email) {
    check(await sb.from('staff_invites').delete().eq('email', email))
  },

  // ---------- Configuración ----------
  async getSettings() {
    return check(await sb.from('settings').select('*').eq('id', 1).single())
  },
  async saveSettings(values) {
    check(await sb.from('settings').update({ ...values, updated_at: new Date().toISOString() }).eq('id', 1))
  },

  // ---------- Categorías ----------
  async listCategories() {
    return check(await sb.from('categories').select('*').order('sort_order').order('name'))
  },
  async saveCategory(cat) {
    const { id, ...values } = cat
    if (id) check(await sb.from('categories').update(values).eq('id', id))
    else check(await sb.from('categories').insert(values))
  },
  async deleteCategory(id) {
    check(await sb.from('categories').delete().eq('id', id))
  },

  // ---------- Productos ----------
  async listPublicProducts() {
    return withPresentations(check(await sb.from('products').select(PUBLIC_PRODUCT_COLS).eq('active', true).order('name')), true)
  },
  async productAvailability() {
    const rows = check(await sb.rpc('product_availability'))
    return Object.fromEntries(rows.map((r) => [r.product_id, r.available]))
  },
  async logStockDemand(productId, kind, wanted) {
    await sb.rpc('log_stock_demand', { p_product_id: productId, p_kind: kind, p_wanted: wanted })
  },
  async stockDemandSummary(from, to) {
    return check(await sb.rpc('stock_demand_summary', { p_from: from.toISOString(), p_to: to.toISOString() }))
  },
  async listStockDemand(limit = 100) {
    return check(await sb.from('stock_demand').select('*, products(name)').order('created_at', { ascending: false }).limit(limit))
  },
  async listProducts() {
    return withPresentations(check(await sb.from('products').select('*, product_presentations(*)').order('name')), false)
  },
  // presentations: [{ id?, name, quantity, price, active, _remove? }]
  async saveProduct(product, presentations = []) {
    const { id, presentations: _p, cost: _c, ...values } = product
    let saved
    if (id) {
      // El stock no se toca desde acá: se cambia con movimientos para que quede registrado
      delete values.stock
      saved = check(await sb.from('products').update(values).eq('id', id).select().single())
    } else {
      saved = check(await sb.from('products').insert(values).select().single())
    }
    for (const [i, x] of presentations.entries()) {
      const row = { name: x.name.trim(), quantity: Number(x.quantity), price: Number(x.price), active: x.active !== false, sort_order: i }
      if (x.id && x._remove) {
        // Si ya se pidió, la base no deja borrarla: se oculta
        const { error } = await sb.from('product_presentations').delete().eq('id', x.id)
        if (error) check(await sb.from('product_presentations').update({ active: false }).eq('id', x.id))
      } else if (x.id) {
        check(await sb.from('product_presentations').update(row).eq('id', x.id))
      } else if (!x._remove) {
        check(await sb.from('product_presentations').insert({ ...row, product_id: saved.id }))
      }
    }
    return saved
  },
  async deleteProduct(id) {
    check(await sb.from('products').delete().eq('id', id))
  },
  async uploadImage(file) {
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase()
    const path = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`
    check(await sb.storage.from('productos').upload(path, file, { contentType: file.type, upsert: false }))
    const { data } = sb.storage.from('productos').getPublicUrl(path)
    return { url: data.publicUrl, path }
  },
  async removeImage(path) {
    if (path) await sb.storage.from('productos').remove([path])
  },

  // ---------- Stock y trazabilidad ----------
  async registerMovement(productId, type, quantity, note, presentationId = null) {
    return check(await sb.rpc('register_movement', {
      p_product_id: productId, p_type: type, p_quantity: quantity, p_note: note || '', p_presentation_id: presentationId,
    }))
  },
  // Ingreso de mercadería: packs = unidades de compra (cajas), units = sueltas. purchaseCost = costo nuevo de la unidad de compra (o null)
  async registerPurchase(productId, packs, units, purchaseCost, reprice, note) {
    return check(await sb.rpc('register_purchase', {
      p_product_id: productId, p_packs: packs || 0, p_units: units || 0,
      p_purchase_cost: purchaseCost ?? null, p_reprice: !!reprice, p_note: note || '',
    }))
  },
  async listCostHistory(productId, limit = 200) {
    let q = sb.from('cost_history').select('*, products(name)').order('changed_at', { ascending: false }).limit(limit)
    if (productId) q = q.eq('product_id', productId)
    return check(await q)
  },
  async listMovements(productId, limit = 200) {
    let q = sb.from('stock_movements').select('*, products(name)').order('created_at', { ascending: false }).limit(limit)
    if (productId) q = q.eq('product_id', productId)
    return check(await q)
  },
  async listPriceHistory(productId, limit = 200) {
    let q = sb.from('price_history').select('*, products(name)').order('changed_at', { ascending: false }).limit(limit)
    if (productId) q = q.eq('product_id', productId)
    return check(await q)
  },

  // ---------- Pedidos ----------
  async createOrder(items, customerName, note) {
    return check(await sb.rpc('create_order', {
      p_items: items.map((i) => ({ product_id: i.id, presentation_id: i.presentation_id ?? null, quantity: i.quantity })),
      p_customer_name: customerName || '',
      p_note: note || '',
    }))
  },
  async listOrders(status) {
    let q = sb.from('orders').select('*').order('created_at', { ascending: false }).limit(200)
    if (status) q = q.eq('status', status)
    return check(await q)
  },
  async confirmOrder(id) {
    return check(await sb.rpc('confirm_order', { p_order_id: id }))
  },
  async updateOrderItems(id, items, note) {
    return check(await sb.rpc('update_order_items', {
      p_order_id: id, p_items: items.map((i) => ({ product_id: i.product_id, presentation_id: i.presentation_id ?? null, quantity: i.quantity })), p_note: note || '',
    }))
  },
  async cancelOrder(id) {
    return check(await sb.rpc('cancel_order', { p_order_id: id }))
  },

  // ---------- Backup ----------
  async exportBackup() {
    return check(await sb.rpc('export_backup'))
  },
  async backupStatus() {
    return check(await sb.rpc('backup_status'))
  },
  async newBackupKey() {
    return check(await sb.rpc('new_backup_key'))
  },
  async disableBackupKey() {
    check(await sb.rpc('disable_backup_key'))
  },

  // ---------- Estadísticas ----------
  async salesByPeriod(from, to, bucket) {
    return check(await sb.rpc('sales_by_period', { p_from: from.toISOString(), p_to: to.toISOString(), p_bucket: bucket }))
  },
  async productRanking(from, to) {
    return check(await sb.rpc('product_ranking', { p_from: from.toISOString(), p_to: to.toISOString() }))
  },
}

export const api = isDemo ? demo : real
