// Capa de datos. Si hay credenciales de Supabase usa la base real;
// si no, funciona en "modo demo" guardando todo en el navegador.
import { createClient } from '@supabase/supabase-js'
import * as demo from './demo.js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const isDemo = !url || !key
const sb = isDemo ? null : createClient(url, key)

const PUBLIC_PRODUCT_COLS = 'id, category_id, name, description, price, image_url, active'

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
    return check(await sb.from('products').select(PUBLIC_PRODUCT_COLS).eq('active', true).order('name'))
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
    return check(await sb.from('products').select('*').order('name'))
  },
  async saveProduct(product) {
    const { id, ...values } = product
    if (id) {
      // El stock no se toca desde acá: se cambia con movimientos para que quede registrado
      delete values.stock
      return check(await sb.from('products').update(values).eq('id', id).select().single())
    }
    return check(await sb.from('products').insert(values).select().single())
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
  async registerMovement(productId, type, quantity, note) {
    return check(await sb.rpc('register_movement', {
      p_product_id: productId, p_type: type, p_quantity: quantity, p_note: note || '',
    }))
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
      p_items: items.map((i) => ({ product_id: i.id, quantity: i.quantity })),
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
      p_order_id: id, p_items: items.map((i) => ({ product_id: i.product_id, quantity: i.quantity })), p_note: note || '',
    }))
  },
  async cancelOrder(id) {
    return check(await sb.rpc('cancel_order', { p_order_id: id }))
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
