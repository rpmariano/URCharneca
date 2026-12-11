import React, { useEffect, useMemo, useState } from 'react'
import { confirmAction } from '../components/ConfirmHost'
import { useLocation, useNavigate } from 'react-router-dom'
import { CheckCheck, ChevronRight, Pin, PinOff, Plus, Trash2 } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { formatShortDate } from '../utils/formatters'
import { openCreateNotice } from '../utils/appEvents'
import { PersonAvatar } from '../components/PersonAvatar'
import { Button, DateBlock, EmptyState, PageHeader, Segmented, Tag } from '../components/ui'
import { HeaderButton } from '../components/AppHeader'
import { formatNoticeEvent, noticeEventDate, noticeRelatedEvent, withoutLeadingDate } from '../utils/noticeEventDate'
import { BP, useMediaQuery } from '../layout/useMediaQuery'
import { raceDisplayTitle, tidyText } from '../utils/display'
import { groupNoticesByDate, localDay, visibleNotices } from '../utils/noticeGroups'

/** Comunicados da equipa (/comunicados), em lista tipo caixa de entrada. Só administradores publicam. */
export const NotificationsPage: React.FC = () => {
  const {
    notifications,
    races,
    events,
    currentUser,
    isAdminView,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    togglePinNotification,
  } = useApp()
  const location = useLocation()
  const navigate = useNavigate()
  const focusId = (location.state as { focusId?: string } | null)?.focusId
  const [filter, setFilterState] = useState<'all' | 'unread'>('all')
  // Abertos enquanto se está em "Por ler": ficam na lista até se sair do separador
  const [keptIds, setKeptIds] = useState<ReadonlySet<string>>(() => new Set())
  const setFilter = (f: 'all' | 'unread') => {
    setFilterState(f)
    setKeptIds(new Set())
  }
  const [expanded, setExpanded] = useState<string | null>(focusId || null)

  useEffect(() => {
    if (focusId) document.getElementById(`notice-${focusId}`)?.scrollIntoView({ block: 'center' })
  }, [focusId])

  // Agrupados por data (fixados no topo)
  const groups = useMemo(
    () => groupNoticesByDate(visibleNotices(notifications, filter, currentUser.id, keptIds)),
    [notifications, filter, currentUser.id, keptIds]
  )
  const unread = notifications.filter((n) => !n.read_by.includes(currentUser.id)).length
  // Ecrã largo (>= 1024 px): lista à esquerda e o comunicado aberto à direita, em vez de expandir na lista
  const wide = useMediaQuery(BP.lg)
  const selected = wide ? notifications.find((n) => n.id === expanded) : undefined
  const selectedEv = selected ? noticeEventDate(selected, races, events) : undefined

  const actionsFor = (n: (typeof notifications)[number]) => {
    const related = n.related_race_id ? races.find((r) => r.id === n.related_race_id) : undefined
    // Treinos, reuniões e eventos: botão para o próprio evento, como nas provas
    const relatedEvent = related ? undefined : noticeRelatedEvent(n, events)
    if (!related && !relatedEvent && !isAdminView) return null
    return (
      <>
        {related && (
          <Button size="sm" variant="secondary" onClick={() => navigate(`/prova/${related.id}`)} className="max-w-full">
            <span className="truncate">{raceDisplayTitle(related)}</span> <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </Button>
        )}
        {relatedEvent && (
          <Button size="sm" variant="secondary" onClick={() => navigate(`/evento/${relatedEvent.id}`)} className="max-w-full">
            <span className="truncate">{tidyText(relatedEvent.title)}</span> <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
          </Button>
        )}
        {isAdminView && (
          <>
            <Button size="sm" variant="secondary" onClick={() => togglePinNotification(n.id)}>
              {n.pinned ? <PinOff className="w-4 h-4" aria-hidden="true" /> : <Pin className="w-4 h-4" aria-hidden="true" />}
              {n.pinned ? 'Desafixar' : 'Fixar'}
            </Button>
            <Button size="sm" variant="danger" onClick={async () => (await confirmAction({ title: 'Remover este comunicado?', details: ['Deixa de aparecer a toda a equipa.'], confirmLabel: 'Remover' })) && deleteNotification(n.id)}>
              <Trash2 className="w-4 h-4" aria-hidden="true" /> Remover
            </Button>
          </>
        )}
      </>
    )
  }

  const content = (
    <>
      <Segmented
        label="Filtrar comunicados"
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'all', label: `Todos (${notifications.length})` },
          { value: 'unread', label: `Por ler (${unread})` },
        ]}
      />

      {unread > 0 && (
        <Button size="sm" variant="ghost" onClick={markAllNotificationsRead} className="-ml-4">
          <CheckCheck className="w-4 h-4" aria-hidden="true" /> Marcar todos como lidos
        </Button>
      )}

      {groups.length === 0 ? (
        <EmptyState
          title={filter === 'unread' ? 'Está tudo lido' : 'Sem comunicados'}
          text={filter === 'unread' ? 'Não tens comunicados por ler.' : 'Os avisos da equipa vão aparecer aqui.'}
          action={filter === 'unread' ? 'Ver todos' : undefined}
          onAction={() => setFilter('all')}
        />
      ) : (
        groups.map((g, gi) => (
          <section key={g.label} aria-labelledby={`notice-group-${gi}`} className="space-y-2">
            <h2 id={`notice-group-${gi}`} className="t-heading text-[var(--text-1)]">
              {g.label}
            </h2>
            <div className="rule-list">
          {g.items.map((n) => {
            const isUnread = !n.read_by.includes(currentUser.id)
            const isOpen = expanded === n.id
            const actions = !wide && isOpen ? actionsFor(n) : null
            // Treino, evento ou prova: em evidência a data do próprio evento, não a do comunicado
            const ev = noticeEventDate(n, races, events)
            return (
              <article key={n.id} id={`notice-${n.id}`}>
                <button
                  type="button"
                  aria-expanded={wide ? undefined : isOpen}
                  aria-controls={wide ? 'notice-detail' : undefined}
                  aria-current={wide && isOpen ? 'true' : undefined}
                  onClick={() => {
                    setExpanded(isOpen && !wide ? null : n.id)
                    if (filter === 'unread' && isUnread) setKeptIds((prev) => new Set(prev).add(n.id))
                    markNotificationRead(n.id)
                  }}
                  className={`row-link w-full py-3 grid grid-cols-[52px_minmax(0,1fr)_auto] gap-3.5 items-start text-left cursor-pointer ${
                    wide ? 'px-3 -mx-3' : ''
                  } ${wide && isOpen ? '!bg-[var(--run)] [--text-1:#ffffff] [--text-2:#ffffff] [--text-3:#dfe8f3] [--link:#ffffff] [--focus:#ffffff]' : ''}`}
                >
                  <DateBlock date={ev?.date ?? localDay(n.created_at)} color={wide && isOpen ? '#ffffff' : isUnread ? undefined : 'var(--text-1)'} />
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[16px] leading-snug text-[var(--text-1)] ${isUnread ? 'font-bold' : 'font-semibold'}`}>{tidyText(n.title)}</span>
                    {ev && <span className="block t-small t-strong text-[var(--text-1)]">{formatNoticeEvent(ev)}</span>}
                    <span
                      className={`t-small text-[var(--text-2)] whitespace-pre-line ${isOpen && !wide ? 'block pt-1' : 'line-clamp-2'}`}
                    >
                      {tidyText(ev ? withoutLeadingDate(n.message) : n.message)}
                    </span>
                    <span className="flex flex-wrap items-center gap-x-1.5 t-small text-[var(--text-3)] pt-1">
                      {n.pinned && <span className="shrink-0 t-strong text-[var(--text-1)]">Fixado ·</span>}
                      {/* Com data de evento, a data de publicação fica visível mas discreta, para não se confundir */}
                      <span className="min-w-0 break-words">
                        {n.created_by_name}
                        {ev ? ` · publicado ${formatShortDate(localDay(n.created_at))}` : ''}
                      </span>
                      {!ev && <span className="sr-only">, {formatShortDate(localDay(n.created_at))}</span>}
                    </span>
                  </span>
                  {isUnread ? <Tag tone="danger">Novo</Tag> : <span aria-hidden="true" />}
                </button>
                {actions && <div className="flex flex-wrap gap-2 pb-4 pl-[66px]">{actions}</div>}
              </article>
            )
          })}
            </div>
          </section>
        ))
      )}
    </>
  )

  return (
    // page-read: coluna de leitura (720 px); em ecrã largo page-wide com lista + detalhe (layout/responsive.css)
    <div className={`${wide ? 'page-wide' : 'page-read'} px-5 pb-28 space-y-5`}>
      <PageHeader
        title="Comunicados"
        action={
          isAdminView ? (
            <HeaderButton accent label="Novo comunicado" onClick={() => openCreateNotice()}>
              <Plus className="w-7 h-7" strokeWidth={2.75} aria-hidden="true" />
            </HeaderButton>
          ) : undefined
        }
      />

      {wide ? (
        <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-8 items-start">
          <div className="min-w-0 space-y-5">{content}</div>
          <article
            id="notice-detail"
            aria-live="polite"
            aria-label="Comunicado aberto"
            className="card-raised p-6 space-y-4 sticky top-[calc(var(--app-header-h)+20px)] max-h-[calc(100dvh-var(--app-header-h)-40px)] overflow-y-auto"
          >
            {selected ? (
              <>
                <div className="flex items-center gap-3">
                  <PersonAvatar name={selected.created_by_name} size={44} />
                  <div className="min-w-0 t-small text-[var(--text-3)]">
                    <div className="flex items-center gap-1.5">
                      {selected.pinned && <Tag tone="neutral">Fixado</Tag>}
                      <span className="truncate t-strong text-[var(--text-2)]">{selected.created_by_name}</span>
                    </div>
                    <div>Publicado {formatShortDate(localDay(selected.created_at))}</div>
                  </div>
                </div>
                <h2 className="t-title text-[var(--text-1)]">{tidyText(selected.title)}</h2>
                {selectedEv && (
                  <div className="flex items-center gap-3">
                    <DateBlock date={selectedEv.date} />
                    <span className="t-body t-strong text-[var(--text-1)]">{formatNoticeEvent(selectedEv)}</span>
                  </div>
                )}
                <p className="t-body text-[var(--text-1)] whitespace-pre-line max-w-[65ch]">{tidyText(selectedEv ? withoutLeadingDate(selected.message) : selected.message)}</p>
                {actionsFor(selected) && <div className="flex flex-wrap gap-2 pt-2">{actionsFor(selected)}</div>}
              </>
            ) : (
              <p className="t-body text-[var(--text-2)] py-6">Escolhe um comunicado na lista para o ler aqui.</p>
            )}
          </article>
        </div>
      ) : (
        content
      )}
    </div>
  )
}
