import { useEffect, useState, type PointerEvent as ReactPointerEvent } from 'react'

// Floating-window helpers copied from dailywork-pro/app src/components/assistant/assistant.tsx.

export interface Point {
  x: number
  y: number
}

export interface Box extends Point {
  width: number
  height: number
}

export function clamp(x: number, y: number, width: number, height: number): Point {
  const maxX = Math.max(8, window.innerWidth - width - 8)
  const maxY = Math.max(8, window.innerHeight - height - 8)
  return { x: Math.min(Math.max(8, x), maxX), y: Math.min(Math.max(8, y), maxY) }
}

export function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => window.matchMedia('(max-width: 767px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(max-width: 767px)')
    const update = () => setNarrow(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  return narrow
}

/** Drag from a pointer-down; calls onClick instead if the pointer barely moved. */
export function drag(
  event: ReactPointerEvent,
  origin: Point,
  moveTo: (next: Point) => void,
  onClick?: () => void,
  size: { width: number; height: number } = { width: 48, height: 48 },
): void {
  const start = { x: event.clientX, y: event.clientY }
  let moved = false
  const move = (ev: PointerEvent) => {
    if (Math.abs(ev.clientX - start.x) + Math.abs(ev.clientY - start.y) > 4) moved = true
    moveTo(clamp(origin.x + ev.clientX - start.x, origin.y + ev.clientY - start.y, size.width, size.height))
  }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    if (!moved) onClick?.()
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}

/** Resize from a bottom-right handle, bounded like the dailywork assistant. */
export function resize(event: ReactPointerEvent, box: Box, setBox: (next: Box) => void, limits = { minW: 320, maxW: 1100, minH: 360, maxH: 900 }): void {
  event.stopPropagation()
  const start = { x: event.clientX, y: event.clientY, width: box.width, height: box.height }
  const move = (ev: PointerEvent) => {
    const width = Math.min(limits.maxW, Math.max(limits.minW, start.width + ev.clientX - start.x))
    const height = Math.min(limits.maxH, Math.max(limits.minH, start.height + ev.clientY - start.y))
    setBox({ ...clamp(box.x, box.y, width, height), width, height })
  }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}
