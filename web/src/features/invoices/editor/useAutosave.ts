import { useCallback, useEffect, useRef, useState } from 'react'

export type SaveOutcome = 'saved' | 'invalid' | 'failed' | 'conflict'
export type SaveStatus = 'idle' | 'dirty' | 'waiting' | 'saving' | 'saved' | 'failed' | 'conflict'

/**
 * Save automatically a moment after the last change. One save runs at a time; changes made while it runs are saved
 * right after. `signature` identifies the current content (any change to it is a new edit), `save` performs one
 * attempt and reports how it went.
 *
 * - "waiting": the content is not complete enough to save yet (e.g. a new line without a description)
 * - "failed": the last attempt failed; it is retried on the next edit or with `retry`
 * - "conflict": someone else saved first; autosave stops until the page is reloaded
 */
export function useAutosave({ enabled, dirty, signature, save, delay = 1500 }: { enabled: boolean; dirty: boolean; signature: string; save: () => Promise<SaveOutcome>; delay?: number }) {
  const [outcome, setOutcome] = useState<SaveOutcome | null>(null)
  const [saving, setSaving] = useState(false)
  const inFlight = useRef(false)
  const queued = useRef(false)
  const stopped = useRef(false)
  const saveRef = useRef(save)

  useEffect(() => {
    saveRef.current = save
  })

  const run = useCallback(async () => {
    if (stopped.current) return
    if (inFlight.current) {
      queued.current = true
      return
    }
    inFlight.current = true
    setSaving(true)
    try {
      // Keep saving while edits arrive during a save, so the last change is never left behind.
      do {
        queued.current = false
        const result = await saveRef.current()
        setOutcome(result)
        if (result === 'conflict') stopped.current = true
      } while (queued.current && !stopped.current)
    } finally {
      inFlight.current = false
      setSaving(false)
    }
  }, [])

  // Debounce: every change to the content restarts the countdown.
  useEffect(() => {
    if (!enabled || !dirty || stopped.current) return
    const timer = window.setTimeout(() => void run(), delay)
    return () => window.clearTimeout(timer)
  }, [enabled, dirty, signature, delay, run])

  const status: SaveStatus = saving
    ? 'saving'
    : outcome === 'conflict'
      ? 'conflict'
      : dirty
        ? outcome === 'failed'
          ? 'failed'
          : outcome === 'invalid'
            ? 'waiting'
            : 'dirty'
        : outcome === 'saved'
          ? 'saved'
          : 'idle'

  /** Try again now (after a failure), or resume after a conflict was resolved by reloading. */
  const retry = useCallback(() => {
    stopped.current = false
    setOutcome(null)
    void run()
  }, [run])

  /** Resume after a conflict was resolved by loading the latest version, without saving straight away. */
  const resume = useCallback(() => {
    stopped.current = false
    setOutcome(null)
  }, [])

  return { status, retry, resume }
}
