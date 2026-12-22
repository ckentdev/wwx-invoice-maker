import { useCallback, useState } from 'react'

const LIMIT = 100

/**
 * Undo and redo over snapshots of a value kept elsewhere (the form's layout_config). `record` pushes the value
 * before a change; a drag records once when it starts, so the whole drag undoes in one step.
 */
export function useHistory<T>(current: T, apply: (value: T) => void) {
  const [past, setPast] = useState<T[]>([])
  const [future, setFuture] = useState<T[]>([])

  const record = useCallback((before: T) => {
    setPast((stack) => [...stack.slice(-(LIMIT - 1)), before])
    setFuture([])
  }, [])

  const undo = useCallback(() => {
    if (past.length === 0) return
    setPast(past.slice(0, -1))
    setFuture([current, ...future])
    apply(past[past.length - 1])
  }, [past, future, current, apply])

  const redo = useCallback(() => {
    if (future.length === 0) return
    setFuture(future.slice(1))
    setPast([...past, current])
    apply(future[0])
  }, [past, future, current, apply])

  return { record, undo, redo, canUndo: past.length > 0, canRedo: future.length > 0 }
}
