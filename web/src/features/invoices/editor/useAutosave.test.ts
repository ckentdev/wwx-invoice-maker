// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clearDraft, draftDiffers, draftKey, readDraft, writeDraft } from './drafts'
import type { InvoiceFormValues } from './form'
import { useAutosave, type SaveOutcome } from './useAutosave'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function setup(save: () => Promise<SaveOutcome>, initial: { dirty: boolean; signature: string; enabled?: boolean } = { dirty: true, signature: 'a' }) {
  return renderHook((props: { dirty: boolean; signature: string; enabled?: boolean }) => useAutosave({ enabled: props.enabled ?? true, dirty: props.dirty, signature: props.signature, save, delay: 1000 }), { initialProps: initial })
}

describe('useAutosave', () => {
  it('saves once, a moment after the last change', async () => {
    const save = vi.fn(async () => 'saved' as const)
    const { rerender } = setup(save)

    await act(async () => vi.advanceTimersByTime(600))
    rerender({ dirty: true, signature: 'ab' })
    await act(async () => vi.advanceTimersByTime(600))
    expect(save).not.toHaveBeenCalled()

    await act(async () => vi.advanceTimersByTime(500))
    expect(save).toHaveBeenCalledTimes(1)
  })

  it('reports saving, then saved once the form is clean', async () => {
    let finish!: (outcome: SaveOutcome) => void
    const save = vi.fn(() => new Promise<SaveOutcome>((resolve) => (finish = resolve)))
    const { result, rerender } = setup(save)

    expect(result.current.status).toBe('dirty')
    await act(async () => vi.advanceTimersByTime(1000))
    expect(result.current.status).toBe('saving')

    await act(async () => finish('saved'))
    rerender({ dirty: false, signature: 'a' })
    expect(result.current.status).toBe('saved')
  })

  it('queues edits made during a save and saves them right after', async () => {
    const resolvers: ((outcome: SaveOutcome) => void)[] = []
    const save = vi.fn(() => new Promise<SaveOutcome>((resolve) => resolvers.push(resolve)))
    const { rerender } = setup(save)

    await act(async () => vi.advanceTimersByTime(1000))
    rerender({ dirty: true, signature: 'b' })
    await act(async () => vi.advanceTimersByTime(1000))
    expect(save).toHaveBeenCalledTimes(1)

    await act(async () => resolvers[0]('saved'))
    expect(save).toHaveBeenCalledTimes(2)
  })

  it('waits while the content is incomplete and shows a failure until retried', async () => {
    const outcomes: SaveOutcome[] = ['invalid', 'failed', 'saved']
    const save = vi.fn(async () => outcomes.shift()!)
    const { result, rerender } = setup(save)

    await act(async () => vi.advanceTimersByTime(1000))
    expect(result.current.status).toBe('waiting')

    rerender({ dirty: true, signature: 'b' })
    await act(async () => vi.advanceTimersByTime(1000))
    expect(result.current.status).toBe('failed')

    await act(async () => result.current.retry())
    rerender({ dirty: false, signature: 'b' })
    expect(result.current.status).toBe('saved')
  })

  it('stops after a conflict instead of overwriting someone else’s save', async () => {
    const save = vi.fn(async () => 'conflict' as const)
    const { result, rerender } = setup(save)

    await act(async () => vi.advanceTimersByTime(1000))
    rerender({ dirty: true, signature: 'b' })
    await act(async () => vi.advanceTimersByTime(5000))

    expect(save).toHaveBeenCalledTimes(1)
    expect(result.current.status).toBe('conflict')
  })

  it('does nothing when disabled or clean', async () => {
    const save = vi.fn(async () => 'saved' as const)
    setup(save, { dirty: false, signature: 'a' })
    const { rerender } = setup(save, { dirty: true, signature: 'a', enabled: false })
    rerender({ dirty: true, signature: 'b', enabled: false })
    await act(async () => vi.advanceTimersByTime(5000))
    expect(save).not.toHaveBeenCalled()
  })
})

describe('drafts', () => {
  const values = { invoice_number: 'INV-1', notes: 'Draft notes' } as unknown as InvoiceFormValues

  it('keeps one draft per user and invoice and clears it', () => {
    const key = draftKey(3, 42)
    writeDraft(key, { values, savedAt: '2026-10-27T10:00:00Z', baseLockVersion: 2 })

    expect(readDraft(key)?.values).toEqual(values)
    expect(readDraft(draftKey(4, 42))).toBeNull()
    clearDraft(key)
    expect(readDraft(key)).toBeNull()
  })

  it('uses a shared slot for an unsaved new invoice', () => {
    expect(draftKey(3, null)).toBe('invoice-maker.draft.3.new')
  })

  it('ignores corrupt storage', () => {
    localStorage.setItem(draftKey(3, 1), '{not json')
    expect(readDraft(draftKey(3, 1))).toBeNull()
  })

  it('tells whether a draft differs from what the form shows', () => {
    const draft = { values, savedAt: '', baseLockVersion: 1 }
    expect(draftDiffers(draft, values)).toBe(false)
    expect(draftDiffers(draft, { ...values, notes: 'Saved notes' })).toBe(true)
  })
})
