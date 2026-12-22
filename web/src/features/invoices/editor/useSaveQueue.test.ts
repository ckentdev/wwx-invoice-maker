// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Invoice } from '../types'
import { useSaveQueue } from './useSaveQueue'

const saved = (lockVersion: number) => ({ lock_version: lockVersion }) as Invoice

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => (resolve = done))
  return { promise, resolve }
}

describe('useSaveQueue', () => {
  it('runs saves one at a time and hands each the version the previous save returned', async () => {
    const { result } = renderHook(() => useSaveQueue(3))
    const first = deferred<Invoice>()
    const seen: (number | undefined)[] = []

    const a = result.current((version) => (seen.push(version), first.promise))
    const b = result.current(async (version) => (seen.push(version), saved(5)))
    await Promise.resolve()
    expect(seen).toEqual([3])

    first.resolve(saved(4))
    await Promise.all([a, b])
    expect(seen).toEqual([3, 4])
    expect(await result.current(async (version) => (seen.push(version), null))).toBeNull()
    expect(seen).toEqual([3, 4, 5])
  })

  it('keeps the version after a conflict or failure, and keeps going after a thrown error', async () => {
    const { result } = renderHook(() => useSaveQueue(7))
    const seen: (number | undefined)[] = []
    await result.current(async () => 'conflict')
    await expect(result.current(async () => Promise.reject(new Error('offline')))).rejects.toThrow('offline')
    await result.current(async (version) => (seen.push(version), null))
    expect(seen).toEqual([7])
  })

  it('moves to the reloaded invoice version', async () => {
    const { result, rerender } = renderHook(({ version }) => useSaveQueue(version), { initialProps: { version: 1 } })
    rerender({ version: 9 })
    const seen: (number | undefined)[] = []
    await result.current(async (version) => (seen.push(version), null))
    expect(seen).toEqual([9])
  })
})
