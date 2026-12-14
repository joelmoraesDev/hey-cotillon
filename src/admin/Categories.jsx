import { useEffect, useState } from 'react'
import { api } from '../lib/api.js'

export default function Categories() {
  const [cats, setCats] = useState(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const load = () => api.listCategories().then(setCats).catch((e) => setError(e.message))
  useEffect(() => { load() }, [])

  async function run(fn) {
    setError('')
    try { await fn(); await load() } catch (e) { setError(e.message.includes('duplicate') ? 'Ya existe una categoría con ese nombre' : e.message) }
  }
  const add = (e) => {
    e.preventDefault()
    if (!name.trim()) return
    run(async () => { await api.saveCategory({ name: name.trim(), sort_order: (cats?.length || 0) + 1 }); setName('') })
  }
  const rename = (c) => {
    const n = prompt('Nuevo nombre', c.name)
    if (n && n.trim() && n.trim() !== c.name) run(() => api.saveCategory({ id: c.id, name: n.trim() }))
  }
  const move = (i, dir) => {
    const a = cats[i], b = cats[i + dir]
    if (!b) return
    run(async () => {
      await api.saveCategory({ id: a.id, sort_order: i + dir + 1 })
      await api.saveCategory({ id: b.id, sort_order: i + 1 })
    })
  }
  const remove = (c) => confirm(`¿Eliminar la categoría "${c.name}"? Los productos quedan sin categoría.`) && run(() => api.deleteCategory(c.id))

  return (
    <>
      <div className="page-head"><h1>Categorías y grupos</h1></div>
      <form className="toolbar" onSubmit={add}>
        <input placeholder="Nueva categoría (ej: Globos)" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        <button className="btn primary">Agregar</button>
      </form>
      {error && <p className="error">{error}</p>}
      {!cats ? <p className="muted">Cargando…</p> : (
        <ul className="card cat-list">
          {cats.map((c, i) => (
            <li key={c.id}>
              <span className="grow">{c.name} {!c.active && <span className="tag">Oculta</span>}</span>
              <button className="icon-btn" title="Subir" onClick={() => move(i, -1)} disabled={i === 0}>↑</button>
              <button className="icon-btn" title="Bajar" onClick={() => move(i, 1)} disabled={i === cats.length - 1}>↓</button>
              <button className="btn small ghost" onClick={() => rename(c)}>Renombrar</button>
              <button className="btn small ghost" onClick={() => run(() => api.saveCategory({ id: c.id, active: !c.active }))}>{c.active ? 'Ocultar' : 'Mostrar'}</button>
              <button className="btn small ghost danger" onClick={() => remove(c)}>Eliminar</button>
            </li>
          ))}
          {cats.length === 0 && <li className="muted">Todavía no hay categorías.</li>}
        </ul>
      )}
    </>
  )
}
