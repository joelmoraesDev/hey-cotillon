import { useEffect, useState } from 'react'
import { api, isDemo } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'
import { useSettings } from '../lib/settings.jsx'
import { normalizeWhatsApp } from '../lib/format.js'
import Backup from './Backup.jsx'

const ROLES = { cliente: 'Sin permiso', staff: 'Puede cargar productos y stock', admin: 'Dueño (todo)' }

function MyAccount() {
  const { profile } = useAuth()
  const [email, setEmail] = useState(profile?.email || '')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState('')
  useEffect(() => setEmail(profile?.email || ''), [profile])

  async function saveEmail(e) {
    e.preventDefault()
    setMsg('')
    try {
      const r = await api.updateMyEmail(email.trim())
      setMsg(r.needsConfirmation
        ? 'Te mandamos un email de confirmación a la dirección nueva (y a la actual). El cambio se aplica cuando lo confirmes.'
        : 'Email actualizado ✓')
    } catch (err) { setMsg(err.message) }
  }
  async function savePassword(e) {
    e.preventDefault()
    setMsg('')
    if (password.length < 8) { setMsg('La contraseña tiene que tener al menos 8 caracteres'); return }
    try { await api.updateMyPassword(password); setPassword(''); setMsg('Contraseña actualizada ✓') } catch (err) { setMsg(err.message) }
  }

  return (
    <>
      <h2>Mi cuenta</h2>
      <div className="card form">
        <form className="toolbar" style={{ alignItems: "flex-end" }} onSubmit={saveEmail}>
          <label className="grow">Mi email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          <button className="btn" disabled={!email || email === profile?.email}>Cambiar email</button>
        </form>
        <form className="toolbar" style={{ alignItems: "flex-end" }} onSubmit={savePassword}>
          <label className="grow">Nueva contraseña<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" placeholder="Mínimo 8 caracteres" /></label>
          <button className="btn" disabled={!password}>Cambiar contraseña</button>
        </form>
        {isDemo && <p className="small muted" style={{ margin: 0 }}>En el modo demo la contraseña siempre es "demo".</p>}
        {msg && <p className="small">{msg}</p>}
      </div>
    </>
  )
}

export default function Settings() {
  const { settings, reload } = useSettings()
  const { session } = useAuth()
  const [form, setForm] = useState(settings)
  const [msg, setMsg] = useState('')
  const [profiles, setProfiles] = useState([])
  useEffect(() => setForm(settings), [settings])
  const [invites, setInvites] = useState([])
  const [newEmail, setNewEmail] = useState('')
  const [newRole, setNewRole] = useState('staff')
  const [userMsg, setUserMsg] = useState('')
  const loadProfiles = () => Promise.all([api.listProfiles(), api.listInvites()]).then(([p, i]) => { setProfiles(p); setInvites(i) })

  async function addPerson(e) {
    e.preventDefault()
    setUserMsg('')
    const email = newEmail.trim().toLowerCase()
    try {
      const existing = profiles.find((p) => (p.email || '').toLowerCase() === email)
      if (existing) {
        if (existing.id === session?.user?.id) throw new Error('Ese sos vos 🙂')
        await api.setRole(existing.id, newRole)
        setUserMsg(`Listo: ${email} ahora tiene permiso.`)
      } else {
        await api.saveInvite(email, newRole)
        setUserMsg(isDemo ? `Listo: ${email} agregado.` : `Listo: ${email} quedó autorizado. Pedile que cree su cuenta en /login.`)
      }
      setNewEmail('')
      await loadProfiles()
    } catch (err) { setUserMsg(err.message) }
  }
  useEffect(() => { loadProfiles() }, [])

  async function save(e) {
    e.preventDefault()
    setMsg('')
    try {
      await api.saveSettings({ store_name: form.store_name, whatsapp_number: normalizeWhatsApp(form.whatsapp_number), welcome_message: form.welcome_message })
      await reload()
      setMsg('Guardado ✓')
    } catch (err) { setMsg(err.message) }
  }

  return (
    <>
      <div className="page-head"><h1>Configuración</h1></div>
      <form className="card form" onSubmit={save}>
        <label>Nombre de la tienda<input required value={form.store_name} onChange={(e) => setForm({ ...form, store_name: e.target.value })} /></label>
        <label>WhatsApp que recibe los pedidos
          <input required inputMode="tel" placeholder="5491112345678" value={form.whatsapp_number} onChange={(e) => setForm({ ...form, whatsapp_number: e.target.value })} />
        </label>
        <p className="small muted">Se puede escribir como se usa en Argentina (ej: 341 123-4567 o 0341 15 123-4567); se guarda solo en el formato de WhatsApp (5493411234567).</p>
        <label>Mensaje de bienvenida del catálogo<input value={form.welcome_message} onChange={(e) => setForm({ ...form, welcome_message: e.target.value })} /></label>
        <div className="actions"><span className="muted">{msg}</span><button className="btn primary">Guardar</button></div>
      </form>

      <MyAccount />

      <Backup />

      <h2>Usuarios y permisos</h2>
      <div className="card form">
        <p className="small muted" style={{ margin: 0 }}>
          Cambiá el permiso de cada persona con la lista. Tu propio permiso no se puede cambiar, para que no te quedes sin acceso.
        </p>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Email</th><th>Permiso</th></tr></thead>
            <tbody>
              {profiles.map((p) => (
                <tr key={p.id}>
                  <td>{p.email} {p.id === session?.user?.id && <span className="tag">Vos</span>}</td>
                  <td>
                    <select value={p.role} disabled={p.id === session?.user?.id}
                      onChange={(e) => api.setRole(p.id, e.target.value).then(loadProfiles).catch((err) => setUserMsg(err.message))}>
                      {Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {invites.length > 0 && (
          <>
            <h3 style={{ margin: '8px 0 0' }}>Autorizados que todavía no crearon su cuenta</h3>
            <ul className="cat-list" style={{ padding: 0 }}>
              {invites.map((i) => (
                <li key={i.email}>
                  <span className="grow">{i.email} · {ROLES[i.role]}</span>
                  <button className="btn small ghost danger" onClick={() => api.deleteInvite(i.email).then(loadProfiles)}>Quitar</button>
                </li>
              ))}
            </ul>
          </>
        )}
        <form className="toolbar" onSubmit={addPerson}>
          <input type="email" required placeholder="Email de la persona" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} />
          <select value={newRole} onChange={(e) => setNewRole(e.target.value)}>
            <option value="staff">{ROLES.staff}</option>
            <option value="admin">{ROLES.admin}</option>
          </select>
          <button className="btn primary">Dar permiso</button>
        </form>
        <p className="small muted" style={{ margin: 0 }}>
          {isDemo
            ? 'En el modo demo la persona se agrega directo a la lista.'
            : 'Si ya tiene cuenta, el permiso se aplica al instante. Si no, queda autorizada: cuando entre a /login → "Crear cuenta" con ese email, recibe el permiso automáticamente.'}
        </p>
        {userMsg && <p className="small">{userMsg}</p>}
      </div>
    </>
  )
}
