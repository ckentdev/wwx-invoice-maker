/** One indivisible piece of the body: a table row, a paragraph, a totals box… with its measured height (mm). */
export interface MeasuredAtom {
  key: string
  block: string
  height: number
}

/** Space a block takes on every page it appears on (padding, border, a repeated table header) and the gap after it. */
export interface BlockSpacing {
  overhead: number
  gap: number
}

/**
 * Pack body atoms onto pages the way the PDF renderer (Chromium) breaks them. A block's `overhead` is paid each
 * time the block starts or continues on a page; its `gap` only once it ends, and a gap that does not fit at the
 * bottom of a page is dropped rather than pushing content over. An atom too tall for an empty page is placed
 * alone rather than dropped.
 */
export function paginate(atoms: MeasuredAtom[], spacing: Record<string, BlockSpacing>, firstPageHeight: number, otherPageHeight: number): string[][] {
  const pages: string[][] = [[]]
  let remaining = firstPageHeight
  let openBlock: string | null = null

  atoms.forEach((atom, index) => {
    const opening = (block: string | null) => (block === atom.block ? 0 : (spacing[atom.block]?.overhead ?? 0))
    const current = pages[pages.length - 1]

    if (atom.height + opening(openBlock) > remaining + 0.01 && current.length > 0) {
      pages.push([])
      remaining = otherPageHeight
      openBlock = null
    }

    pages[pages.length - 1].push(atom.key)
    remaining -= atom.height + opening(openBlock)
    openBlock = atom.block

    const endsBlock = atoms[index + 1]?.block !== atom.block
    if (endsBlock) remaining = Math.max(0, remaining - (spacing[atom.block]?.gap ?? 0))
  })

  return pages
}
