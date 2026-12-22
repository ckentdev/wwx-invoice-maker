// Bookmarked pages, adapted from dailywork-pro's components/layout/pins.tsx. Kept per person in
// this browser: a bookmark is a convenience, not shared data.
import { createContext, useContext, useState, type ReactNode } from 'react'
import { useAuth } from '@/auth/AuthProvider'

export interface Pin {
  to: string
  label: string
}

const PinContext = createContext<{
  pins: Pin[]
  toggle: (pin: Pin) => void
  remove: (to: string) => void
} | null>(null)

function pinKey(userId: number) {
  return `invoice-maker.pins.${userId}`
}

function loadPins(userId: number | undefined): Pin[] {
  if (!userId) return []
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(pinKey(userId)) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((pin): pin is Pin => Boolean(pin) && typeof pin.to === 'string' && typeof pin.label === 'string') : []
  } catch {
    return []
  }
}

export function usePins() {
  const value = useContext(PinContext)
  if (!value) throw new Error('Pins are unavailable')
  return value
}

export function PinProvider({ children }: { children: ReactNode }) {
  const userId = useAuth().user?.id
  const [state, setState] = useState(() => ({
    userId,
    pins: loadPins(userId),
  }))
  // Reload when a different person signs in on this browser.
  const pins = state.userId === userId ? state.pins : loadPins(userId)

  const save = (next: Pin[]) => {
    setState({ userId, pins: next })
    if (!userId) return
    try {
      localStorage.setItem(pinKey(userId), JSON.stringify(next))
    } catch {
      // Bookmarks still work until the page reloads.
    }
  }

  return (
    <PinContext.Provider
      value={{
        pins,
        toggle: (pin) => save(pins.some((item) => item.to === pin.to) ? pins.filter((item) => item.to !== pin.to) : [...pins, pin]),
        remove: (to) => save(pins.filter((item) => item.to !== to)),
      }}
    >
      {children}
    </PinContext.Provider>
  )
}
