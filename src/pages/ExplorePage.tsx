import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useRaceOpener } from '../layout/useRaceOpener'
import { ChevronLeft, ChevronRight, Flag, Plus, SlidersHorizontal, Sparkles, X } from 'lucide-react'
import { useApp } from '../context/AppContext'
import type { ActivityKind, Race, TeamEvent } from '../types'
import { addDaysISO, formatLongDate, formatShortDate, getUpcomingBirthdays, plural } from '../utils/formatters'
import { todayISO } from '../utils/dates'
import { formatNoticeEvent, isNoticeEventPast, noticeBody, noticeEventDate } from '../utils/noticeEventDate'
import { localDay } from '../utils/noticeGroups'
import { useOpenRaces } from '../utils/openRaces'
import { isMyRegistration, nextForMe, splitNext } from '../utils/nextForMe'
import { useNow } from '../utils/useNow'
import { useDesktopShell } from '../layout/useDesktopShell'
import { BP, useMediaQuery } from '../layout/useMediaQuery'
import { useScrollingDown } from '../layout/useScrollRetract'
import { openCreateRace } from '../utils/appEvents'
import { EventListItem, RaceListItem, TrophyStageRow } from '../components/ActivityItems'
import { isDistanceTbd, raceDisplayTitle, tidyText } from '../utils/display'
import { clubName } from '../utils/display'
import { NextForMe } from '../components/NextForMe'
import { CreateMenuSheet } from '../components/CreateMenuSheet'
import { CATEGORIA_LABELS, EVENT_TYPE_LABELS } from '../types'
import { Sheet } from '../components/Sheet'
import { PersonAvatar } from '../components/PersonAvatar'
import {
  Button,
  DateBlock,
  EmptyState,
  Field,
  IconButton,
  KIND_ICON,
  KIND_SINGULAR,
  KindMark,
  SearchPill,
  SectionTitle,
  SheetHeader,
  Tag,
  inputClass,
  kindOfEvent,
} from '../components/ui'
import { AppHeader, HeaderButton } from '../components/AppHeader'
import { PushBanner } from '../components/PushPrompt'

type DateRange = 'upcoming' | 'week' | 'month' | 'past' | 'custom'
type Category = 'all' | 'provas' | ActivityKind

const KINDS: ActivityKind[] = ['trofeu_cascais', 'equipa', 'individual', 'training', 'event']
const RACE_KINDS: ActivityKind[] = ['trofeu_cascais', 'equipa', 'individual']
const MONTHS = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

const CATEGORIES: Array<{ value: Category; label: string; icon: typeof Sparkles }> = [
  { value: 'all', label: 'Destaques', icon: Sparkles },
  { value: 'provas', label: 'Provas', icon: Flag },
  { value: 'training', label: 'Treinos', icon: KIND_ICON.training },
  { value: 'event', label: 'Eventos', icon: KIND_ICON.event },
]

/** Submenu de Provas */
const RACE_SUBMENU: Array<{ value: Category; label: string; icon: typeof Sparkles }> = [
  { value: 'provas', label: 'Todas', icon: Flag },
  { value: 'trofeu_cascais', label: 'Troféu', icon: KIND_ICON.trofeu_cascais },
  { value: 'equipa', label: 'Clube', icon: KIND_ICON.equipa },
  { value: 'individual', label: 'Comunidade', icon: KIND_ICON.individual },
]

/** `hint` com um número: até que dia vai o intervalo, a contar de hoje. */
const RANGES: Array<{ value: DateRange; label: string; hint: string | number }> = [
  { value: 'upcoming', label: 'Próximas', hint: 'De hoje em diante' },
  { value: 'week', label: 'Próximos 7 dias', hint: 7 },
  { value: 'month', label: 'Próximos 30 dias', hint: 30 },
  { value: 'past', label: 'Passadas', hint: 'Atividades já realizadas' },
  { value: 'custom', label: 'Intervalo de datas', hint: 'Escolher o início e o fim' },
]

/** Explicação curta de cada categoria, mostrada por baixo do título da lista. */
const CATEGORY_HELP: Partial<Record<Category, string>> = {
  provas: 'Todas as provas: do Troféu de Cascais, do clube e da comunidade.',
  trofeu_cascais: CATEGORIA_LABELS.trofeu_cascais.desc,
  equipa: CATEGORIA_LABELS.equipa.desc,
  individual: CATEGORIA_LABELS.individual.desc,
  training: 'Treinos da equipa. Diz se vais para o treinador saber quantos são.',
  event: `${EVENT_TYPE_LABELS.social.label} e ${EVENT_TYPE_LABELS.meeting.label.toLowerCase()}: marca a tua presença.`,
}

type Item =
  | { kind: ActivityKind; date: string; time: string; id: string; race: Race; event?: undefined }
  | { kind: ActivityKind; date: string; time: string; id: string; event: TeamEvent; race?: undefined }

/** Lê `?tipo=` (all | provas | trofeu_cascais | equipa | individual | training | event) */
const parseCategory = (param: string | null): Category => {
  if (param === 'provas') return 'provas'
  return (KINDS as string[]).includes(param || '') ? (param as ActivityKind) : 'all'
}

/** Lista em grelha (container query): 1 coluna no telemóvel, 2 colunas com >= 740 px úteis (só no computador). */
const LIST_GRID = 'rule-list grid grid-cols-1 @min-[740px]:grid-cols-2 @min-[740px]:gap-x-8'

const kindsOf = (c: Category): ActivityKind[] => (c === 'all' ? KINDS : c === 'provas' ? RACE_KINDS : [c])

/**
 * Explorar: pesquisa, categorias, filtros por data e calendário.
 * Em "Destaques" mostra comunicados, próximas provas (carrossel), próximo evento, treinos e aniversários.
 */
export const ExplorePage: React.FC = () => {
  const {
    races,
    events,
    registrations,
    notifications,
    profiles,
    canViewTeamPersonalData,
    youthAthletes,
    trofeuSeasons,
    pendingDorsalAthletesCount,
    currentUser,
    isAdminView,
    unreadNotificationsCount,
    markNotificationRead,
  } = useApp()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const today = todayISO()

  const category = parseCategory(params.get('tipo'))
  const { open: openRaces, fresh: freshRaces } = useOpenRaces()
  const desktop = useDesktopShell() // no computador, as categorias estão na barra lateral
  // Computador largo (>= 1280 px, já com a barra lateral): calendário sempre visível numa coluna lateral fixa
  const wideDesktop = useMediaQuery(BP.xl)
  const sideCalendar = desktop && wideDesktop
  // Telemóvel: ao descer, a pesquisa, as categorias e o botão do calendário recolhem; voltam ao subir
  const scrollingDown = useScrollingDown(!desktop, 220)
  // O calendário abre com o botão do topo (em todos os ecrãs); de outra página chega-se com ?calendario=1
  const isRaceCategory = category === 'provas' || RACE_KINDS.includes(category as ActivityKind)
  const setCategory = (next: Category) => {
    const p = new URLSearchParams(params)
    if (next === 'all') p.delete('tipo')
    else p.set('tipo', next)
    setParams(p, { replace: true })
    window.scrollTo({ top: 0 })
  }

  const [range, setRange] = useState<DateRange>('upcoming')
  const [from, setFrom] = useState(today)
  const [to, setTo] = useState(addDaysISO(today, 30))
  const [query, setQuery] = useState('')
  const [selectedDay, setSelectedDay] = useState<string | null>(null)
  const [calendarOpen, setCalendarOpen] = useState(() => params.get('calendario') === '1')
  useEffect(() => {
    if (params.get('calendario') !== '1') return
    setCalendarOpen(true)
    const p = new URLSearchParams(params)
    p.delete('calendario')
    setParams(p, { replace: true })
  }, [params, setParams])
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [cursor, setCursor] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }))

  const openRaceWithMotion = useRaceOpener()
  const openRace = (id: string) => openRaceWithMotion(id)
  const openEvent = (id: string) => navigate(`/evento/${id}`)

  // Todas as atividades filtradas por categoria e pesquisa (sem filtro de data → usadas no calendário)
  const typed = useMemo<Item[]>(() => {
    const q = query.trim().toLowerCase()
    const match = (...fields: Array<string | undefined>) => !q || fields.some((f) => f?.toLowerCase().includes(q))
    const active = kindsOf(category)
    const items: Item[] = []
    for (const r of races) {
      if (r.id.startsWith('trofeu-hist-')) continue // o histórico das épocas anteriores está em Troféu de Cascais
      if (active.includes(r.category) && match(r.title, r.location, ...r.distances)) {
        items.push({ kind: r.category, date: r.date, time: r.start_time, id: `r-${r.id}`, race: r })
      }
    }
    for (const e of events) {
      const k = kindOfEvent(e)
      if (active.includes(k) && match(e.title, e.location, e.workout_plan)) {
        items.push({ kind: k, date: e.date, time: e.time, id: `e-${e.id}`, event: e })
      }
    }
    return items.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
  }, [races, events, category, query])

  const rangeBounds = (r: DateRange): [string, string] => {
    switch (r) {
      case 'week':
        return [today, addDaysISO(today, 7)]
      case 'month':
        return [today, addDaysISO(today, 30)]
      case 'past':
        return ['0000-00-00', addDaysISO(today, -1)]
      case 'custom':
        return [from || '0000-00-00', to || '9999-12-31']
      default:
        return [today, '9999-12-31']
    }
  }
  const countFor = (r: DateRange) => {
    const [a, b] = rangeBounds(r)
    return typed.filter((i) => i.date >= a && i.date <= b).length
  }

  const list = useMemo(() => {
    const [a, b] = rangeBounds(range)
    const filtered = selectedDay ? typed.filter((i) => i.date === selectedDay) : typed.filter((i) => i.date >= a && i.date <= b)
    return range === 'past' && !selectedDay ? [...filtered].reverse() : filtered
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typed, selectedDay, range, from, to, today])

  const grouped = useMemo(() => {
    const map = new Map<string, Item[]>()
    for (const i of list) {
      const key = i.date.slice(0, 7)
      map.set(key, [...(map.get(key) || []), i])
    }
    return [...map.entries()]
  }, [list])

  const dayKinds = useMemo(() => {
    const map = new Map<string, Set<ActivityKind>>()
    for (const i of typed) {
      if (!map.has(i.date)) map.set(i.date, new Set())
      map.get(i.date)!.add(i.kind)
    }
    return map
  }, [typed])

  const calendarDays = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1)
    const offset = (first.getDay() + 6) % 7 // segunda = 0
    const start = addDaysISO(`${cursor.y}-${String(cursor.m + 1).padStart(2, '0')}-01`, -offset)
    const daysInMonth = new Date(cursor.y, cursor.m + 1, 0).getDate()
    const total = Math.ceil((offset + daysInMonth) / 7) * 7
    return Array.from({ length: total }, (_, i) => {
      const date = addDaysISO(start, i)
      return { date, inMonth: Number(date.slice(5, 7)) === cursor.m + 1 }
    })
  }, [cursor])

  // Uma só paragem de Tab nos dias: o último com foco, o escolhido, hoje ou o dia 1 do mês mostrado
  const [focusDay, setFocusDay] = useState('')
  const daysRef = useRef<HTMLDivElement>(null)
  const moveFocus = useRef(false)
  const monthPrefix = `${cursor.y}-${String(cursor.m + 1).padStart(2, '0')}`
  const tabDay = [focusDay, selectedDay, today].find((d) => d?.startsWith(monthPrefix)) ?? `${monthPrefix}-01`
  useEffect(() => {
    if (!moveFocus.current) return
    moveFocus.current = false
    daysRef.current?.querySelector<HTMLElement>(`[data-date="${focusDay}"]`)?.focus()
  }, [focusDay])
  const onDayKey = (e: React.KeyboardEvent, date: string) => {
    const weekday = (new Date(`${date}T12:00:00`).getDay() + 6) % 7 // segunda = 0
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday }
    if (!(e.key in steps)) return
    e.preventDefault()
    if (steps[e.key] === 0) return
    const next = addDaysISO(date, steps[e.key])
    moveFocus.current = true
    setCursor({ y: Number(next.slice(0, 4)), m: Number(next.slice(5, 7)) - 1 })
    setFocusDay(next)
  }

  const shiftMonth = (delta: number) =>
    setCursor(({ y, m }) => {
      const d = new Date(y, m + delta, 1)
      return { y: d.getFullYear(), m: d.getMonth() }
    })

  const clearFilters = () => {
    setRange('upcoming')
    setQuery('')
    setSelectedDay(null)
    setCategory('all')
  }

  const dateFilterActive = range !== 'upcoming' || Boolean(selectedDay)
  // Com o calendário na coluna lateral os Destaques continuam visíveis (só um dia escolhido os troca pela lista)
  const calendarShown = sideCalendar || calendarOpen
  const showHighlights = category === 'all' && !query.trim() && !dateFilterActive && (sideCalendar || !calendarOpen)
  const toggleCalendar = () => {
    setCalendarOpen((v) => !v)
    if (calendarOpen) setSelectedDay(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }  // Calendário aberto: escolher outro menu ou opção fora dele (categoria, pesquisa, filtros, criar) fecha-o
  const closeCalendar = () => {
    if (!calendarOpen) return
    setCalendarOpen(false)
    setSelectedDay(null)
  }
  const prevCategory = useRef(category)
  useEffect(() => {
    if (prevCategory.current === category) return
    prevCategory.current = category
    closeCalendar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category])


  // ----- Dados dos Destaques -----
  const upcomingRaces = useMemo(
    () =>
      races
        .filter((r) => r.date >= today)
        .sort((a, b) => `${a.date} ${a.start_time}`.localeCompare(`${b.date} ${b.start_time}`))
        .slice(0, 5),
    [races, today]
  )
  const upcomingEvents = useMemo(
    () => events.filter((e) => e.date >= today).sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)),
    [events, today]
  )
  // "A seguir para ti": o próximo treino, evento ou prova da pessoa abre a página; o que lá está não se repete em baixo
  const now = useNow()
  const mine = useMemo(() => {
    const childIds = new Set(youthAthletes.filter((c) => c.associated_adult_ids.includes(currentUser.id)).map((c) => c.id))
    return splitNext(nextForMe({ races, registrations, events, userId: currentUser.id, childIds, now }))
  }, [races, registrations, events, youthAthletes, currentUser.id, now])
  const shownAbove = new Set([mine.first?.id, mine.then?.id])
  const nextEvent = upcomingEvents.find((e) => e.type !== 'training' && !shownAbove.has(e.id)) || null
  const nextTrainings = upcomingEvents.filter((e) => e.type === 'training' && !shownAbove.has(e.id)).slice(0, 3)

  // Comunicados de treinos, eventos e provas que já aconteceram saem daqui (ficam no histórico, em Comunicados)
  const topNotice = useMemo(
    () =>
      notifications
        .filter((n) => !isNoticeEventPast(noticeEventDate(n, races, events), now))
        .sort(
        (a, b) =>
          Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
          Number(!b.read_by.includes(currentUser.id)) - Number(!a.read_by.includes(currentUser.id)) ||
          b.created_at.localeCompare(a.created_at)
      )[0] || null,
    [notifications, currentUser.id, races, events, now]
  )
  const topNoticeEvent = topNotice ? noticeEventDate(topNotice, races, events) : undefined

  // Atletas (com a base de dados ligada) não recebem datas de nascimento de terceiros: esconde-se
  const birthdays = useMemo(
    () =>
      !canViewTeamPersonalData
        ? []
        : getUpcomingBirthdays(
        [
          ...profiles.map((p) => ({ id: p.id, name: p.name, birth_date: p.birth_date, isChild: false })),
          ...youthAthletes.map((c) => ({ id: c.id, name: c.name, birth_date: c.birth_date, isChild: true })),
        ],
        5,
        today
      ).filter((b) => b.daysAway <= 30),
    [canViewTeamPersonalData, profiles, youthAthletes, today]
  )

  const adminPending = useMemo(() => {
    if (!isAdminView) return 0
    const ids = new Set(races.filter((r) => r.date >= today).map((r) => r.id))
    return registrations.filter((r) => ids.has(r.race_id) && r.status === 'interested').length
  }, [isAdminView, races, registrations, today])

  const openTrofeuSeason = useMemo(() => trofeuSeasons.find((s) => s.status === 'open') || trofeuSeasons[0], [trofeuSeasons])
  const urcOpenStanding = useMemo(
    () => openTrofeuSeason?.club_standings.find((c) => c.is_urc),
    [openTrofeuSeason]
  )
  const urcPastStanding = useMemo(
    () => trofeuSeasons.find((s) => s.season === '2025/2026')?.club_standings.find((c) => c.is_urc),
    [trofeuSeasons]
  )

  // ----- Pista: prova em destaque, etapas do Troféu e classificação -----
  // Sem nada marcado para a pessoa, o destaque é a próxima prova com inscrições abertas; sem nenhuma, a próxima por data
  const heroRace = mine.first ? undefined : (openRaces[0] ?? upcomingRaces[0])
  const shownRaceId = [mine.first, mine.then].find((i) => i?.kind === 'race')?.id ?? heroRace?.id
  const otherOpenRaces = openRaces.filter((r) => r.id !== heroRace?.id)
  const heroMine = registrations.some(
    (r) => heroRace && r.race_id === heroRace.id && r.status !== 'cancelled' && isMyRegistration(r, currentUser.id, new Set())
  )
  const heroOpen = Boolean(heroRace && openRaces.some((r) => r.id === heroRace.id))
  const nextStages = useMemo(
    () =>
      races
        .filter((r) => r.category === 'trofeu_cascais' && r.date >= today && r.id !== shownRaceId)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 3),
    [races, today, shownRaceId]
  )
  // "Próximas provas": as que não são do Troféu (essas estão em "A seguir no Troféu")
  // nem as que já estão em "Mais inscrições abertas" (não repetir a mesma prova duas vezes)
  const nextOtherRaces = upcomingRaces.filter(
    (r) => r.category !== 'trofeu_cascais' && r.id !== shownRaceId && !otherOpenRaces.some((o) => o.id === r.id)
  )
  const topClubs = useMemo(
    () => [...(openTrofeuSeason?.club_standings ?? [])].sort((a, b) => a.pos - b.pos).slice(0, 5),
    [openTrofeuSeason]
  )

  /** Faixa escura "A equipa no Troféu" (telemóvel e computador estreito) */
  // Entrada para a classificação geral do Troféu: título claro, lugar da equipa em destaque e ação explícita
  const trofeuBand = (
    <button
      type="button"
      onClick={() => navigate('/trofeu')}
      className="block-band on-band w-full grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 py-4 text-left cursor-pointer hover:bg-[var(--band-bg-hover)]"
    >
      <span className="min-w-0">
        <span className="block font-display font-extrabold text-[21px] leading-[1.1] text-[#ffffff]">Classificação geral do Troféu</span>
        <span className="block text-[15px] text-[#dfe6f0] mt-1">
          {urcOpenStanding ? `U.R. Charneca com ${urcOpenStanding.total} pontos` : 'Clubes e atletas, época a época'}
        </span>
        {isAdminView && pendingDorsalAthletesCount > 0 && (
          <span className="block t-small t-strong text-[var(--band-accent)] mt-1">
            {pendingDorsalAthletesCount} {plural(pendingDorsalAthletesCount, 'atleta aguarda', 'atletas aguardam')} nº de dorsal
          </span>
        )}
      </span>
      {urcOpenStanding && (
        <span className="num font-black text-[48px] leading-none text-[var(--band-accent)] whitespace-nowrap" aria-label={`${urcOpenStanding.pos}.º lugar`}>
          {urcOpenStanding.pos}.º
        </span>
      )}
      <span className="col-span-2 mt-3 pt-3 border-t border-[#ffffff]/20 flex items-center justify-between gap-2 text-[15px] t-strong text-[var(--band-accent)]">
        Ver classificação geral
        <ChevronRight className="w-5 h-5 shrink-0" aria-hidden="true" />
      </span>
      {urcPastStanding && <span className="sr-only">. Em 2025/26 ficou em {urcPastStanding.pos}.º</span>}
    </button>
  )

  /** Marcador escuro com o top 5 dos clubes (coluna lateral no computador largo) */
  const trofeuBoard = (
    <aside aria-labelledby="explore-trofeu-h" className="scope-dark on-band px-6 pt-7 pb-5 space-y-4">
      <div className="space-y-1.5">
        <h2 id="explore-trofeu-h" className="t-display !text-[34px] text-[var(--text-1)]">Troféu de Cascais</h2>
        <p className="t-small text-[var(--text-3)]">Clubes, época {openTrofeuSeason?.season ?? ''}.</p>
      </div>
      {topClubs.length > 0 && (
        <div>
          <div className="grid grid-cols-[44px_minmax(0,1fr)_auto] gap-3 py-2 t-label text-[var(--text-3)] border-b-2 border-[var(--text-1)]" aria-hidden="true">
            <span>Lugar</span>
            <span>Clube</span>
            <span>Pontos</span>
          </div>
          <ol className="list-none m-0 p-0">
            {topClubs.map((c) => (
              <li
                key={c.team}
                aria-current={c.is_urc ? 'true' : undefined}
                className={`grid grid-cols-[44px_minmax(0,1fr)_auto] gap-3 items-center ${
                  c.is_urc ? 'block-gold -mx-6 px-6 min-h-[84px]' : 'min-h-[60px] border-b border-[var(--rule)]'
                }`}
              >
                <span className={`num ${c.is_urc ? 'text-[56px]' : c.pos === 1 ? 'text-[40px] text-[var(--band-accent)]' : 'text-[40px]'}`}>
                  {c.pos}
                  <span className="sr-only">.º</span>
                </span>
                <span className={`min-w-0 ${c.is_urc ? 'text-[18px] font-bold' : 'text-[15px] font-semibold'} leading-tight`}>{clubName(c.team, c.is_urc)}</span>
                <span className={`num-wide ${c.is_urc ? 'text-[40px] font-black' : 'text-[28px]'}`}>{c.total}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      <button
        type="button"
        onClick={() => navigate('/trofeu')}
        className="min-h-11 inline-flex items-center gap-1 t-body t-strong text-[var(--band-accent)] hover:underline underline-offset-4 cursor-pointer"
      >
        Ver a classificação completa <ChevronRight className="w-4 h-4" aria-hidden="true" />
      </button>
    </aside>
  )

  const listTitle = selectedDay
    ? formatLongDate(selectedDay)
    : query.trim()
    ? `Resultados para "${query.trim()}"`
    : category === 'all'
    ? 'Todas as atividades'
    : category === 'provas'
    ? 'Provas'
    : CATEGORIES.find((c) => c.value === category)?.label || KIND_SINGULAR[category]

  // Em computador largo vem depois da lista no DOM (ordem de foco) e a grelha põe-no na coluna da direita
  const calendar = calendarShown && (
    <section className={`card-raised p-4 space-y-3 ${sideCalendar ? '' : 'mt-5 sheet-in'}`} aria-label="Calendário">
      <div className="flex items-center justify-between gap-2">
        <IconButton label="Mês anterior" onClick={() => shiftMonth(-1)}>
          <ChevronLeft className="w-5 h-5" aria-hidden="true" />
        </IconButton>
        <h2 className="t-heading text-[var(--text-1)]">
          {MONTHS[cursor.m]} {cursor.y}
        </h2>
        <IconButton label="Mês seguinte" onClick={() => shiftMonth(1)}>
          <ChevronRight className="w-5 h-5" aria-hidden="true" />
        </IconButton>
      </div>
      <div className="grid grid-cols-7 text-center t-label t-strong text-[var(--text-2)] border-b-2 border-[var(--rule-strong)] pb-1.5" aria-hidden="true">
        {['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div
        ref={daysRef}
        className="grid grid-cols-7 gap-y-1"
        role="group"
        aria-label={`Dias de ${MONTHS[cursor.m]} ${cursor.y}. Usa as setas para mudar de dia.`}
      >
        {calendarDays.map(({ date, inMonth }) => {
          const ks = dayKinds.get(date)
          const selected = selectedDay === date
          const isToday = date === today
          return (
            <button
              key={date}
              type="button"
              onClick={() => setSelectedDay(selected ? null : date)}
              data-date={date}
              tabIndex={date === tabDay ? 0 : -1}
              onFocus={() => setFocusDay(date)}
              onKeyDown={(e) => onDayKey(e, date)}
              aria-current={isToday ? 'date' : undefined}
              aria-label={`${formatLongDate(date)}${ks ? `, ${ks.size} tipo(s) de atividade` : ', sem atividades'}`}
              aria-pressed={selected}
              className="min-h-11 flex flex-col items-center justify-center gap-1 cursor-pointer"
              style={{ outlineOffset: -1 }}
            >
              <span
                className={`w-9 h-8 flex items-center justify-center t-small t-num ${
                  selected
                    ? 'bg-[var(--run)] text-[var(--on-accent)] t-strong'
                    : isToday
                    ? 'border-2 border-[var(--text-1)] text-[var(--text-1)] t-strong'
                    : inMonth
                    ? ks
                      ? 'text-[var(--text-1)] t-strong'
                      : 'text-[var(--text-2)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                {Number(date.slice(8))}
              </span>
              <span className="flex gap-0.5 h-1.5" aria-hidden="true">
                {ks && [...ks].slice(0, 3).map((k) => <KindMark key={k} kind={k} size={6} />)}
              </span>
            </button>
          )
        })}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 t-label text-[var(--text-2)] pt-2 border-t border-[var(--rule)]">
        {KINDS.map((k) => (
          <span key={k} className="flex items-center gap-1.5">
            <KindMark kind={k} size={8} />
            {KIND_SINGULAR[k]}
          </span>
        ))}
      </div>
    </section>
  )

  return (
    <div className="pb-28">
      {/* Topo fixo: bloco azul com o título, a pesquisa e as categorias */}
      <AppHeader
        title="Explorar"
        collapsible={!desktop}
        retracted={scrollingDown}
        calendar={sideCalendar ? false : { open: calendarOpen, onToggle: toggleCalendar }}
        action={
          // "+" ao lado do calendário, no topo: as duas ações principais juntas
          isAdminView ? (
            <HeaderButton
              accent
              label="Criar"
              onClick={() => {
                closeCalendar()
                setCreateOpen(true)
              }}
            >
              <Plus className="w-6 h-6" strokeWidth={2.25} aria-hidden="true" />
            </HeaderButton>
          ) : undefined
        }
      >
        <div className={`on-blue px-5 pt-1 space-y-3 border-b-[3px] border-[var(--hdr-bg)] ${desktop ? 'pb-4' : 'pb-0'}`}>
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <SearchPill
                value={query}
                onChange={(v) => {
                  setQuery(v)
                  if (v.trim()) closeCalendar()
                }}
                placeholder="Pesquisar"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                closeCalendar()
                setFiltersOpen(true)
              }}
              aria-label={dateFilterActive ? 'Filtros (ativos)' : 'Filtros'}
              className={`relative h-12 px-3.5 border-2 border-[#ffffff] t-small t-strong inline-flex items-center gap-2 shrink-0 pressable ${
                dateFilterActive ? 'bg-[#ffffff] text-[#004c94]' : 'bg-transparent text-[#ffffff] hover:bg-[#ffffff]/15'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              Filtros
              {dateFilterActive && <span className="absolute -top-1.5 -right-1.5 w-3 h-3 bg-[var(--club-yellow)] border-2 border-[#004c94]" aria-hidden="true" />}
            </button>
          </div>
          {!desktop && (
            <div className="line-tabs" role="tablist" aria-label="Tipo de atividade">
              {CATEGORIES.map((o) => {
                const active = (isRaceCategory ? 'provas' : category) === o.value
                return (
                  <button
                    key={o.value}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setCategory(o.value === 'provas' && isRaceCategory ? category : o.value)}
                    className="line-tab"
                  >
                    {o.label}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </AppHeader>

      {/* Submenu de Provas: botões retos por baixo do bloco azul, ligadas ao separador Provas */}
      {isRaceCategory && !desktop && (
        <div className="pill-row px-5 py-3 border-b border-[var(--rule)]" role="group" aria-label="Tipo de prova">
          {RACE_SUBMENU.map((o) => (
            <button key={o.value} type="button" aria-pressed={category === o.value} onClick={() => setCategory(o.value)} className="pill">
              {o.label}
            </button>
          ))}
        </div>
      )}

      <PushBanner />

      {/* O que a pessoa tem a seguir, antes de tudo o resto */}
      {showHighlights && mine.first && <NextForMe first={mine.first} then={mine.then} desktop={desktop} onOpenRace={openRace} />}

      {/* Prova em destaque: bloco azul com a data em bloco dourado (só nos Destaques) */}
      {showHighlights && heroRace && (
        <section
          aria-label="Prova em destaque"
          className={`block-blue on-blue ${desktop ? 'px-10 pt-8 pb-9 mt-6 mx-0' : 'px-5 pt-4 pb-5'}`}
        >
          <div className={`flex items-stretch ${desktop ? 'gap-7' : 'gap-4'}`}>
            <DateBlock date={heroRace.date} size={desktop ? 'xl' : 'hero'} />
            <div className={`min-w-0 flex flex-col justify-center ${desktop ? 'gap-3' : 'gap-1.5'}`}>
              <h2 className={`t-title text-[var(--hdr-fg)] ${desktop ? '!text-[50px] !leading-none' : '!text-[28px] !font-extrabold'}`}>
                {raceDisplayTitle(heroRace)}
              </h2>
              <p className={`${desktop ? 'text-[17px]' : 'text-[15px]'} leading-[1.4] text-[var(--hdr-fg)] first-letter:uppercase`}>
                {formatShortDate(heroRace.date).split(',')[0]}, {heroRace.start_time}. {tidyText(heroRace.location)}
                {heroRace.distances.length > 0 && !isDistanceTbd(heroRace.distances) ? `, ${heroRace.distances.join(' · ')}` : ''}.
              </p>
              {heroOpen && <p className={`${desktop ? 'text-[17px]' : 'text-[15px]'} font-bold text-[var(--hdr-fg)]`}>Inscrições abertas.</p>}
            </div>
          </div>
          <Button
            variant="inverse"
            size="lg"
            className={desktop ? 'mt-7 w-[332px]' : 'mt-5 w-full'}
            onClick={() => openRaceWithMotion(heroRace.id, heroOpen && !heroMine ? { register: true } : undefined)}
          >
            {heroOpen && !heroMine ? 'Inscrever-me' : 'Ver a prova'}
          </Button>
        </section>
      )}

      <div className={`px-5 ${sideCalendar ? 'grid grid-cols-[minmax(0,1fr)_340px] gap-10 items-start' : ''}`}>
        {/* Calendário por cima da lista (telemóvel e computador estreito) */}
        {!sideCalendar && calendar}

        {/* Contentor (container query): as listas passam a 2 colunas quando há largura */}
        <div className="@container min-w-0 col-start-1 row-start-1">
        {showHighlights ? (
          <div className="space-y-10 pt-6">
            {adminPending > 0 && (
              <button type="button" onClick={() => navigate('/admin')} className="block-blue on-blue w-full p-4 flex items-center gap-4 text-left cursor-pointer">
                <span className="t-num text-[34px] font-extrabold leading-none" aria-hidden="true">{adminPending}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-[16px] font-bold">
                    {adminPending} {adminPending === 1 ? 'pedido de inscrição' : 'pedidos de inscrição'}
                  </span>
                  <span className="block t-small">À espera de confirmação do clube</span>
                </span>
                <ChevronRight className="w-5 h-5 shrink-0" aria-hidden="true" />
              </button>
            )}

            {/* Classificação do Troféu: no telemóvel não está no menu, por isso vem logo em cima */}
            {!sideCalendar && trofeuBand}

            {/* Provas com inscrições abertas (do clube e da comunidade), mesmo que sejam daqui a meses */}
            {otherOpenRaces.length > 0 && (
              <section aria-labelledby="explore-open-h">
                <div id="explore-open-h">
                  <SectionTitle
                    title={heroOpen ? 'Mais inscrições abertas' : 'Inscrições abertas'}
                    count={otherOpenRaces.filter((r) => freshRaces.some((f) => f.id === r.id)).length || undefined}
                    action="Ver todas"
                    onAction={() => setCategory('provas')}
                  />
                </div>
                <p className="t-small text-[var(--text-2)] pb-2">Provas novas para te inscreveres, mesmo daqui a uns meses.</p>
                <div className={LIST_GRID} role="list" aria-label="Provas com inscrições abertas">
                  {otherOpenRaces.slice(0, 3).map((r) => (
                    <div key={r.id} role="listitem">
                      <RaceListItem race={r} isNew={freshRaces.some((f) => f.id === r.id)} onOpen={() => openRace(r.id)} />
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Etapas do Troféu */}
            <section aria-labelledby="explore-stages-h">
              <div id="explore-stages-h">
                <SectionTitle title="A seguir no Troféu" action="Ver todas" onAction={() => setCategory('trofeu_cascais')} />
              </div>
              {nextStages.length > 0 ? (
                <div className="rule-list">
                  {nextStages.map((r) => (
                    <TrophyStageRow key={r.id} race={r} wide={desktop} onOpen={() => openRace(r.id)} />
                  ))}
                </div>
              ) : (
                <p className="rule-top pt-3 t-body text-[var(--text-2)]">{races.some((r) => r.category === 'trofeu_cascais' && r.id === shownRaceId) ? 'Não há mais etapas marcadas.' : 'Não há etapas marcadas.'}</p>
              )}
            </section>

            {/* Comunicados (sem nenhum, a secção não aparece) */}
            {topNotice && (
            <section>
              <SectionTitle
                title="Comunicados"
                count={unreadNotificationsCount > 0 ? unreadNotificationsCount : undefined}
                action="Ver todos"
                onAction={() => navigate('/comunicados')}
              />
              {topNotice ? (
                <button
                  type="button"
                  onClick={() => {
                    markNotificationRead(topNotice.id)
                    navigate('/comunicados', { state: { focusId: topNotice.id } })
                  }}
                  className="row-link rule-top w-full py-3 text-left grid grid-cols-[52px_minmax(0,1fr)] gap-3.5 items-start border-b border-[var(--rule)]"
                >
                  {/* Como em Comunicados: em evidência o dia do treino, evento ou prova; sem ele, o da publicação */}
                  <DateBlock date={topNoticeEvent?.date ?? localDay(topNotice.created_at)} />
                  <span className="min-w-0">
                    <span className="flex items-start gap-2">
                      <span className="text-[16px] font-bold leading-snug text-[var(--text-1)] line-clamp-2 flex-1">{tidyText(topNotice.title)}</span>
                      {!topNotice.read_by.includes(currentUser.id) && <Tag tone="danger">Novo</Tag>}
                    </span>
                    {topNoticeEvent && <span className="block t-small t-strong text-[var(--text-1)] mt-0.5">{formatNoticeEvent(topNoticeEvent)}</span>}
                    <span className="t-small text-[var(--text-2)] line-clamp-2 mt-0.5">
                      {tidyText(noticeBody(topNotice.message, Boolean(topNoticeEvent)))}
                    </span>
                    <span className="block t-small text-[var(--text-2)] mt-1.5">
                      {topNotice.pinned ? 'Fixado · ' : ''}
                      {topNotice.created_by_name}
                      {topNoticeEvent ? ` · publicado ${formatShortDate(localDay(topNotice.created_at))}` : ''}
                    </span>
                  </span>
                </button>
              ) : null}
            </section>
            )}

            {/* Próximas provas (clube e comunidade). Se as próximas já estão acima (Troféu ou inscrições abertas), não repete */}
            {(upcomingRaces.length === 0 || nextOtherRaces.length > 0) && (
            <section>
              <SectionTitle title="Próximas provas" action="Ver todas" onAction={() => setCategory('provas')} />
              {upcomingRaces.length === 0 ? (
                <EmptyState
                  text="Ainda não há provas agendadas."
                  action={isAdminView ? 'Criar prova' : 'Sugerir uma prova'}
                  onAction={() => openCreateRace()}
                />
              ) : (
                <div className={LIST_GRID} role="list" aria-label="Próximas provas">
                  {nextOtherRaces.slice(0, 4).map((r) => (
                    <div key={r.id} role="listitem">
                      <RaceListItem race={r} onOpen={() => openRace(r.id)} />
                    </div>
                  ))}
                </div>
              )}
            </section>
            )}

            {/* Próximo evento */}
            {nextEvent && (
              <section>
                <SectionTitle title="Próximo evento" action="Ver eventos" onAction={() => setCategory('event')} />
                <div className="rule-list">
                  <EventListItem event={nextEvent} onOpen={() => openEvent(nextEvent.id)} />
                </div>
              </section>
            )}

            {/* Treinos (sem treinos marcados, a secção não aparece) */}
            {nextTrainings.length > 0 && (
              <section>
                <SectionTitle title="Próximos treinos" action="Ver todos" onAction={() => setCategory('training')} />
                <div className={LIST_GRID}>
                  {nextTrainings.map((t) => (
                    <EventListItem key={t.id} event={t} compact showRsvp onOpen={() => openEvent(t.id)} />
                  ))}
                </div>
              </section>
            )}

            {/* Aniversários */}
            {birthdays.length > 0 && (
              <section>
                <SectionTitle title="Aniversários" />
                <div className="rule-list max-w-[720px]">
                  {birthdays.map((b) => (
                    <div key={b.id} className="flex items-center gap-4 min-h-14 py-2.5">
                      <PersonAvatar id={b.id} name={b.name} child={b.isChild} />
                      <div className="min-w-0 flex-1">
                        <div className="t-body t-strong text-[var(--text-1)] truncate">{b.name}</div>
                        <div className="t-small text-[var(--text-2)]">
                          {formatShortDate(b.date)} · faz {b.turning} anos
                        </div>
                      </div>
                      {b.daysAway === 0 ? (
                        <Tag tone="info">Hoje</Tag>
                      ) : (
                        <span className="t-small t-strong text-[var(--text-1)] shrink-0">{b.daysAway === 1 ? 'amanhã' : `em ${b.daysAway} dias`}</span>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {!isAdminView && (
              <section className="rule-top pt-4 space-y-3 max-w-[720px]">
                <h2 className="t-heading text-[var(--text-1)]">Conheces uma boa prova?</h2>
                <p className="t-body text-[var(--text-1)]">Sugere-a à equipa e combinem ir juntos.</p>
                <Button variant="secondary" onClick={() => openCreateRace()}>
                  Sugerir uma prova
                </Button>
              </section>
            )}
          </div>
        ) : (
          <div className="pt-6 space-y-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="t-title text-[var(--text-1)] first-letter:uppercase">{listTitle}</h2>
                <p className="t-small t-strong text-[var(--text-1)] mt-1">
                  {list.length} {list.length === 1 ? 'atividade' : 'atividades'}
                  {!selectedDay && ` · ${RANGES.find((r) => r.value === range)?.label.toLowerCase()}`}
                </p>
                {!query.trim() && !selectedDay && CATEGORY_HELP[category] && (
                  <p className="t-small text-[var(--text-2)] mt-2">{CATEGORY_HELP[category]}</p>
                )}
              </div>
              {selectedDay && (
                <Button variant="ghost" size="sm" onClick={() => setSelectedDay(null)}>
                  <X className="w-4 h-4" aria-hidden="true" /> Limpar dia
                </Button>
              )}
              {!selectedDay && !isAdminView && category === 'individual' && (
                <Button variant="secondary" size="sm" className="shrink-0" onClick={() => openCreateRace()}>
                  <Plus className="w-4 h-4" aria-hidden="true" /> Sugerir prova
                </Button>
              )}
            </div>

            {category === 'trofeu_cascais' && trofeuBand}
            {list.length === 0 ? (
              <EmptyState
                title="Sem resultados"
                text="Não há atividades com estes filtros. Experimenta outra categoria ou outro período."
                action="Limpar filtros"
                onAction={clearFilters}
              />
            ) : (
              grouped.map(([month, items]) => (
                <section key={month}>
                  {!selectedDay && (
                    <h2 className="t-heading text-[var(--text-1)] pb-2">
                      {MONTHS[Number(month.slice(5)) - 1]} {month.slice(0, 4)}
                    </h2>
                  )}
                  <div className={LIST_GRID}>
                    {items.map((i) => {
                      if (i.race) {
                        const id = i.race.id
                        return <RaceListItem key={i.id} race={i.race} isNew={freshRaces.some((f) => f.id === id)} onOpen={() => openRace(id)} />
                      }
                      const id = i.event.id
                      return <EventListItem key={i.id} event={i.event} onOpen={() => openEvent(id)} />
                    })}
                  </div>
                </section>
              ))
            )}
          </div>
        )}
        </div>
        {sideCalendar && (
          // A coluna estica até ao fim da linha da grelha: o marcador fica em cima e o calendário cola ao topo ao descer
          <div className="col-start-2 row-start-1 self-stretch pt-6 space-y-6">
            {showHighlights && trofeuBoard}
            <div className="sticky top-[calc(var(--app-header-h)+16px)]">{calendar}</div>
          </div>
        )}
      </div>

      {/* Filtros por data */}
      {filtersOpen && (
        <Sheet onClose={() => setFiltersOpen(false)} ariaLabel="Filtros">
          <SheetHeader title="Filtros" onClose={() => setFiltersOpen(false)} />
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            <h3 className="t-heading text-[var(--text-1)]">Quando</h3>
            <div role="radiogroup" aria-label="Período" className="rule-list">
              {RANGES.map((r) => {
                const on = range === r.value && !selectedDay
                return (
                  <button
                    key={r.value}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      setRange(r.value)
                      setSelectedDay(null)
                    }}
                    className="row-link w-full min-h-14 py-3 flex items-center gap-4 text-left cursor-pointer"
                  >
                    <span
                      className={`w-6 h-6 border-2 flex items-center justify-center shrink-0 ${on ? 'border-[var(--run)]' : 'border-[var(--border-card-strong)]'}`}
                      aria-hidden="true"
                    >
                      {on && <span className="w-3 h-3 bg-[var(--run)]" />}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block t-body t-strong text-[var(--text-1)]">{r.label}</span>
                      <span className="block t-small text-[var(--text-2)]">{typeof r.hint === 'number' ? `Até ${formatShortDate(addDaysISO(today, r.hint)).split(', ')[1]}` : r.hint}</span>
                    </span>
                  </button>
                )
              })}
            </div>
            {range === 'custom' && !selectedDay && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="De">
                  <input type="date" className={inputClass} value={from} onChange={(e) => setFrom(e.target.value)} />
                </Field>
                <Field label="Até">
                  <input type="date" className={inputClass} value={to} onChange={(e) => setTo(e.target.value)} />
                </Field>
              </div>
            )}
          </div>
          <div className="px-5 py-3 border-t-[3px] border-[var(--rule-strong)] flex items-center justify-between gap-4 shrink-0">
            <Button
              variant="ghost"
              onClick={() => {
                setRange('upcoming')
                setSelectedDay(null)
              }}
            >
              Limpar
            </Button>
            <Button onClick={() => setFiltersOpen(false)}>
              Mostrar {countFor(range)} {countFor(range) === 1 ? 'atividade' : 'atividades'}
            </Button>
          </div>
        </Sheet>
      )}

      {createOpen && <CreateMenuSheet onClose={() => setCreateOpen(false)} />}
    </div>
  )
}
