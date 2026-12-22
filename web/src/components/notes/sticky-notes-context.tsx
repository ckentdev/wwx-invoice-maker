// Sticky notes state, copied from dailywork-pro's components/notes/sticky-notes-context.tsx: edits
// show at once and save shortly after; deletes can be undone.
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { api, errorMessage } from '@/lib/api'

export type StickyNoteColor = 'yellow' | 'green' | 'blue' | 'pink' | 'purple' | 'gray'

export interface StickyNote {
  id: number
  title: string | null
  body: string | null
  color: StickyNoteColor
  is_pinned: boolean
  pos_x: number | null
  pos_y: number | null
  created_at: string
  updated_at: string
}

const KEY = ['sticky-notes']
const SAVE_DELAY = 600

type NotePatch = Partial<Pick<StickyNote, 'title' | 'body' | 'color' | 'is_pinned' | 'pos_x' | 'pos_y'>>

interface StickyNotesValue {
  notes: StickyNote[]
  isLoading: boolean
  /** Id of the note created last, so its editor can take focus. */
  createdId: number | null
  create: (values?: { color?: StickyNoteColor; is_pinned?: boolean }) => Promise<StickyNote | null>
  /** Updates the note on screen right away and saves it shortly after. */
  edit: (id: number, patch: NotePatch, options?: { immediate?: boolean }) => void
  flush: (id: number) => void
  remove: (note: StickyNote) => void
}

const StickyNotesContext = createContext<StickyNotesValue | null>(null)

export function useStickyNotes(): StickyNotesValue {
  const value = useContext(StickyNotesContext)
  if (!value) throw new Error('useStickyNotes must be used inside StickyNotesProvider')
  return value
}

export function StickyNotesProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const { data: notes = [], isLoading } = useQuery({
    queryKey: KEY,
    queryFn: () => api.get<{ data: StickyNote[] }>('/sticky-notes').then((r) => r.data),
    staleTime: 60_000,
  })
  const [createdId, setCreatedId] = useState<number | null>(null)
  const pending = useRef(new Map<number, NotePatch>())
  const timers = useRef(new Map<number, number>())

  const setNote = useCallback(
    (id: number, patch: Partial<StickyNote>) => queryClient.setQueryData<StickyNote[]>(KEY, (list) => list?.map((note) => (note.id === id ? { ...note, ...patch } : note))),
    [queryClient],
  )

  const flush = useCallback(
    (id: number) => {
      window.clearTimeout(timers.current.get(id))
      timers.current.delete(id)
      const patch = pending.current.get(id)
      if (!patch) return
      pending.current.delete(id)
      api
        .patch<{ data: StickyNote }>(`/sticky-notes/${id}`, patch)
        .then(({ data }) => setNote(id, { updated_at: data.updated_at }))
        .catch((error) => {
          toast.error(errorMessage(error))
          void queryClient.invalidateQueries({ queryKey: KEY })
        })
    },
    [queryClient, setNote],
  )

  const edit = useCallback(
    (id: number, patch: NotePatch, options?: { immediate?: boolean }) => {
      setNote(id, patch)
      pending.current.set(id, { ...pending.current.get(id), ...patch })
      window.clearTimeout(timers.current.get(id))
      if (options?.immediate) flush(id)
      else
        timers.current.set(
          id,
          window.setTimeout(() => flush(id), SAVE_DELAY),
        )
    },
    [flush, setNote],
  )

  const create = useCallback(
    async (values?: { color?: StickyNoteColor; is_pinned?: boolean }) => {
      try {
        const { data } = await api.post<{ data: StickyNote }>('/sticky-notes', values ?? {})
        queryClient.setQueryData<StickyNote[]>(KEY, (list) => [data, ...(list ?? [])])
        setCreatedId(data.id)
        return data
      } catch (error) {
        toast.error(errorMessage(error))
        return null
      }
    },
    [queryClient],
  )

  const remove = useCallback(
    (note: StickyNote) => {
      window.clearTimeout(timers.current.get(note.id))
      pending.current.delete(note.id)
      queryClient.setQueryData<StickyNote[]>(KEY, (list) => list?.filter((item) => item.id !== note.id))
      api
        .delete(`/sticky-notes/${note.id}`)
        .then(() =>
          toast.success('Note deleted', {
            action: {
              label: 'Undo',
              onClick: () =>
                void api
                  .post<{ data: StickyNote }>('/sticky-notes', {
                    title: note.title,
                    body: note.body,
                    color: note.color,
                    is_pinned: note.is_pinned,
                    pos_x: note.pos_x,
                    pos_y: note.pos_y,
                  })
                  .then(({ data }) => queryClient.setQueryData<StickyNote[]>(KEY, (list) => [data, ...(list ?? [])]))
                  .catch((error) => toast.error(errorMessage(error))),
            },
          }),
        )
        .catch((error) => {
          toast.error(errorMessage(error))
          void queryClient.invalidateQueries({ queryKey: KEY })
        })
    },
    [queryClient],
  )

  useEffect(() => {
    const pendingNotes = pending.current
    const saveAll = () => [...pendingNotes.keys()].forEach(flush)
    window.addEventListener('pagehide', saveAll)
    return () => {
      window.removeEventListener('pagehide', saveAll)
      saveAll()
    }
  }, [flush])

  const value = useMemo<StickyNotesValue>(() => ({ notes, isLoading, createdId, create, edit, flush, remove }), [notes, isLoading, createdId, create, edit, flush, remove])

  return <StickyNotesContext.Provider value={value}>{children}</StickyNotesContext.Provider>
}
