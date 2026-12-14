import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api.js'
import { MOVEMENT_LABELS } from '../lib/format.js'
import Modal from './Modal.jsx'
import ProductHistory from './ProductHistory.jsx'

function MovementForm({ product, initialType, onClose, onSaved }) {
  const [type, setType] = useState(initialType)
  const [quantity, setQuantity] = useState('1')
  const [newStock, setNewStock] = useState(String(product.stock))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const qty = parseInt(quantity, 10) || 0
  const delta = type === 'ajuste' ? (parseInt(newStock, 10) || 0) - product.stock : type === 'venta' ? -qty : qty
  const result = product.stock + delta

  async function submit(e) {
    e.preventDefault()
    if (!delta) { setError('No hay cambio de stock'); return }
    setBusy(true)
    setError('')
    try {
      await api.registerMovement(product.id, type, type === 'ajuste' ? delta : qty, note)
      onSaved()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }

  return (
    <Modal title={`Stock: ${product.name}`} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>Tipo de movimiento
          <select value={type} onChange={(e) => setType(e.target.value)}>
            <option value="venta">Venta (resta y cuenta en estadísticas)</option>
            <option value="ingreso">Ingreso de mercadería (suma)</option>
            <option value="devolucion">Devolución de cliente (suma stock y resta de ventas)</option>
            <option value="ajuste">Ajuste / corrección de inventario</option>
          </select>
        </label>
        {type === 'ajuste' ? (
          <label>Stock real contado<input type="number" step="1" value={newStock} onChange={(e) => setNewStock(e.target.value)} autoFocus /></label>
        ) : (
          <label>Cantidad<input type="number" min="1" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} autoFocus /></label>
        )}
        <label>Nota (opcional)<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej: venta en mostrador, proveedor X" /></label>
        <p className="summary">Stock actual <b>{product.stock}</b> → queda en <b className={result < 0 ? 'danger' : ''}>{result}</b></p>
        {result < 0 && <p className="error small">No puede quedar negativo: solo hay {product.stock}.</p>}
        {error && <p className="error">{error}</p>}
        <div className="actions">
          <button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>
          <button className="btn primary" disabled={busy || result < 0}>{busy ? 'Guardando…' : `Registrar ${MOVEMENT_LABELS[type].toLowerCase()}`}</button>
        </div>
      </form>
    </Modal>
  )
}

export default function Stock() {
  const [products, setProducts] = useState(null)
  const [categories, setCategories] = useState([])
  const [moving, setMoving] = useState(null)
  const [history, setHistory] = useState(null)
  const [search, setSearch] = useState('')
  const [onlyLow, setOnlyLow] = useState(false)

  const load = () => Promise.all([api.listProducts(), api.listCategories()]).then(([p, c]) => { setProducts(p); setCategories(c) })
  useEffect(() => { load() }, [])

  const visible = useMemo(() => (products || []).filter((p) =>
    p.name.toLowerCase().includes(search.trim().toLowerCase()) && (!onlyLow || p.stock < 5)), [products, search, onlyLow])
  const totalUnits = (products || []).reduce((s, p) => s + p.stock, 0)
  const outOfStock = (products || []).filter((p) => p.stock <= 0).length

  return (
    <>
      <div className="page-head"><h1>Stock</h1></div>
      <div className="kpis">
        <div className="kpi"><span>Productos</span><strong>{products?.length ?? '…'}</strong></div>
        <div className="kpi"><span>Unidades en stock</span><strong>{totalUnits}</strong></div>
        <div className="kpi"><span>Sin stock</span><strong className={outOfStock ? 'danger' : ''}>{outOfStock}</strong></div>
      </div>
      <div className="toolbar">
        <input type="search" placeholder="Buscar…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <label className="check"><input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} /> Solo stock bajo (menos de 5)</label>
      </div>
      {!products ? <p className="muted">Cargando…</p> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Producto</th><th>Categoría</th><th className="num">Stock</th><th></th></tr></thead>
            <tbody>
              {visible.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td>{categories.find((c) => c.id === p.category_id)?.name || '—'}</td>
                  <td className={p.stock <= 0 ? 'num danger big' : p.stock < 5 ? 'num warn big' : 'num big'}>{p.stock}</td>
                  <td className="row-actions">
                    <button className="btn small primary" onClick={() => setMoving({ product: p, type: 'venta' })}>− Venta</button>
                    <button className="btn small" onClick={() => setMoving({ product: p, type: 'ingreso' })}>+ Ingreso</button>
                    <button className="btn small ghost" onClick={() => setMoving({ product: p, type: 'ajuste' })}>Ajustar</button>
                    <button className="btn small ghost" onClick={() => setHistory(p)}>Historial</button>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && <tr><td colSpan={4} className="muted">No hay productos.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {moving && <MovementForm product={moving.product} initialType={moving.type} onClose={() => setMoving(null)} onSaved={() => { setMoving(null); load() }} />}
      {history && <ProductHistory product={history} onClose={() => setHistory(null)} />}
    </>
  )
}
