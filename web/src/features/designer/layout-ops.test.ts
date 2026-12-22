import { describe, expect, it } from 'vitest'
import { clampRect, resizeFromCorner, snapMove } from './geometry'
import { addElement, canAdd, duplicateElement, moveBlock, placeElement, removeElement, updateElement, updatePage } from './layout-ops'
import { contentWidth, defaultLayout } from './spec'

describe('geometry', () => {
  it('keeps a rectangle inside its band', () => {
    expect(clampRect({ x: 170, y: -5, w: 45, h: 18 }, 180, 74, 2)).toEqual({ x: 135, y: 0, w: 45, h: 18 })
  })

  it('shrinks a rectangle larger than the band', () => {
    expect(clampRect({ x: 0, y: 0, w: 300, h: 10 }, 180, 74, 2)).toEqual({ x: 0, y: 0, w: 180, h: 10 })
  })

  it('snaps the centre of an element to the band centre and reports a guide', () => {
    const snapped = snapMove({ x: 66.2, y: 10, w: 45, h: 18 }, [], 180, 74, 1.5)
    expect(snapped.x).toBeCloseTo(67.5)
    expect(snapped.guides).toContainEqual({ axis: 'x', at: 90 })
  })

  it('snaps to another element’s edge', () => {
    const snapped = snapMove({ x: 10, y: 30.8, w: 20, h: 5 }, [{ x: 0, y: 20, w: 40, h: 10 }], 180, 74, 1.5)
    expect(snapped.y).toBeCloseTo(30)
  })

  it('does not snap beyond the threshold', () => {
    expect(snapMove({ x: 20, y: 20, w: 10, h: 10 }, [], 180, 74, 1.5)).toEqual({ x: 20, y: 20, guides: [] })
  })

  it('keeps the aspect ratio when resizing a logo', () => {
    expect(resizeFromCorner({ x: 0, y: 0, w: 40, h: 20 }, 20, 3, true)).toEqual({ x: 0, y: 0, w: 60, h: 30 })
  })
})

describe('layout operations', () => {
  it('moves an element without mutating the original layout', () => {
    const layout = defaultLayout()
    const moved = placeElement(layout, 'header', 'logo', { x: 60, y: 5, w: 45, h: 18 })
    expect(moved.header.elements[0]).toMatchObject({ x: 60, y: 5 })
    expect(layout.header.elements[0]).toMatchObject({ x: 0, y: 0 })
  })

  it('clamps a dragged element at the right margin', () => {
    const moved = placeElement(defaultLayout(), 'header', 'logo', { x: 500, y: 0, w: 45, h: 18 })
    expect(moved.header.elements[0].x).toBe(135)
  })

  it('merges style and props instead of replacing them', () => {
    const updated = updateElement(defaultLayout(), 'invoice_title', { style: { color: '#000000' } })
    expect(updated.header.elements[1].style).toEqual({ fontSize: 22, fontWeight: 700, align: 'right', color: '#000000' })
  })

  it('reorders body blocks', () => {
    const moved = moveBlock(defaultLayout(), 1, 3)
    expect(moved.body.blocks.map((block) => block.id).slice(0, 4)).toEqual(['introduction', 'totals', 'notes', 'line_items'])
  })

  it('adds text blocks with unique ids and refuses a second line-item table', () => {
    const layout = defaultLayout()
    const first = addElement(layout, 'header', 'custom_text')
    const second = addElement(first.layout, 'header', 'custom_text')
    expect([first.id, second.id]).toEqual(['custom_text', 'custom_text-2'])
    expect(canAdd(layout, 'body', 'line_items')).toBe(false)
    expect(canAdd(removeElement(layout, 'line_items'), 'body', 'line_items')).toBe(true)
  })

  it('duplicates repeatable elements only', () => {
    const { layout, id } = addElement(defaultLayout(), 'body', 'divider')
    expect(duplicateElement(layout, id)?.id).toBe('divider-2')
    expect(duplicateElement(layout, 'logo')).toBeNull()
  })

  it('pulls elements back inside when the margins grow', () => {
    const layout = updatePage(defaultLayout(), { margins: { top: 15, right: 35, bottom: 12, left: 35 } })
    expect(contentWidth(layout)).toBe(140)
    for (const element of layout.header.elements) expect(element.x + element.w).toBeLessThanOrEqual(140)
  })
})
