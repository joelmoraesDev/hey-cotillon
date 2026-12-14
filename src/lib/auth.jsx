import { createContext, useContext, useEffect, useState } from 'react'
import { api } from './api.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, session: null, profile: null })

  useEffect(() => {
    let alive = true
    const load = async (session) => {
      let profile = null
      if (session) {
        try { profile = await api.getMyProfile(session.user.id) } catch { profile = null }
      }
      if (alive) setState({ loading: false, session, profile })
    }
    api.getSession().then(load)
    const unsubscribe = api.onAuthChange((session) => load(session))
    return () => { alive = false; unsubscribe() }
  }, [])

  const role = state.profile?.role
  const value = { ...state, isStaff: role === 'staff' || role === 'admin', isAdmin: role === 'admin' }
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)
