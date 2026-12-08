import React, { useEffect, useState, lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { applyPendingUpdate } from './lib/appUpdate'
import { CircleAlert, CircleCheck, Info } from 'lucide-react'
import { AppProvider, useApp } from './context/AppContext'
import { BottomNav } from './components/BottomNav'
import { Sidebar } from './layout/Sidebar'
import { ShortcutsHelp, useShortcuts } from './layout/shortcuts'
import { useDesktopShell, useDesktopShellClass } from './layout/useDesktopShell'
import { ExplorePage } from './pages/ExplorePage'
import { LoginPage } from './pages/LoginPage'
import { OPEN_EDITOR_EVENT, type EditorRequest } from './utils/appEvents'
import { tidyText } from './utils/display'
import { ConfirmHost } from './components/ConfirmHost'

const RegistrationsPage = lazy(() => import('./pages/RegistrationsPage').then((m) => ({ default: m.RegistrationsPage })))
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })))
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })))
const TeamPage = lazy(() => import('./pages/TeamPage').then((m) => ({ default: m.TeamPage })))
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })))
const TrofeuPage = lazy(() => import('./pages/TrofeuPage').then((m) => ({ default: m.TrofeuPage })))
const TrofeuStagePage = lazy(() => import('./pages/TrofeuStagePage').then((m) => ({ default: m.TrofeuStagePage })))
const RaceDetailPage = lazy(() => import('./pages/DetailPages').then((m) => ({ default: m.RaceDetailPage })))
const EventDetailPage = lazy(() => import('./pages/DetailPages').then((m) => ({ default: m.EventDetailPage })))
const CreateRaceModal = lazy(() => import('./components/CreateRaceModal').then((m) => ({ default: m.CreateRaceModal })))
const CreateEventModal = lazy(() => import('./components/CreateEventModal').then((m) => ({ default: m.CreateEventModal })))
const CreateNoticeModal = lazy(() => import('./components/CreateNoticeModal').then((m) => ({ default: m.CreateNoticeModal })))

const PageFallback: React.FC = () => (
  <div className="py-20 px-5 flex justify-center" role="status">
    <div className="w-full max-w-[240px] flex flex-col gap-2">
      <span className="loading-bar" aria-hidden="true" />
      <span className="t-small t-strong text-[var(--text-1)]">A carregar…</span>
    </div>
  </div>
)

/** Instância única dos formulários de criação/edição, abertos via `openEditor()` */
const EditorHost: React.FC = () => {
  const { isAdminView, showToast } = useApp()
  const [req, setReq] = useState<EditorRequest | null>(null)

  useEffect(() => {
    const handler = (e: Event) => setReq((e as CustomEvent<EditorRequest>).detail)
    window.addEventListener(OPEN_EDITOR_EVENT, handler)
    return () => window.removeEventListener(OPEN_EDITOR_EVENT, handler)
  }, [])

  // Treinos, eventos e comunicados são exclusivos de administradores
  useEffect(() => {
    if (req && req.kind !== 'race' && !isAdminView) {
      showToast('Apenas administradores podem criar treinos, eventos e comunicados.', 'warning')
      setReq(null)
    }
  }, [req, isAdminView, showToast])

  if (!req) return null
  const close = () => setReq(null)
  return (
    <Suspense fallback={null}>
      {req.kind === 'race' && <CreateRaceModal key={req.race?.id || 'new'} race={req.race} onClose={close} />}
      {req.kind === 'event' && isAdminView && (
        <CreateEventModal key={req.event?.id || 'new'} event={req.event} defaultType={req.eventType} onClose={close} />
      )}
      {req.kind === 'notice' && isAdminView && <CreateNoticeModal relatedRaceId={req.relatedRaceId} onClose={close} />}
    </Suspense>
  )
}

/** Volta ao topo ao mudar de página (não ao mudar só os filtros da mesma página). */
const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
    applyPendingUpdate()
  }, [pathname])
  return null
}

import { Intro } from './components/Intro'
import { PushPrompt } from './components/PushPrompt'

const TOAST_ICON = { success: CircleCheck, info: Info, warning: CircleAlert }

const AppShell: React.FC = () => {
  const { toasts, isAuthenticated, authLoading, recoveryMode } = useApp()
  const { pathname } = useLocation()
  // As páginas de detalhe têm a sua própria barra de ação fixa em vez da navegação
  const isDetail = pathname.startsWith('/prova/') || pathname.startsWith('/evento/')
  // Shell de computador (barra lateral): todos os utilizadores autenticados em ecrãs >= 1024 px
  const desktop = useDesktopShell()
  useDesktopShellClass(desktop)
  const { helpOpen, setHelpOpen } = useShortcuts(desktop)

  if (authLoading) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-[var(--bg-app)]">
        <PageFallback />
      </div>
    )
  }

  return (
    <div className="min-h-dvh flex flex-col relative text-[var(--text-1)]">
      {!isAuthenticated || recoveryMode ? (
        <main className="flex-1 w-full relative">
          <LoginPage />
        </main>
      ) : (
        <>
          <ScrollToTop />
          {/* Primeira paragem de Tab: passa à frente da barra lateral */}
          <a
            href="#conteudo"
            onClick={(e) => {
              e.preventDefault()
              document.getElementById('conteudo')?.focus()
            }}
            className="sr-only focus:not-sr-only focus:fixed! focus:top-2 focus:left-2 focus:z-[120] focus:px-4! focus:py-3! focus:bg-[var(--text-1)] focus:text-[var(--bg-app)] t-small t-strong"
          >
            Saltar para o conteúdo
          </a>
          {/* Sem z-index de propósito: os modais usam <Sheet> (portal para document.body) */}
          {desktop && <Sidebar onHelp={() => setHelpOpen(true)} />}
          <main id="conteudo" tabIndex={-1} className={`flex-1 w-full relative outline-none${desktop ? ' desk-main' : ''}`}>
            <div className={desktop && !isDetail ? 'desk-content' : undefined}>
            <Suspense fallback={<PageFallback />}>
              <Routes>
                <Route path="/" element={<ExplorePage />} />
                <Route path="/inscricoes" element={<RegistrationsPage />} />
                <Route path="/comunicados" element={<NotificationsPage />} />
                <Route path="/perfil" element={<ProfilePage />} />
                <Route path="/admin" element={<AdminPage />} />
                <Route path="/trofeu" element={<TrofeuPage />} />
                <Route path="/trofeu/etapa/:n" element={<TrofeuStagePage />} />
                <Route path="/prova/:id" element={<RaceDetailPage />} />
                <Route path="/evento/:id" element={<EventDetailPage />} />
                {/* Rotas antigas */}
                <Route path="/atividades" element={<LegacyActivities />} />
                <Route path="/corridas" element={<Navigate to="/?tipo=provas" replace />} />
                <Route path="/treinos" element={<Navigate to="/?tipo=training" replace />} />
                <Route path="/avisos" element={<Navigate to="/comunicados" replace />} />
                <Route path="/equipa" element={<TeamPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
            </div>
          </main>
          {!isDetail && !desktop && <BottomNav />}
          {desktop && helpOpen && <ShortcutsHelp onClose={() => setHelpOpen(false)} />}
          <EditorHost />
          <Intro />
          <PushPrompt />
        </>
      )}

      <ConfirmHost />
      <div
        className="toast-region fixed left-1/2 -translate-x-1/2 w-[calc(100%-40px)] max-w-[440px] z-[110] space-y-2 pointer-events-none bottom-[calc(96px+env(safe-area-inset-bottom,0px))]"
        role="status"
        aria-live="polite"
      >
        {toasts.map((t) => {
          const Icon = TOAST_ICON[t.type] || CircleCheck
          return (
            <div
              key={t.id}
              className="sheet-in px-4 py-3 t-small t-strong bg-[var(--text-1)] text-[var(--bg-app)] flex items-center gap-3"
            >
              <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1">{tidyText(t.text)}</span>
              {t.action && (
                <button
                  type="button"
                  onClick={t.action.onClick}
                  className="pointer-events-auto shrink-0 -my-1.5 -mr-2 min-h-11 px-3 t-strong underline underline-offset-4 decoration-2 cursor-pointer"
                >
                  {t.action.label}
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

/** `/atividades?tipo=…` (rota antiga) passa a abrir Explorar com a mesma categoria. */
const LegacyActivities: React.FC = () => {
  const { search } = useLocation()
  return <Navigate to={`/${search}`} replace />
}

export const App: React.FC = () => (
  <AppProvider>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <AppShell />
    </BrowserRouter>
  </AppProvider>
)

export default App
