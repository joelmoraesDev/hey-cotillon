import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { api, isDemo } from '../lib/api.js'
import { useAuth } from '../lib/auth.jsx'

export default function Login() {
  const { session, isStaff, loading } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState('login') // login | signup
  const [info, setInfo] = useState('')

  if (!loading && session && isStaff) return <Navigate to="/admin" replace />

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setInfo('')
    try {
      if (mode === 'signup') {
        if (password.length < 8) throw new Error('La contraseña tiene que tener al menos 8 caracteres')
        const r = await api.signUp(email, password)
        if (r.needsConfirmation) setInfo('¡Cuenta creada! Te mandamos un email para confirmarla. Después volvé acá e ingresá.')
      } else {
        await api.signIn(email, password)
      }
    } catch (err) {
      setError(err.message === 'Invalid login credentials' ? 'Email o contraseña incorrectos' : err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card center-box login" onSubmit={submit}>
      <h2>{mode === 'signup' ? 'Crear cuenta' : 'Acceso del dueño'}</h2>
      {mode === 'signup' && <p className="small muted">Solo para personas que el dueño autorizó en Configuración. Usá el mismo email que te autorizó.</p>}
      {session && !isStaff && !loading && (
        <p className="error">Tu usuario no tiene permiso para el panel. Pedile al dueño que te lo habilite.</p>
      )}
      <label>Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></label>
      <label>Contraseña<input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} /></label>
      {isDemo && <p className="small muted">Modo demo: la contraseña es "demo".</p>}
      {error && <p className="error">{error}</p>}
      {info && <p className="notice small">{info}</p>}
      <button className="btn primary" disabled={busy}>{busy ? 'Un momento…' : mode === 'signup' ? 'Crear cuenta' : 'Ingresar'}</button>
      {!isDemo && !session && (
        <button type="button" className="link-btn-inline" style={{ alignSelf: 'center' }} onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setError(''); setInfo('') }}>
          {mode === 'login' ? '¿Te dieron permiso y no tenés cuenta? Crear cuenta' : 'Ya tengo cuenta: ingresar'}
        </button>
      )}
      {session && <button type="button" className="btn ghost" onClick={() => api.signOut()}>Cerrar sesión</button>}
    </form>
  )
}
