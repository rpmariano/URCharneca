import React, { useState } from 'react'
import { useApp } from '../context/AppContext'
import type { Race, TeamEvent } from '../types'
import { EVENT_TYPE_LABELS } from '../types'
import { getDaysFromReference } from '../utils/dates'
import { computeVanAllocation, formatShortDate } from '../utils/formatters'
import { myVanText } from '../utils/transport'
import { isMyRegistration } from '../utils/nextForMe'
import { myRegStates } from '../utils/myRegStates'
import { todayISO } from '../utils/dates'
import { raceDisplayTitle, raceTitleParts, tidyText } from '../utils/display'
import { DateBlock, KindMark, KIND_SINGULAR, Tag, kindOfEvent } from './ui'

/** Inscrições ativas do utilizador (e das crianças a seu cargo) numa prova */
export const useMyRaceRegs = (raceId: string) => {
  const { registrations, currentUser, youthAthletes } = useApp()
  const myChildIds = new Set(youthAthletes.filter((c) => c.associated_adult_ids.includes(currentUser.id)).map((c) => c.id))
  return registrations.filter((r) => r.race_id === raceId && r.status !== 'cancelled' && isMyRegistration(r, currentUser.id, myChildIds))
}

/** "Hoje", "Amanhã" ou "Faltam N dias" (até duas semanas); vazio para datas mais distantes ou passadas. */
export const countdownLabel = (date: string): string => {
  const days = getDaysFromReference(date)
  if (days < 0 || days > 14) return ''
  if (days === 0) return 'Hoje'
  if (days === 1) return 'Amanhã'
  return `Faltam ${days} dias`
}

/** Fotografia opcional da atividade (só quando existe `image_url`): miniatura quadrada; se falhar, desaparece. */
export const ActivityPhoto: React.FC<{ src?: string; className?: string }> = ({ src, className = 'w-16 h-16' }) => {
  const [failed, setFailed] = useState(false)
  if (!src || failed) return null
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className={`object-cover shrink-0 block bg-[var(--surface-raised)] ${className}`}
    />
  )
}

/**
 * Linha de uma atividade numa lista em grelha (sem cartão): bloco de data (ou o número da etapa), título,
 * linhas de informação, etiquetas e, se houver, a fotografia. A lista mãe desenha as réguas (`rule-list`).
 */
export const ActivityRow: React.FC<{
  date: string
  lead?: React.ReactNode
  title: string
  lines?: React.ReactNode[]
  tags?: React.ReactNode
  imageUrl?: string
  past?: boolean
  onOpen?: () => void
  footer?: React.ReactNode
  ariaLabel: string
}> = ({ date, lead, title, lines = [], tags, imageUrl, past, onOpen, footer, ariaLabel }) => (
  <div>
    <button
      type="button"
      onClick={onOpen}
      aria-label={ariaLabel}
      className="row-link w-full grid grid-cols-[52px_minmax(0,1fr)_auto] gap-3.5 items-center min-h-[88px] py-3 text-left"
    >
      {lead ?? <DateBlock date={date} color={past ? 'var(--text-1)' : undefined} />}
      <span className="min-w-0 flex flex-col items-start gap-1">
        <span className="t-item text-[var(--text-1)] line-clamp-2">{title}</span>
        {lines.filter(Boolean).map((l, i) => (
          <span key={i} className="t-small text-[var(--text-2)] max-w-full line-clamp-2">
            {l}
          </span>
        ))}
        {tags && <span className="flex flex-wrap gap-1.5 pt-0.5">{tags}</span>}
      </span>
      <ActivityPhoto src={imageUrl} />
    </button>
    {footer && <div className="pb-3 pl-[66px]">{footer}</div>}
  </div>
)

/** Etiqueta de prova nova (contador vermelho). */
const NewTag: React.FC = () => <Tag tone="danger">Nova</Tag>

const useRaceRowData = (race: Race) => {
  const { registrations, isAdminView, currentUser } = useApp()
  const regs = registrations.filter((r) => r.race_id === race.id && r.status !== 'cancelled')
  const mine = useMyRaceRegs(race.id)
  const van = computeVanAllocation(race, regs)
  const pending = regs.filter((r) => r.status === 'interested').length
  const countdown = countdownLabel(race.date)
  const past = race.date < todayISO()
  // Uma etiqueta por pessoa: a minha e a de cada criança a cargo, com o nome dela
  const myStates = myRegStates(mine, currentUser.id)
  const who =
    regs.length === 0
      ? mine.length > 0
        ? 'Já estás inscrito'
        : ''
      : `${regs.length} ${regs.length === 1 ? 'inscrito' : 'inscritos'}`
  // O meu lugar na carrinha: quem o tem não precisa de ler "carrinha cheia"; quem espera vê a posição numa etiqueta
  const myVan = past ? '' : myVanText(van, mine)
  const waiting = myVan.includes('espera') ? myVan : ''
  const vanText = myVan && !waiting ? myVan.replace('Com', 'com') : race.van_available ? (van.availableSeats > 0 ? `carrinha ${van.confirmedPassengers.length}/${van.capacity}` : 'carrinha cheia') : ''
  const title = raceDisplayTitle(race)
  // As etapas do Troféu são todas para crianças também: a etiqueta só distingue nas outras provas
  const forChildren = Boolean(race.open_to_children) && race.category !== 'trofeu_cascais'

  return {
    title,
    past,
    lines: [
      <>
        <span className="t-strong text-[var(--text-1)]">{race.start_time}</span>
        {` · ${tidyText(race.location)}`}
        {countdown && <span className="t-strong text-[var(--text-1)]">{` · ${countdown}`}</span>}
      </>,
      <>
        <KindMark kind={race.category} />{' '}
        {[KIND_SINGULAR[race.category], who, vanText].filter(Boolean).join(' · ')}
      </>,
    ],
    tags: (
      <>
        {myStates.map((s) => (
          <Tag key={s.id} tone={past ? 'neutral' : s.tone}>{s.label}</Tag>
        ))}
        {waiting && <Tag tone="warn">{waiting}</Tag>}
        {forChildren && <Tag>Crianças</Tag>}
        {isAdminView && pending > 0 && <Tag tone="danger">{pending} por confirmar</Tag>}
      </>
    ),
    hasTags: Boolean(myStates.length > 0 || forChildren || (isAdminView && pending > 0)),
    ariaLabel: [title, formatShortDate(race.date), race.start_time, tidyText(race.location), ...myStates.map((s) => s.label), waiting].filter(Boolean).join(', '),
  }
}

/** Prova numa lista em grelha: data, título, hora, local, tipo, inscritos, carrinha e o meu estado. Requer AppProvider. */
export const RaceListItem: React.FC<{ race: Race; onOpen: () => void; compact?: boolean; isNew?: boolean }> = ({ race, onOpen, isNew }) => {
  const d = useRaceRowData(race)
  return (
    <ActivityRow
      date={race.date}
      title={d.title}
      lines={d.lines}
      tags={
        d.hasTags || isNew ? (
          <>
            {isNew && <NewTag />}
            {d.tags}
          </>
        ) : undefined
      }
      imageUrl={race.image_url}
      past={d.past}
      onOpen={onOpen}
      ariaLabel={isNew ? `Nova: ${d.ariaLabel}` : d.ariaLabel}
    />
  )
}

/** Mantido por compatibilidade (antes era o cartão do carrossel): agora é a mesma linha da lista. */
export const RaceCard: React.FC<{ race: Race; onOpen?: () => void; isNew?: boolean }> = ({ race, onOpen, isNew }) => (
  <RaceListItem race={race} onOpen={onOpen ?? (() => undefined)} isNew={isNew} />
)

/** Etapa do Troféu numa lista ("A seguir no Troféu"): número da etapa grande, nome e data. */
export const TrophyStageRow: React.FC<{ race: Race; onOpen: () => void; wide?: boolean }> = ({ race, onOpen, wide }) => {
  const { stage, name } = raceTitleParts(race)
  const { registrations, currentUser } = useApp()
  const mine = useMyRaceRegs(race.id)
  const myVan = myVanText(computeVanAllocation(race, registrations.filter((r) => r.race_id === race.id)), mine)
  const waiting = myVan.includes('espera') ? myVan : ''
  const myStates = myRegStates(mine, currentUser.id)
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={[stage ? `Etapa ${stage}` : '', name, formatShortDate(race.date), ...myStates.map((s) => s.label), waiting].filter(Boolean).join(', ')}
      className={`row-link w-full grid items-center text-left ${
        wide ? 'grid-cols-[60px_minmax(0,1fr)_auto] gap-[18px] min-h-[88px]' : 'grid-cols-[52px_minmax(0,1fr)_auto] gap-3.5 min-h-[66px]'
      } py-2`}
    >
      <DateBlock date={race.date} />
      <span className="min-w-0 flex flex-col items-start gap-1">
        <span className={`t-strong text-[var(--text-1)] leading-[1.3] ${wide ? 'text-[18px]' : 'text-[16px]'}`}>{name}</span>
        {myStates.length > 0 && (
          <span className="flex flex-wrap gap-1.5">
            {myStates.map((s) => (
              <Tag key={s.id} tone={s.tone}>{s.label}</Tag>
            ))}
          </span>
        )}
        {waiting && <Tag tone="warn">{waiting}</Tag>}
      </span>
      <span className="t-small t-strong text-[var(--link)] whitespace-nowrap" aria-hidden="true">
        {stage ? `Etapa ${stage}` : ''}
      </span>
    </button>
  )
}

/** Treino, evento ou reunião numa lista em grelha. `showRsvp` junta os botões de presença. Requer AppProvider. */
export const EventListItem: React.FC<{ event: TeamEvent; onOpen: () => void; showRsvp?: boolean; compact?: boolean }> = ({
  event,
  onOpen,
  showRsvp = false,
}) => {
  const { currentUser } = useApp()
  const kind = kindOfEvent(event)
  const going = event.attendees.filter((a) => a.status === 'going').length
  const mine = event.attendees.find((a) => a.athlete_id === currentUser.id)?.status
  const past = event.date < todayISO()
  const countdown = countdownLabel(event.date)
  const mineLabel = mine === 'going' ? 'Vou' : mine === 'maybe' ? 'Talvez' : ''
  const typeLabel = EVENT_TYPE_LABELS[event.type].short

  return (
    <ActivityRow
      date={event.date}
      title={tidyText(event.title)}
      lines={[
        <>
          <span className="t-strong text-[var(--text-1)]">{event.time}</span>
          {` · ${tidyText(event.location)}`}
          {countdown && <span className="t-strong text-[var(--text-1)]">{` · ${countdown}`}</span>}
        </>,
        <span className="inline-flex items-center gap-2">
          <KindMark kind={kind} />
          {`${typeLabel} · ${going === 0 ? 'ainda sem confirmações' : `${going} ${going === 1 ? 'confirmado' : 'confirmados'}`}`}
        </span>,
      ]}
      tags={mineLabel && !showRsvp ? <Tag tone={mine === 'going' ? 'ok' : 'warn'}>{mineLabel}</Tag> : undefined}
      imageUrl={event.image_url}
      past={past}
      onOpen={onOpen}
      footer={showRsvp && !past ? <RsvpButtons event={event} /> : undefined}
      ariaLabel={[tidyText(event.title), formatShortDate(event.date), event.time, tidyText(event.location), mineLabel].filter(Boolean).join(', ')}
    />
  )
}

/** Três botões unidos de presença (Vou / Talvez / Não vou) para um treino ou evento. Requer AppProvider. */
export const RsvpButtons: React.FC<{ event: TeamEvent; compact?: boolean; /** Os três a toda a largura */ fill?: boolean }> = ({ event, fill = false }) => {
  const { currentUser, rsvpEvent } = useApp()
  const mine = event.attendees.find((a) => a.athlete_id === currentUser.id)?.status
  const past = event.date < todayISO()
  const opts = [
    { value: 'going' as const, label: 'Vou' },
    { value: 'maybe' as const, label: 'Talvez' },
    { value: 'not_going' as const, label: 'Não vou' },
  ]
  return (
    <div className={`pill-row ${fill ? '!grid grid-cols-3' : ''}`} role="group" aria-label="A tua presença">
      {opts.map((o) => {
        const on = mine === o.value
        return (
          <button
            key={o.value}
            type="button"
            disabled={past}
            aria-pressed={on}
            onClick={(e) => {
              e.stopPropagation()
              rsvpEvent(event.id, o.value)
            }}
            className="pill"
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
