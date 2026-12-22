// Pure geometry for the free-placement bands (header and footer): millimetre conversion, clamping and
// snapping to margins, the centre line and other elements' edges.

/** CSS pixels per millimetre at 100% zoom (96 px per inch). */
export const PX_PER_MM = 96 / 25.4

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface Guide {
  axis: 'x' | 'y'
  /** Position in millimetres from the band's left or top edge. */
  at: number
}

const round = (value: number) => Math.round(value * 100) / 100

/** Keep a rectangle inside a band, shrinking it if it is larger than the band. */
export function clampRect(rect: Rect, bandWidth: number, bandHeight: number, minSize: number): Rect {
  const w = Math.min(Math.max(rect.w, minSize), bandWidth)
  const h = Math.min(Math.max(rect.h, minSize), bandHeight)
  return {
    x: round(Math.min(Math.max(rect.x, 0), bandWidth - w)),
    y: round(Math.min(Math.max(rect.y, 0), bandHeight - h)),
    w: round(w),
    h: round(h),
  }
}

/**
 * Snap a moving rectangle's left, centre or right edge (and top, middle or bottom) to the nearest target within
 * `threshold` millimetres. Returns the adjusted position and the guides to draw.
 */
export function snapMove(rect: Rect, others: Rect[], bandWidth: number, bandHeight: number, threshold: number): { x: number; y: number; guides: Guide[] } {
  const xTargets = [0, bandWidth / 2, bandWidth, ...others.flatMap((other) => [other.x, other.x + other.w / 2, other.x + other.w])]
  const yTargets = [0, bandHeight / 2, bandHeight, ...others.flatMap((other) => [other.y, other.y + other.h / 2, other.y + other.h])]

  const x = bestSnap([rect.x, rect.x + rect.w / 2, rect.x + rect.w], xTargets, threshold)
  const y = bestSnap([rect.y, rect.y + rect.h / 2, rect.y + rect.h], yTargets, threshold)
  const guides: Guide[] = []
  if (x) guides.push({ axis: 'x', at: x.target })
  if (y) guides.push({ axis: 'y', at: y.target })
  return { x: rect.x + (x?.delta ?? 0), y: rect.y + (y?.delta ?? 0), guides }
}

/** Snap a resized rectangle's right and bottom edges. */
export function snapResize(rect: Rect, others: Rect[], bandWidth: number, bandHeight: number, threshold: number): { w: number; h: number; guides: Guide[] } {
  const xTargets = [bandWidth / 2, bandWidth, ...others.flatMap((other) => [other.x, other.x + other.w])]
  const yTargets = [bandHeight / 2, bandHeight, ...others.flatMap((other) => [other.y, other.y + other.h])]
  const x = bestSnap([rect.x + rect.w], xTargets, threshold)
  const y = bestSnap([rect.y + rect.h], yTargets, threshold)
  const guides: Guide[] = []
  if (x) guides.push({ axis: 'x', at: x.target })
  if (y) guides.push({ axis: 'y', at: y.target })
  return { w: rect.w + (x?.delta ?? 0), h: rect.h + (y?.delta ?? 0), guides }
}

function bestSnap(edges: number[], targets: number[], threshold: number): { delta: number; target: number } | null {
  let best: { delta: number; target: number } | null = null
  for (const edge of edges) {
    for (const target of targets) {
      const delta = target - edge
      if (Math.abs(delta) <= threshold && (!best || Math.abs(delta) < Math.abs(best.delta))) best = { delta, target }
    }
  }
  return best
}

/** New size from a corner drag; keeps the starting aspect ratio when `lockRatio` is set. */
export function resizeFromCorner(start: Rect, dx: number, dy: number, lockRatio: boolean): Rect {
  let w = start.w + dx
  let h = start.h + dy
  if (lockRatio && start.w > 0 && start.h > 0) {
    const ratio = start.w / start.h
    if (Math.abs(dx) >= Math.abs(dy)) h = w / ratio
    else w = h * ratio
  }
  return { ...start, w, h }
}
