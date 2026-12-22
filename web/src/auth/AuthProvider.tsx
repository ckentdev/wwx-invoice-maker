import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api, getToken, setToken } from '@/lib/api'
import { applyBrand, type Brand } from '@/lib/brand'
import { setDefaultTheme, type Theme } from '@/lib/theme'

export interface AccountTheme {
  brand: Brand
  custom_color: string | null
  mode: Theme
}

export interface User {
  id: number
  name: string
  email: string
  theme: AccountTheme
}

interface AuthResponse {
  token: string
  user: User
}

interface AuthState {
  user: User | null
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  register: (name: string, email: string, password: string, passwordConfirmation: string) => Promise<void>
  loginWithGoogleCode: (code: string) => Promise<void>
  logout: () => Promise<void>
  /** Reload the profile (e.g. after appearance settings change). */
  refresh: () => Promise<void>
}

const DEFAULT_THEME: AccountTheme = { brand: 'violet', custom_color: null, mode: 'system' }

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const [hasToken, setHasToken] = useState(() => Boolean(getToken()))

  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => api.get<{ data: User }>('/me').then((r) => r.data),
    enabled: hasToken,
    retry: false,
  })

  const user = hasToken ? (me.data ?? null) : null
  const theme = user?.theme ?? DEFAULT_THEME

  useEffect(() => {
    applyBrand({ brand: theme.brand, custom_color: theme.custom_color })
    setDefaultTheme(theme.mode)
  }, [theme.brand, theme.custom_color, theme.mode])

  const clear = useCallback(() => {
    setToken(null)
    setHasToken(false)
    queryClient.clear()
  }, [queryClient])

  useEffect(() => {
    window.addEventListener('invoice-maker:unauthenticated', clear)
    return () => window.removeEventListener('invoice-maker:unauthenticated', clear)
  }, [clear])

  const accept = useCallback(
    (response: AuthResponse) => {
      setToken(response.token)
      queryClient.setQueryData(['me'], response.user)
      setHasToken(true)
    },
    [queryClient],
  )

  const refresh = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['me'] })
  }, [queryClient])

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading: hasToken && me.isPending,
      login: async (email, password) => accept(await api.post<AuthResponse>('/auth/login', { email, password, device_name: 'web' })),
      register: async (name, email, password, passwordConfirmation) =>
        accept(await api.post<AuthResponse>('/auth/register', { name, email, password, password_confirmation: passwordConfirmation, device_name: 'web' })),
      loginWithGoogleCode: async (code) => accept(await api.post<AuthResponse>('/auth/google/exchange', { code, device_name: 'web' })),
      logout: async () => {
        try {
          await api.post('/auth/logout')
        } finally {
          clear()
        }
      },
      refresh,
    }),
    [user, hasToken, me.isPending, accept, clear, refresh],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}
