import { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import { useRouter } from 'next/router'
import { auth, AuthResponse } from '@/lib/api'

interface User {
  user_id: string
  email: string
  tier: string
}

interface AuthContextValue {
  user: User | null
  token: string | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  signup: (email: string, password: string) => Promise<void>
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  useEffect(() => {
    const stored = localStorage.getItem('token')
    if (stored) {
      setToken(stored)
      auth.me()
        .then(u => setUser(u))
        .catch((err: unknown) => {
          // Only clear the token if the server explicitly rejected it (401/403).
          // On network errors (API not ready, Docker starting up) keep the token
          // so a refresh doesn't log the user out.
          const msg = err instanceof Error ? err.message : ''
          if (msg.includes('401') || msg.includes('403') || msg.includes('Not authenticated')) {
            localStorage.removeItem('token')
            setToken(null)
          }
        })
        .finally(() => setLoading(false))
    } else {
      setLoading(false)
    }
  }, [])

  function _save(res: AuthResponse) {
    localStorage.setItem('token', res.token)
    setToken(res.token)
    setUser({ user_id: res.user_id, email: res.email, tier: res.tier })
  }

  async function login(email: string, password: string) {
    const res = await auth.login(email, password)
    _save(res)
    router.push('/dashboard')
  }

  async function signup(email: string, password: string) {
    const res = await auth.signup(email, password)
    _save(res)
    router.push('/dashboard')
  }

  function logout() {
    localStorage.removeItem('token')
    setToken(null)
    setUser(null)
    router.push('/')
  }

  return (
    <AuthContext.Provider value={{ user, token, loading, login, signup, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}

export function useRequireAuth() {
  const { user, loading } = useAuth()
  const router = useRouter()
  useEffect(() => {
    if (!loading && !user) router.push('/login')
  }, [user, loading, router])
  return { user, loading }
}
