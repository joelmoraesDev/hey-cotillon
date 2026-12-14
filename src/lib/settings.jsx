import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api } from './api.js'

const SettingsContext = createContext(null)
const DEFAULTS = { store_name: 'Hey Cotillón!', whatsapp_number: '', welcome_message: '' }

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(DEFAULTS)
  const [loaded, setLoaded] = useState(false)
  const reload = useCallback(() => api.getSettings().then((s) => {
    setSettings(s || DEFAULTS)
    setLoaded(true)
    if (s?.store_name) document.title = s.store_name
  }).catch(() => {}), [])
  useEffect(() => { reload() }, [reload])
  return <SettingsContext.Provider value={{ settings, loaded, reload }}>{children}</SettingsContext.Provider>
}

export const useSettings = () => useContext(SettingsContext)
