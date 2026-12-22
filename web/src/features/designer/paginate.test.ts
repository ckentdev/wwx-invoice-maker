import { describe, expect, it } from 'vitest'
import { paginate } from './paginate'

const rows = (block: string, count: number, height: number) => Array.from({ length: count }, (_, index) => ({ key: `${block}-${index}`, block, height }))

describe('paginate', () => {
  it('keeps everything on one page when it fits', () => {
    expect(paginate(rows('items', 3, 10), { items: { overhead: 8, gap: 4 } }, 100, 200)).toEqual([['items-0', 'items-1', 'items-2']])
  })

  it('moves rows that do not fit to the next page and charges the repeated header again', () => {
    // First page: 8 (header) + 4 × 20 = 88 of 100; the fifth row needs 20 more.
    // Next page: 8 (repeated header) + 20 each, 60 high → two rows per page.
    const pages = paginate(rows('items', 7, 20), { items: { overhead: 8, gap: 4 } }, 100, 60)
    expect(pages.map((page) => page.length)).toEqual([4, 2, 1])
  })

  it('starts a new block on the next page when its overhead does not fit', () => {
    const atoms = [...rows('items', 1, 85), { key: 'totals', block: 'totals', height: 10 }]
    expect(paginate(atoms, { items: { overhead: 5, gap: 4 }, totals: { overhead: 2, gap: 4 } }, 100, 100)).toEqual([['items-0'], ['totals']])
  })

  it('places an atom taller than a page on its own page instead of losing it', () => {
    const atoms = [{ key: 'a', block: 'a', height: 10 }, { key: 'huge', block: 'b', height: 500 }, { key: 'c', block: 'c', height: 10 }]
    expect(paginate(atoms, {}, 100, 100)).toEqual([['a'], ['huge'], ['c']])
  })

  it('does not charge a block’s gap when the block continues onto the next page', () => {
    // 5 rows of 19 fill 95 of 100; a 4 mm gap would not fit, but rows of the same block need no gap between them.
    expect(paginate(rows('items', 6, 19), { items: { overhead: 0, gap: 4 } }, 100, 100).map((page) => page.length)).toEqual([5, 1])
  })

  it('drops a trailing gap that does not fit instead of pushing the next block over', () => {
    const atoms = [...rows('a', 1, 90), { key: 'b', block: 'b', height: 8 }]
    expect(paginate(atoms, { a: { overhead: 0, gap: 4 }, b: { overhead: 0, gap: 4 } }, 100, 100)).toEqual([['a-0'], ['b']])
    expect(paginate(atoms, { a: { overhead: 0, gap: 2 }, b: { overhead: 0, gap: 4 } }, 100, 100)).toEqual([['a-0', 'b']])
  })

  it('uses the shorter first page (below the header) before taller following pages', () => {
    expect(paginate(rows('t', 6, 30), {}, 60, 120).map((page) => page.length)).toEqual([2, 4])
  })
})
