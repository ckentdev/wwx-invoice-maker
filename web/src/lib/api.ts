/** The API's own address in production (empty in development, where the Vite proxy forwards /api). */
export const API_BASE = String(import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '')

const TOKEN_KEY = 'invoice-maker.token'

export class ApiError extends Error {
  readonly status: number
  readonly errors: Record<string, string[]>
  readonly data: unknown

  constructor(status: number, message: string, errors: Record<string, string[]> = {}, data: unknown = null) {
    super(message)
    this.status = status
    this.errors = errors
    this.data = data
  }

  get isValidation(): boolean {
    return this.status === 422
  }
}

// Sanctum bearer token from the API. Session-scoped so it is gone when the tab closes.
export function getToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY)
  } catch {
    return null
  }
}

export function setToken(token: string | null): void {
  try {
    if (token === null) sessionStorage.removeItem(TOKEN_KEY)
    else sessionStorage.setItem(TOKEN_KEY, token)
  } catch {
    // Storage blocked: the user signs in again next load.
  }
}

/** A URL the API returned for direct browser use (e.g. a signed logo URL), resolved against the API host. */
export function apiUrl(path: string | null | undefined): string | null {
  if (!path) return null
  return /^https?:\/\//.test(path) ? path : `${API_BASE}${path}`
}

/** Headers for requests made outside this client (e.g. keepalive fetches on page close). */
export function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  return headers
}

interface RequestOptions {
  body?: unknown
  signal?: AbortSignal
}

async function request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
  const headers = authHeaders()
  const form = options.body instanceof FormData
  if (options.body !== undefined && !form) headers['Content-Type'] = 'application/json'

  const response = await fetch(`${API_BASE}/api/v1${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : form ? (options.body as FormData) : JSON.stringify(options.body),
    signal: options.signal,
  })

  if (response.status === 204) return undefined as T
  const data = await response.json().catch(() => null)
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event('invoice-maker:unauthenticated'))
    throw new ApiError(response.status, data?.message ?? response.statusText, data?.errors ?? {}, data)
  }
  return data as T
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) => request<T>('GET', path, options),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('POST', path, { ...options, body }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('PATCH', path, { ...options, body }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('PUT', path, { ...options, body }),
  delete: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('DELETE', path, { ...options, body }),
}

export type ErrorTone = 'missing' | 'denied' | 'offline' | 'failed'

/** Plain-language title, message, and tone for an API or network failure. */
export function errorCopy(error: unknown): { title: string; message: string; tone: ErrorTone } {
  const status = error instanceof ApiError ? error.status : undefined
  const raw = rawErrorText(error)
  const tone = errorTone(status, raw)
  return { title: errorTitle(tone), message: humanizeMessage(raw, tone), tone }
}

export function errorMessage(error: unknown): string {
  return errorCopy(error).message
}

function rawErrorText(error: unknown): string {
  if (error instanceof ApiError) return Object.values(error.errors)[0]?.[0] ?? error.message
  if (error instanceof Error) return error.message
  return ''
}

function errorTone(status: number | undefined, message: string): ErrorTone {
  if (status === 404) return 'missing'
  if (status === 401 || status === 403 || /^unauthenticated\.?$/i.test(message)) return 'denied'
  if (/failed to fetch|networkerror|load failed|network request failed|connection refused/i.test(message)) return 'offline'
  return 'failed'
}

function errorTitle(tone: ErrorTone): string {
  if (tone === 'missing') return "We couldn't find this"
  if (tone === 'denied') return "You can't open this"
  if (tone === 'offline') return "Couldn't reach the server"
  return "Something went wrong"
}

function humanizeMessage(message: string, tone: ErrorTone): string {
  const trimmed = message.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
  if (tone === 'offline') return 'Check your connection and that the Invoice Maker API is running, then try again.'
  if (tone === 'denied' && /^unauthenticated\.?$/i.test(trimmed)) return 'Your session has ended. Sign in again.'
  return trimmed || 'Please try again.'
}
