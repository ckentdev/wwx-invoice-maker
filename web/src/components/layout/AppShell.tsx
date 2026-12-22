// App frame, adapted from dailywork-pro's components/layout/AppShell.tsx: workspace rail, context
// nav, a hideable header and a bottom tab bar on phones. Sticky notes float above it all.
import { ChevronDown } from 'lucide-react'
import { Suspense, useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { FloatingNotes } from '@/components/notes/StickyNotes'
import { StickyNotesProvider } from '@/components/notes/sticky-notes-context'
import { PageLoader } from '@/components/ui/feedback'
import { CommandPalette } from './CommandPalette'
import { MobileNav } from './MobileNav'
import { locate } from './navigation'
import { PinProvider } from './pins'
import { ContextNav, NavMenuProvider, WorkspaceRail } from './Sidebar'
import { Topbar } from './Topbar'

export function AppShell() {
  const { pathname } = useLocation()
  const [navOpen, setNavOpen] = useState(false)
  const [navPath, setNavPath] = useState(pathname)
  const [headerHidden, setHeaderHidden] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [desktop, setDesktop] = useState(() => window.matchMedia('(min-width: 900px)').matches)
  const menuOpen = navOpen && navPath === pathname

  useEffect(() => {
    const media = window.matchMedia('(min-width: 900px)')
    const sync = () => {
      setDesktop(media.matches)
      if (!media.matches) setHeaderHidden(false)
    }
    media.addEventListener('change', sync)
    return () => media.removeEventListener('change', sync)
  }, [])

  // Ctrl K / Cmd K opens search from anywhere, as in dailywork-pro.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    const page = locate(pathname)?.item.label
    document.title = page ? `${page} · Invoice Maker` : 'Invoice Maker'
  }, [pathname])

  return (
    <PinProvider>
      <StickyNotesProvider>
        <div className="flex h-dvh overflow-hidden bg-canvas text-text">
          <NavMenuProvider>
            <WorkspaceRail />
            <ContextNav open={menuOpen} onClose={() => setNavOpen(false)} />
          </NavMenuProvider>
          {menuOpen && <button type="button" className="fixed inset-0 z-10 bg-overlay min-[900px]:hidden" aria-label="Close menu" onClick={() => setNavOpen(false)} />}
          <div className="relative flex min-w-0 flex-1 flex-col">
            {desktop && headerHidden ? (
              <button
                type="button"
                aria-label="Show header"
                title="Show header"
                onClick={() => setHeaderHidden(false)}
                className="absolute top-0 left-1/2 z-30 flex h-5 w-10 -translate-x-1/2 items-center justify-center rounded-b-md border border-t-0 border-border bg-surface text-text-muted shadow-md hover:text-text"
              >
                <ChevronDown className="size-4" aria-hidden />
              </button>
            ) : (
              <Topbar
                onHide={() => setHeaderHidden(true)}
                onSearch={() => setPaletteOpen(true)}
                onMenu={() => {
                  setNavPath(pathname)
                  setNavOpen(true)
                }}
              />
            )}
            <main className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4 pb-20 md:p-6 min-[900px]:pb-6">
              <Suspense fallback={<PageLoader />}>
                <Outlet />
              </Suspense>
            </main>
          </div>
        </div>
        <MobileNav />
        <FloatingNotes />
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      </StickyNotesProvider>
    </PinProvider>
  )
}
