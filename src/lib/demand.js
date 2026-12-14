import { api } from './api.js'

// Registra que un cliente quiso más de lo que hay (sin datos personales).
// Para no inflar los números, cada producto cuenta una vez por visita y tipo.
export function logDemand(productId, kind, wanted = 1) {
  const key = `demanda-${kind}-${productId}`
  try {
    if (sessionStorage.getItem(key)) return
    sessionStorage.setItem(key, '1')
  } catch { /* sin sessionStorage: se registra igual */ }
  api.logStockDemand(productId, kind, wanted).catch(() => {})
}
