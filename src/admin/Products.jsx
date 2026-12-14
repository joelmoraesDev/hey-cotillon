import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api.js'
import { formatMoney } from '../lib/format.js'
import Modal from './Modal.jsx'
import ProductHistory from './ProductHistory.jsx'

const EMPTY = { name: '', description: '', category_id: '', price: '', stock: '', active: true, image_url: null, image_path: null }

function ProductForm({ product, categories, onClose, onSaved }) {
  const [form, setForm] = useState(product ? { ...product, category_id: product.category_id ?? '' } : EMPTY)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(product?.image_url || null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })

  function pickFile(e) {
    const f = e.target.files?.[0]
    if (!f) return
    if (f.size > 5 * 1024 * 1024) { setError('La imagen pesa más de 5 MB'); return }
    setFile(f)
    setPreview(URL.createObjectURL(f))
  }

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      let { image_url, image_path } = form
      const oldPath = product?.image_path
      if (file) ({ url: image_url, path: image_path } = await api.uploadImage(file))
      else if (!preview) { image_url = null; image_path = null }
      const payload = {
        name: form.name.trim(), description: form.description.trim(),
        category_id: form.category_id ? Number(form.category_id) : null,
        price: Number(form.price), active: form.active, image_url, image_path,
      }
      if (product) payload.id = product.id
      else payload.stock = parseInt(form.stock, 10) || 0
      await api.saveProduct(payload)
      if (oldPath && oldPath !== image_path) api.removeImage(oldPath)
      onSaved()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal title={product ? 'Editar producto' : 'Nuevo producto'} onClose={onClose}>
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
          <label>Precio ($)<input required type="number" min="0" step="0.01" value={form.price} onChange={set('price')} /></label>
          {!product && <label>Stock inicial<input type="number" step="1" value={form.stock} onChange={set('stock')} /></label>}
        </div>
        {product && <p className="small muted">El stock se cambia desde la sección Stock, así queda registrado cada movimiento. Si cambiás el precio, queda guardado en el historial.</p>}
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
          <table className="table">
            <thead><tr><th></th><th>Producto</th><th>Categoría</th><th className="num">Precio</th><th className="num">Stock</th><th>Estado</th><th></th></tr></thead>
            <tbody>
              {visible.map((p) => (
                <tr key={p.id}>
                  <td><div className="thumb">{p.image_url ? <img src={p.image_url} alt="" /> : '📷'}</div></td>
                  <td>{p.name}</td>
                  <td>{catName(p.category_id)}</td>
                  <td className="num">{formatMoney(p.price)}</td>
                  <td className={p.stock <= 0 ? 'num danger' : p.stock < 5 ? 'num warn' : 'num'}>{p.stock}</td>
                  <td>{p.active ? <span className="tag ok">Visible</span> : <span className="tag">Oculto</span>}</td>
                  <td className="row-actions">
                    <button className="btn small" onClick={() => setEditing(p)}>Editar</button>
                    <button className="btn small ghost" onClick={() => setHistory(p)}>Historial</button>
                    <button className="btn small ghost danger" onClick={() => remove(p)}>Eliminar</button>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && <tr><td colSpan={7} className="muted">No hay productos.</td></tr>}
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
