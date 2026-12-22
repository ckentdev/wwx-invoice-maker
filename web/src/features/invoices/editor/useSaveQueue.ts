import { useCallback, useEffect, useRef } from 'react'
import type { Invoice } from '../types'

export type SaveResult = Invoice | 'conflict' | null

/**
 * Runs invoice saves one at a time, in the order they were asked for, and hands each the lock version the previous
 * save returned. Without this a manual save could race an autosave, or a save could send the version from the last
 * render before React caught up, and the API would reject it as if someone else had edited the invoice.
 * `lockVersion` is the version of the invoice as loaded; a reload moves the baseline to the new one.
 */
export function useSaveQueue(lockVersion: number | undefined) {
  const version = useRef(lockVersion)
  const tail = useRef<Promise<unknown>>(Promise.resolve())

  useEffect(() => {
    version.current = lockVersion
  }, [lockVersion])

  return useCallback((save: (lockVersion: number | undefined) => Promise<SaveResult>): Promise<SaveResult> => {
    const next = tail.current.then(async () => {
      const result = await save(version.current)
      if (result && result !== 'conflict') version.current = result.lock_version
      return result
    })
    tail.current = next.catch(() => undefined)
    return next
  }, [])
}
