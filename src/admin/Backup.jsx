import { useEffect, useState } from 'react'
import { api, isDemo, supabaseConfig } from '../lib/api.js'
import { formatDateTime } from '../lib/format.js'
import { DRIVE_FOLDER_NAME, KEEP_WEEKS, driveBackupScript } from '../lib/driveBackupScript.js'
import Modal from './Modal.jsx'

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function downloadJson(data, filename) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

function DriveSetup({ code, onClose }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try { await navigator.clipboard.writeText(code); setCopied(true) } catch { setCopied(false) }
  }
  return (
    <Modal title="Activar la copia en Google Drive" onClose={onClose} wide>
      <ol className="steps">
        <li>
          Abrí <a href="https://script.google.com/create" target="_blank" rel="noreferrer">script.google.com/create</a> con
          la <b>cuenta de Google donde querés guardar las copias</b> (si tenés varias cuentas, fijate arriba a la derecha cuál está elegida).
        </li>
        <li>Borrá lo que aparece escrito, pegá este código y guardá (ícono del disquete).</li>
      </ol>
      <textarea className="code" readOnly rows={8} value={code} onFocus={(e) => e.target.select()} />
      <div className="actions">
        <span className="muted small">{copied ? 'Código copiado ✓' : 'Este código tiene una clave: no lo compartas.'}</span>
        <button className="btn primary" onClick={copy}>Copiar código</button>
      </div>
      <ol className="steps" start={3}>
        <li>
          Arriba, en la lista de funciones, elegí <b>instalar</b> y tocá <b>Ejecutar</b>. Google pide permiso una sola vez:
          <i> Revisar permisos</i> → elegí tu cuenta → <i>Configuración avanzada</i> → <i>Ir a … (no seguro)</i> → <i>Permitir</i>.
          El aviso aparece porque el script es tuyo y no está publicado por Google; es normal.
        </li>
        <li>
          Listo: en tu Drive aparece la carpeta <b>{DRIVE_FOLDER_NAME}</b> con una primera copia (una subcarpeta con la fecha,
          con los datos y las imágenes). Después se hace sola <b>todos los lunes a las 3 AM</b> y se guardan las últimas {KEEP_WEEKS} semanas.
        </li>
      </ol>
      <p className="small muted">Este código se muestra una sola vez. Si lo perdés, generá uno nuevo desde Configuración.</p>
    </Modal>
  )
}

export default function Backup() {
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [code, setCode] = useState('')
  const loadStatus = () => api.backupStatus()
    .then((s) => setStatus({ ...s, stale: !!s.last_auto_backup_at && Date.now() - new Date(s.last_auto_backup_at) > 8 * 86400000 })).catch((err) => setMsg(err.message))
  useEffect(() => { loadStatus() }, [])

  async function download() {
    setMsg('')
    setBusy('download')
    try {
      const data = await api.exportBackup()
      downloadJson(data, `backup-hey-cotillon-${today()}.json`)
      setMsg(`Backup descargado ✓ (${data.productos.length} productos, ${data.pedidos.length} pedidos)`)
    } catch (err) { setMsg(err.message) } finally { setBusy('') }
  }

  async function connect() {
    setMsg('')
    if (status?.active && !window.confirm('La cuenta de Drive conectada ahora va a dejar de recibir copias. ¿Seguimos?')) return
    setBusy('connect')
    try {
      const backupKey = await api.newBackupKey()
      setCode(driveBackupScript({ supabaseUrl: supabaseConfig.url, anonKey: supabaseConfig.key, backupKey }))
      await loadStatus()
    } catch (err) { setMsg(err.message) } finally { setBusy('') }
  }

  async function disable() {
    if (!window.confirm('¿Desactivar la copia automática? El script de Google Drive deja de poder leer los datos.')) return
    setMsg('')
    try { await api.disableBackupKey(); await loadStatus(); setMsg('Copia automática desactivada') } catch (err) { setMsg(err.message) }
  }

  return (
    <>
      <h2>Copias de seguridad</h2>
      <div className="card form">
        <div className="toolbar" style={{ alignItems: 'center' }}>
          <p className="grow small" style={{ margin: 0 }}>
            Baja en un solo archivo todos los datos: productos con presentaciones, costos, precios y márgenes, categorías, stock
            y sus movimientos, historial de precios y costos, pedidos y configuración. No incluye las imágenes (esas van en la copia de Drive).
          </p>
          <button className="btn primary" onClick={download} disabled={!!busy}>{busy === 'download' ? 'Preparando…' : '⬇️ Descargar backup'}</button>
        </div>

        <h3 style={{ margin: '8px 0 0' }}>Copia automática a Google Drive</h3>
        {isDemo ? (
          <p className="small muted" style={{ margin: 0 }}>Funciona solo con la base real (Supabase), no en el modo demo.</p>
        ) : status && (
          <>
            <p className="small" style={{ margin: 0 }}>
              {!status.active && 'Sin activar. Cada semana guarda los datos y las imágenes en una carpeta de Google Drive.'}
              {status.active && status.last_auto_backup_at && <>✅ Activa en <b>{status.drive_account || 'una cuenta de Google'}</b> · última copia: {formatDateTime(status.last_auto_backup_at)}</>}
              {status.active && !status.last_auto_backup_at && <>⏳ Código generado el {formatDateTime(status.key_created_at)}: falta pegarlo en Google y ejecutar "instalar".</>}
            </p>
            {status.active && status.stale && (
              <p className="small" style={{ margin: 0 }}>⚠️ Hace más de una semana que no llega una copia. Revisá el script en Google o conectá la cuenta de nuevo.</p>
            )}
            <div className="toolbar">
              <button className="btn" onClick={connect} disabled={!!busy}>
                {status.active ? 'Conectar otra cuenta de Drive' : 'Activar en Google Drive'}
              </button>
              {status.active && <button className="btn ghost danger" onClick={disable}>Desactivar</button>}
            </div>
            <p className="small muted" style={{ margin: 0 }}>
              Las copias van al Drive de la cuenta que la activa. Para pasarlas a otra cuenta (por ejemplo, al ceder la tienda),
              tocá <i>Conectar otra cuenta de Drive</i> y seguí los pasos con la cuenta nueva: la anterior deja de recibir copias al instante.
            </p>
          </>
        )}
        {msg && <p className="small">{msg}</p>}
      </div>
      {code && <DriveSetup code={code} onClose={() => setCode('')} />}
    </>
  )
}
