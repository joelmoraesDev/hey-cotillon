import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api.js'
import { activePresentations, formatMoney, formatPct, formatUnits, marginPct, markupPct, priceFromMarkup, unitCost } from '../lib/format.js'
import Modal from './Modal.jsx'
import ProductHistory from './ProductHistory.jsx'

const EMPTY = {
  name: '', description: '', category_id: '', stock: '', active: true, image_url: null, image_path: null,
  purchase_name: '', purchase_qty: '1', purchase_cost: '',
}
const fmt1 = (n) => (n == null || !Number.isFinite(n) ? '' : String(Math.round(n * 10) / 10))
const num = (v) => (v === '' || v == null ? null : Number(v))

// Una fila por presentación de venta: el recargo y el precio se calculan uno a partir del otro
function PresentationsEditor({ rows, setRows, cost }) {
  const setRow = (i, field, value) => setRows(rows.map((r, k) => {
    if (k !== i) return r
    const n = { ...r, [field]: value }
    const c = cost != null ? cost * (Number(n.quantity) || 1) : null
    if (field === 'price') n.markup = c > 0 && value !== '' ? fmt1(markupPct(value, c)) : ''
    if ((field === 'markup' || field === 'quantity') && c > 0 && n.markup !== '') n.price = String(priceFromMarkup(c, n.markup))
    return n
  }))
  const visible = rows.map((r, i) => [r, i]).filter(([r]) => !r._remove)
  return (
    <>
      <table className="pres-table">
        <thead><tr><th>Presentación</th><th>Unidades</th><th>Recargo %</th><th>Precio ($)</th><th>Ganancia</th><th></th></tr></thead>
        <tbody>
          {visible.map(([r, i]) => {
            const c = cost != null ? cost * (Number(r.quantity) || 1) : null
            const gain = c != null && r.price !== '' ? Number(r.price) - c : null
            return (
              <tr key={r.id || 'n' + i} className={r.active === false ? 'hidden-row' : ''}>
                <td className="w-name"><input required value={r.name} onChange={(e) => setRow(i, 'name', e.target.value)} placeholder="Ej: Pack x20" maxLength={40} aria-label="Nombre de la presentación" /></td>
                <td data-label="Unidades"><input className="w-num" required type="number" min="1" step="1" value={r.quantity} onChange={(e) => setRow(i, 'quantity', e.target.value)} aria-label="Unidades que descuenta" /></td>
                <td data-label="Recargo %"><input className="w-num" type="number" step="0.1" value={r.markup} disabled={!(cost > 0)} onChange={(e) => setRow(i, 'markup', e.target.value)} placeholder={cost > 0 ? '' : 'Cargá el costo'} aria-label="Recargo" /></td>
                <td data-label="Precio ($)"><input className="w-num" required type="number" min="0" step="0.01" value={r.price} onChange={(e) => setRow(i, 'price', e.target.value)} aria-label="Precio de venta" /></td>
                <td data-label="Ganancia" className="gain">
                  {gain == null ? <span className="muted">—</span> : (
                    <span className={gain >= 0 ? 'gain-ok' : 'gain-bad'}>{formatMoney(gain)} · {formatPct(marginPct(r.price, c))}</span>
                  )}
                </td>
                <td>
                  {r.id
                    ? <button type="button" className="btn small ghost" onClick={() => setRow(i, 'active', r.active === false)} title="Ocultar o mostrar en el catálogo">{r.active === false ? 'Mostrar' : 'Ocultar'}</button>
                    : <button type="button" className="icon-btn" aria-label="Quitar presentación" onClick={() => setRow(i, '_remove', true)}>✕</button>}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <button type="button" className="btn small" onClick={() => setRows([...rows, { name: '', quantity: '', price: '', markup: '', active: true }])}>+ Agregar presentación</button>
      <p className="small muted">Todas las presentaciones descuentan del mismo stock: un "Pack x20" descuenta 20 unidades. Ganancia = precio − costo, y el % es el margen sobre el precio de venta.</p>
    </>
  )
}

function ProductForm({ product, categories, onClose, onSaved }) {
  const [form, setForm] = useState(product ? {
    ...product, category_id: product.category_id ?? '',
    purchase_name: product.purchase_name || '', purchase_qty: String(product.purchase_qty || 1), purchase_cost: product.purchase_cost ?? '',
  } : EMPTY)
  const initialCost = product ? unitCost(product) : null
  const [rows, setRows] = useState(() => (product?.presentations?.length
    ? product.presentations.map((x) => ({
      id: x.id, name: x.name, quantity: String(x.quantity), price: String(x.price), active: x.active,
      markup: initialCost > 0 ? fmt1(markupPct(x.price, initialCost * x.quantity)) : '',
    }))
    : [{ name: 'Unidad', quantity: '1', price: product ? String(product.price) : '', markup: '', active: true }]))
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(product?.image_url || null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const cost = unitCost(form)

  // Si cambia el costo, las presentaciones con recargo cargado recalculan su precio
  function setCostField(k, value) {
    const next = { ...form, [k]: value }
    setForm(next)
    const c = unitCost(next)
    if (c > 0) setRows(rows.map((r) => (r.markup !== '' && !r._remove ? { ...r, price: String(priceFromMarkup(c * (Number(r.quantity) || 1), r.markup)) } : r)))
  }

  function pickFile(e) {
    const f = e.target.files?.[0]
    if (!f) return
    if (f.size > 5 * 1024 * 1024) { setError('La imagen pesa más de 5 MB'); return }
    setFile(f)
    setPreview(URL.createObjectURL(f))
  }

  async function submit(e) {
    e.preventDefault()
    const live = rows.filter((r) => !r._remove)
    if (!live.some((r) => r.active !== false)) { setError('El producto tiene que tener al menos una presentación visible'); return }
    if (live.some((r) => !(parseInt(r.quantity, 10) >= 1))) { setError('Cada presentación tiene que descontar al menos 1 unidad'); return }
    setBusy(true)
    setError('')
    try {
      let { image_url, image_path } = form
      const oldPath = product?.image_path
      if (file) ({ url: image_url, path: image_path } = await api.uploadImage(file))
      else if (!preview) { image_url = null; image_path = null }
      const first = [...live].filter((r) => r.active !== false).sort((a, b) => a.quantity - b.quantity)[0]
      const payload = {
        name: form.name.trim(), description: form.description.trim(),
        category_id: form.category_id ? Number(form.category_id) : null,
        active: form.active, image_url, image_path, price: Number(first.price),
        purchase_name: form.purchase_name.trim(), purchase_qty: parseInt(form.purchase_qty, 10) || 1,
        purchase_cost: num(form.purchase_cost),
      }
      if (product) payload.id = product.id
      else payload.stock = parseInt(form.stock, 10) || 0
      await api.saveProduct(payload, rows.map((r) => ({ ...r, quantity: parseInt(r.quantity, 10) || 1 })))
      if (oldPath && oldPath !== image_path) api.removeImage(oldPath)
      onSaved()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={product ? 'Editar producto' : 'Nuevo producto'} onClose={onClose} wide>
      <form className="form" onSubmit={submit}>
        <div className="image-picker">
          <div className="product-img small-img">{preview ? <img src={preview} alt="" /> : <span>📷</span>}</div>
          <div className="stack">
            <label className="btn">{preview ? 'Cambiar imagen' : 'Subir imagen'}
              <input type="file" accept="image/*" hidden onChange={pickFile} />
            </label>
            {preview && <button type="button" className="btn ghost small" onClick={() => { setFile(null); setPreview(null) }}>Quitar imagen</button>}
          </div>
        </div>
        <label>Nombre<input required value={form.name} onChange={set('name')} maxLength={120} /></label>
        <label>Descripción<textarea rows={2} value={form.description} onChange={set('description')} /></label>
        <div className="row">
          <label>Categoría
            <select value={form.category_id} onChange={set('category_id')}>
              <option value="">Sin categoría</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          {!product && <label>Stock inicial (unidades)<input type="number" step="1" value={form.stock} onChange={set('stock')} /></label>}
        </div>

        <h3 className="section-title">💲 Compra y costo</h3>
        <div className="row">
          <label>Se compra por<input value={form.purchase_name} onChange={(e) => setCostField('purchase_name', e.target.value)} placeholder="Ej: Caja x1.000" maxLength={40} /></label>
          <label>Unidades que trae<input type="number" min="1" step="1" value={form.purchase_qty} onChange={(e) => setCostField('purchase_qty', e.target.value)} /></label>
          <label>Costo de compra ($)<input type="number" min="0" step="0.01" value={form.purchase_cost} onChange={(e) => setCostField('purchase_cost', e.target.value)} placeholder="Lo que paga al proveedor" /></label>
        </div>
        <p className="small cost-hint">
          {cost != null
            ? <>Costo por unidad: <b>{formatMoney(cost)}</b>{Number(form.purchase_qty) > 1 && <> ({formatMoney(form.purchase_cost)} ÷ {formatUnits(form.purchase_qty)})</>}. El stock se cuenta en unidades.</>
            : 'Sin costo cargado: cargalo para ver el recargo y la ganancia. También se puede actualizar en cada ingreso de mercadería.'}
        </p>

        <h3 className="section-title">🏷️ Presentaciones de venta</h3>
        <PresentationsEditor rows={rows} setRows={setRows} cost={cost} />

        {product && <p className="small muted">El stock se cambia desde la sección Stock, así queda registrado cada movimiento. Los cambios de precio y de costo quedan guardados en el historial.</p>}
        <label className="check"><input type="checkbox" checked={form.active} onChange={set('active')} /> Visible en el catálogo</label>
        {error && <p className="error">{error}</p>}
        <div className="actions">
          <button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  )
}

// Precios de cada presentación con su margen, para la tabla
function PriceCell({ p }) {
  const cost = unitCost(p)
  return (
    <div className="cell-lines">
      {activePresentations(p).map((x) => {
        const m = cost != null ? marginPct(x.price, cost * x.quantity) : null
        return (
          <span key={x.id}>
            {activePresentations(p).length > 1 || x.quantity > 1 ? <span className="muted">{x.name}: </span> : null}
            <b>{formatMoney(x.price)}</b>
            {m != null && <span className={m >= 0 ? 'small gain-ok' : 'small gain-bad'}> · {formatPct(m)}</span>}
          </span>
        )
      })}
    </div>
  )
}

export default function Products() {
  const [products, setProducts] = useState(null)
  const [categories, setCategories] = useState([])
  const [editing, setEditing] = useState(null) // null | 'new' | product
  const [history, setHistory] = useState(null)
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')

  const load = () => Promise.all([api.listProducts(), api.listCategories()])
    .then(([p, c]) => { setProducts(p); setCategories(c) })
    .catch((e) => setError(e.message))
  useEffect(() => { load() }, [])

  const catName = (id) => categories.find((c) => c.id === id)?.name || '—'
  const visible = useMemo(() => (products || []).filter((p) =>
    (filter === 'all' || String(p.category_id ?? 'none') === filter) &&
    p.name.toLowerCase().includes(search.trim().toLowerCase())), [products, filter, search])

  async function remove(p) {
    if (!confirm(`¿Eliminar "${p.name}"? Solo se puede si todavía no tiene ventas, pedidos ni cambios. Si no, desmarcá "Visible en el catálogo" para ocultarlo.`)) return
    try { await api.deleteProduct(p.id); if (p.image_path) api.removeImage(p.image_path); load() } catch (e) { setError(e.message) }
  }

  return (
    <>
      <div className="page-head">
        <h1>Productos</h1>
        <button className="btn primary" onClick={() => setEditing('new')}>+ Nuevo producto</button>
      </div>
      <div className="toolbar">
        <input type="search" placeholder="Buscar…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">Todas las categorías</option>
          {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          <option value="none">Sin categoría</option>
        </select>
      </div>
      {error && <p className="error">{error}</p>}
      {!products ? <p className="muted">Cargando…</p> : (
        <div className="table-wrap">
          <table className="table stack-mobile">
            <thead><tr><th></th><th>Producto</th><th>Categoría</th><th className="num">Costo u.</th><th>Precio · margen</th><th className="num">Stock (u.)</th><th>Estado</th><th></th></tr></thead>
            <tbody>
              {visible.map((p) => (
                <tr key={p.id}>
                  <td className="m-thumb"><div className="thumb">{p.image_url ? <img src={p.image_url} alt="" /> : '📷'}</div></td>
                  <td className="m-title">{p.name}{p.purchase_name && p.purchase_qty > 1 && <div className="small muted">Compra: {p.purchase_name}</div>}</td>
                  <td data-label="Categoría">{catName(p.category_id)}</td>
                  <td className="num" data-label="Costo por unidad">{unitCost(p) == null ? <span className="muted">—</span> : formatMoney(unitCost(p))}</td>
                  <td className="m-full" data-label="Precio · margen"><PriceCell p={p} /></td>
                  <td className={p.stock <= 0 ? 'num danger' : p.stock < 5 ? 'num warn' : 'num'} data-label="Stock (u.)">{formatUnits(p.stock)}</td>
                  <td data-label="Estado">{p.active ? <span className="tag ok">Visible</span> : <span className="tag">Oculto</span>}</td>
                  <td className="row-actions m-full">
                    <button className="btn small" onClick={() => setEditing(p)}>Editar</button>
                    <button className="btn small ghost" onClick={() => setHistory(p)}>Historial</button>
                    <button className="btn small ghost danger" onClick={() => remove(p)}>Eliminar</button>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && <tr><td colSpan={8} className="muted">No hay productos.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {editing && (
        <ProductForm product={editing === 'new' ? null : editing} categories={categories}
          onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load() }} />
      )}
      {history && <ProductHistory product={history} onClose={() => setHistory(null)} />}
    </>
  )
}
