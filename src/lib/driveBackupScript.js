// Código de Google Apps Script para la copia semanal a Google Drive.
// Se genera desde Configuración con los datos de esta tienda y una clave nueva,
// y se pega en https://script.google.com con la cuenta de Google donde se quieren las copias.

export const DRIVE_FOLDER_NAME = 'Backups Hey Cotillón'
export const KEEP_WEEKS = 8

export function driveBackupScript({ supabaseUrl, anonKey, backupKey }) {
  return `/**
 * Copia de seguridad semanal de la tienda a Google Drive.
 * Generado desde el panel de la tienda (Configuración > Copia automática a Google Drive).
 *
 * Primera vez: elegí la función "instalar" arriba y tocá "Ejecutar". Google te pide permiso una sola vez.
 * Después corre solo todos los lunes de madrugada. Para probar una copia en el momento: ejecutá "hacerBackup".
 */
const CONFIG = {
  SUPABASE_URL: ${JSON.stringify(supabaseUrl)},
  SUPABASE_ANON_KEY: ${JSON.stringify(anonKey)},
  BACKUP_KEY: ${JSON.stringify(backupKey)},
  CARPETA: ${JSON.stringify(DRIVE_FOLDER_NAME)},
  SEMANAS_A_GUARDAR: ${KEEP_WEEKS},
  ZONA_HORARIA: 'America/Argentina/Buenos_Aires',
}

function instalar() {
  ScriptApp.getProjectTriggers()
    .filter(function (t) { return t.getHandlerFunction() === 'hacerBackup' })
    .forEach(function (t) { ScriptApp.deleteTrigger(t) })
  ScriptApp.newTrigger('hacerBackup').timeBased()
    .onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(3).inTimezone(CONFIG.ZONA_HORARIA).create()
  hacerBackup()
  Logger.log('Listo: la copia corre sola todos los lunes a las 3 AM.')
}

function hacerBackup() {
  var cuenta = ''
  try { cuenta = Session.getEffectiveUser().getEmail() } catch (e) { /* sin email: no pasa nada */ }

  var res = UrlFetchApp.fetch(CONFIG.SUPABASE_URL + '/rest/v1/rpc/export_backup_auto', {
    method: 'post',
    contentType: 'application/json',
    headers: { apikey: CONFIG.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + CONFIG.SUPABASE_ANON_KEY },
    payload: JSON.stringify({ p_key: CONFIG.BACKUP_KEY, p_account: cuenta }),
    muteHttpExceptions: true,
  })
  if (res.getResponseCode() !== 200) {
    throw new Error('La tienda no entregó los datos (' + res.getResponseCode() + '): ' + res.getContentText())
  }
  var datos = JSON.parse(res.getContentText())

  var raiz = carpeta_(DriveApp.getRootFolder(), CONFIG.CARPETA)
  var fecha = Utilities.formatDate(new Date(), CONFIG.ZONA_HORARIA, 'yyyy-MM-dd')
  // Si ya hay una copia de hoy (se ejecutó dos veces), se reemplaza
  var previas = raiz.getFoldersByName(fecha)
  while (previas.hasNext()) previas.next().setTrashed(true)
  var semana = raiz.createFolder(fecha)

  semana.createFile(Utilities.newBlob(JSON.stringify(datos, null, 2), 'application/json', 'datos-' + fecha + '.json'))

  var imagenes = semana.createFolder('imagenes')
  var conImagen = (datos.productos || []).filter(function (p) { return p.image_url })
  var errores = []
  for (var i = 0; i < conImagen.length; i += 20) {
    var lote = conImagen.slice(i, i + 20)
    var respuestas = UrlFetchApp.fetchAll(lote.map(function (p) { return { url: p.image_url, muteHttpExceptions: true } }))
    respuestas.forEach(function (r, k) {
      var p = lote[k]
      if (r.getResponseCode() !== 200) { errores.push(p.id + ' ' + p.name + ': ' + r.getResponseCode()); return }
      imagenes.createFile(r.getBlob().setName(nombreImagen_(p)))
    })
  }
  if (errores.length) {
    semana.createFile('imagenes-que-no-se-pudieron-bajar.txt', errores.join('\\n'))
  }

  borrarViejas_(raiz)
  Logger.log('Copia ' + fecha + ' guardada: ' + (datos.productos || []).length + ' productos, ' + (conImagen.length - errores.length) + ' imágenes.')
}

// Deja las últimas N semanas; las más viejas van a la papelera de Drive (se vacía sola a los 30 días)
function borrarViejas_(raiz) {
  var semanas = []
  var it = raiz.getFolders()
  while (it.hasNext()) {
    var f = it.next()
    if (/^\\d{4}-\\d{2}-\\d{2}$/.test(f.getName())) semanas.push(f)
  }
  semanas.sort(function (a, b) { return b.getName().localeCompare(a.getName()) })
  semanas.slice(CONFIG.SEMANAS_A_GUARDAR).forEach(function (f) { f.setTrashed(true) })
}

function carpeta_(padre, nombre) {
  var it = padre.getFoldersByName(nombre)
  return it.hasNext() ? it.next() : padre.createFolder(nombre)
}

function nombreImagen_(p) {
  var origen = p.image_path || p.image_url.split('?')[0]
  var ext = (origen.split('.').pop() || 'jpg').toLowerCase()
  if (!/^[a-z0-9]{2,5}$/.test(ext)) ext = 'jpg'
  var nombre = String(p.name || '').normalize('NFD').replace(/[\\u0300-\\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase().slice(0, 60)
  return p.id + '-' + (nombre || 'producto') + '.' + ext
}
`
}
