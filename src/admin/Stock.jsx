import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api.js'
import { activePresentations, formatMoney, formatPct, formatUnits, MOVEMENT_LABELS } from '../lib/format.js'
import Modal from './Modal.jsx'
import ProductHistory from './ProductHistory.jsx'

function MovementForm({ product, initialType, onClose, onSaved }) {
  const pres = activePresentations(product)
  const packQty = Number(product.purchase_qty) || 1
  const packName = product.purchase_name || 'unidad de compra'
  const [type, setType] = useState(initialType)
  const [quantity, setQuantity] = useState('1')
  const [presId, setPresId] = useState(String(pres[0]?.id ?? ''))
  const [packs, setPacks] = useState(packQty > 1 ? '1' : '0')
  const [loose, setLoose] = useState(packQty > 1 ? '0' : '1')
  const [purchaseCost, setPurchaseCost] = useState(product.purchase_cost ?? '')
  const [reprice, setReprice] = useState(true)
  const [newStock, setNewStock] = useState(String(product.stock))
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const qty = parseInt(quantity, 10) || 0
  const selPres = pres.find((x) => String(x.id) === presId)
  const byPres = (type === 'venta' || type === 'devolucion') && selPres
  const purchaseUnits = (parseInt(packs, 10) || 0) * packQty + (parseInt(loose, 10) || 0)
  const delta = type === 'ajuste' ? (parseInt(newStock, 10) || 0) - product.stock
    : type === 'ingreso' ? purchaseUnits
      : (type === 'venta' ? -1 : 1) * qty * (byPres ? selPres.quantity : 1)
  const result = product.stock + delta

  const oldPc = product.purchase_cost == null ? null : Number(product.purchase_cost)
  const newPc = purchaseCost === '' ? null : Number(purchaseCost)
  const costChanged = type === 'ingreso' && newPc != null && newPc !== oldPc
  const ratio = costChanged && oldPc > 0 ? newPc / oldPc : null
  const newCostUnit = newPc != null ? newPc / packQty : null
  const roundPrice = (v) => (v >= 100 ? Math.round(v) : Math.round(v * 100) / 100)

  async function submit(e) {
    e.preventDefault()
    if (!delta && !costChanged) { setError(type === 'ingreso' ? 'Cargá cuánta mercadería entró' : 'No hay cambio de stock'); return }
    setBusy(true)
    setError('')
    try {
      if (type === 'ingreso') {
        await api.registerPurchase(product.id, parseInt(packs, 10) || 0, parseInt(loose, 10) || 0, costChanged ? newPc : null, ratio != null && reprice, note)
      } else {
        await api.registerMovement(product.id, type, type === 'ajuste' ? delta : qty, note, byPres ? selPres.id : null)
      }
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
        {type === 'ajuste' && (
          <label>Stock real contado (unidades)<input type="number" step="1" value={newStock} onChange={(e) => setNewStock(e.target.value)} autoFocus /></label>
        )}
        {(type === 'venta' || type === 'devolucion') && (
          <div className="row">
            {(pres.length > 1 || pres[0]?.quantity > 1) && (
              <label>Presentación
                <select value={presId} onChange={(e) => setPresId(e.target.value)}>
                  {pres.map((x) => <option key={x.id} value={x.id}>{x.name} ({formatMoney(x.price)})</option>)}
                </select>
              </label>
            )}
            <label>Cantidad<input type="number" min="1" step="1" value={quantity} onChange={(e) => setQuantity(e.target.value)} autoFocus /></label>
          </div>
        )}
        {type === 'ingreso' && (
          <>
            <div className="row">
              {packQty > 1 && <label>{packName}{packName.includes(formatUnits(packQty)) ? '' : ` (x${formatUnits(packQty)})`}<input type="number" min="0" step="1" value={packs} onChange={(e) => setPacks(e.target.value)} autoFocus /></label>}
              <label>{packQty > 1 ? 'Unidades sueltas' : 'Cantidad'}<input type="number" min="0" step="1" value={loose} onChange={(e) => setLoose(e.target.value)} autoFocus={packQty === 1} /></label>
              <label>Costo de {packQty > 1 ? packName : 'cada unidad'} ($)
                <input type="number" min="0" step="0.01" value={purchaseCost} onChange={(e) => setPurchaseCost(e.target.value)} placeholder="Opcional" />
              </label>
            </div>
            {newCostUnit != null && <p className="small muted">Costo por unidad: <b>{formatMoney(newCostUnit)}</b>{oldPc != null && costChanged && <> (antes {formatMoney(oldPc / packQty)}, {newPc >= oldPc ? '+' : ''}{formatPct((newPc / oldPc - 1) * 100)})</>}</p>}
            {costChanged && ratio != null && (
              <div className="cost-hint small radio-list">
                <b>El costo cambió. ¿Qué hacemos con los precios de venta?</b>
                <label><input type="radio" checked={reprice} onChange={() => setReprice(true)} />
                  <span>Mantener el recargo (los precios suben igual que el costo):
                    <ul className="mini-list">{pres.map((x) => <li key={x.id}>{x.name}: {formatMoney(x.price)} → <b>{formatMoney(roundPrice(x.price * ratio))}</b></li>)}</ul>
                  </span>
                </label>
                <label><input type="radio" checked={!reprice} onChange={() => setReprice(false)} />
                  <span>No tocar los precios (cambia la ganancia)</span>
                </label>
              </div>
            )}
            {costChanged && ratio == null && <p className="small cost-hint">Primer costo cargado para este producto. Los precios no cambian: después podés definir el recargo en Productos.</p>}
          </>
        )}
        <label>Nota (opcional)<input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ej: venta en mostrador, proveedor X" /></label>
        <p className="summary">Stock actual <b>{formatUnits(product.stock)}</b> → queda en <b className={result < 0 ? 'danger' : ''}>{formatUnits(result)}</b> unidades</p>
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
        <div className="kpi"><span>Unidades en stock</span><strong>{formatUnits(totalUnits)}</strong></div>
        <div className="kpi"><span>Sin stock</span><strong className={outOfStock ? 'danger' : ''}>{outOfStock}</strong></div>
      </div>
      <div className="toolbar">
        <input type="search" placeholder="Buscar…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <label className="check"><input type="checkbox" checked={onlyLow} onChange={(e) => setOnlyLow(e.target.checked)} /> Solo stock bajo (menos de 5)</label>
      </div>
      {!products ? <p className="muted">Cargando…</p> : (
        <div className="table-wrap">
          <table className="table stack-mobile">
            <thead><tr><th>Producto</th><th>Categoría</th><th className="num">Stock</th><th></th></tr></thead>
            <tbody>
              {visible.map((p) => (
                <tr key={p.id}>
                  <td className="m-title">{p.name}</td>
                  <td data-label="Categoría">{categories.find((c) => c.id === p.category_id)?.name || '—'}</td>
                  <td className={p.stock <= 0 ? 'num danger big' : p.stock < 5 ? 'num warn big' : 'num big'} data-label="Stock (unidades)">
                    {formatUnits(p.stock)}
                    {p.purchase_qty > 1 && p.stock > 0 && <div className="small muted">≈ {formatUnits(Math.floor((p.stock / p.purchase_qty) * 10) / 10)} {p.purchase_name || 'u. de compra'}</div>}
                  </td>
                  <td className="row-actions m-full">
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
