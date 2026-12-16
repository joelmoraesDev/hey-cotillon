import { useEffect, useState } from 'react'
import { api } from '../lib/api.js'
import { CostsTable, MovementsTable, PricesTable } from './ProductHistory.jsx'

export default function History() {
  const [tab, setTab] = useState('stock')
  const [data, setData] = useState({ tab: null, rows: [] })
  useEffect(() => {
    let alive = true
    ;(tab === 'stock' ? api.listMovements(null, 300) : tab === 'price' ? api.listPriceHistory(null, 300) : api.listCostHistory(null, 300))
      .then((rows) => alive && setData({ tab, rows }))
    return () => { alive = false }
  }, [tab])
  const ready = data.tab === tab
  return (
    <>
      <div className="page-head"><h1>Historial de cambios</h1></div>
      <p className="muted small">Trazabilidad de todos los productos: cada cambio de stock, de precio y de costo queda registrado con fecha. Se muestran los últimos 300.</p>
      <div className="chips">
        <button className={tab === 'stock' ? 'chip active' : 'chip'} onClick={() => setTab('stock')}>Movimientos de stock</button>
        <button className={tab === 'price' ? 'chip active' : 'chip'} onClick={() => setTab('price')}>Cambios de precio</button>
        <button className={tab === 'cost' ? 'chip active' : 'chip'} onClick={() => setTab('cost')}>Cambios de costo</button>
      </div>
      {!ready ? <p className="muted">Cargando…</p> : tab === 'stock' ? <MovementsTable rows={data.rows} showProduct />
        : tab === 'price' ? <PricesTable rows={data.rows} showProduct /> : <CostsTable rows={data.rows} showProduct />}
    </>
  )
}
