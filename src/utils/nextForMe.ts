import type { Race, RaceRegistration, TeamEvent } from '../types'
import { tidyText } from './display'
import { croquiTimesHold, startDoubt, startOfRegistration } from './escalaoStart'
import { isNoticeEventPast } from './noticeEventDate'

export type NextItem =
  | { kind: 'race'; id: string; date: string; time: string; race: Race; regs: RaceRegistration[] }
  | { kind: 'event'; id: string; date: string; time: string; event: TeamEvent }

const localISO = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** A inscrição é da pessoa ou de uma criança a cargo? A de um menor com conta própria fica gravada como dependente dele. */
export const isMyRegistration = (
  r: Pick<RaceRegistration, 'is_dependent' | 'dependent_id' | 'athlete_id'>,
  userId: string,
  childIds: ReadonlySet<string>
): boolean => (r.is_dependent ? r.dependent_id === userId || childIds.has(r.dependent_id || '') : r.athlete_id === userId)

/**
 * O que a pessoa tem a seguir, por ordem: as provas em que está inscrita (ela ou as crianças a cargo) e os
 * treinos e eventos da equipa a que não disse "Não vou". Uma prova conta até ao fim do dia (os escalões
 * partem a horas diferentes); um treino ou evento sai quando passa a hora.
 */
export function nextForMe(input: {
  races: readonly Race[]
  registrations: readonly RaceRegistration[]
  events: readonly TeamEvent[]
  userId: string
  childIds: ReadonlySet<string>
  now: Date
}): NextItem[] {
  const { races, registrations, events, userId, childIds, now } = input
  const today = localISO(now)
  const items: NextItem[] = []
  for (const race of races) {
    if (race.date < today) continue
    const regs = registrations.filter(
      (r) => r.race_id === race.id && r.status !== 'cancelled' && isMyRegistration(r, userId, childIds)
    )
    if (regs.length > 0) items.push({ kind: 'race', id: race.id, date: race.date, time: race.start_time, race, regs })
  }
  for (const event of events) {
    if (isNoticeEventPast({ date: event.date, time: event.time?.slice(0, 5) }, now)) continue
    if (event.attendees.some((a) => a.athlete_id === userId && a.status === 'not_going')) continue
    items.push({ kind: 'event', id: event.id, date: event.date, time: event.time, event })
  }
  return items.sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))
}

/** O destaque e, por baixo, a próxima prova (se o destaque for um treino) ou o próximo treino ou evento (se for uma prova). */
export function splitNext(items: readonly NextItem[]): { first?: NextItem; then?: NextItem } {
  const first = items[0]
  return { first, then: first && items.find((i) => i.kind !== first.kind) }
}

/** As horas que contam no dia da prova (`rows`, por ordem) e as partidas em que o croqui e a app não coincidem (`doubts`). */
export interface DayPlan {
  rows: Array<{ time: string; text: string }>
  doubts: string[]
}

/**
 * A que horas é preciso estar onde: a saída da carrinha, o encontro da equipa e a partida de cada pessoa inscrita (a
 * própria e as crianças a cargo). Só entra o que diz respeito a estas inscrições e tem hora marcada.
 */
export function dayPlan(
  race: Race,
  regs: readonly RaceRegistration[],
  who: {
    userId: string
    genderOf: (reg: RaceRegistration) => 'M' | 'F' | undefined
    /** Está em lista de espera para a carrinha? */
    waiting: (reg: RaceRegistration) => boolean
  }
): DayPlan {
  const rows: DayPlan['rows'] = []
  const doubts: string[] = []
  const at = (time: string, text: string, place?: string) => rows.push({ time: time.slice(0, 5), text: [text, tidyText(place)].filter(Boolean).join(', ') })

  const riders = regs.filter((r) => r.transport_mode === 'van_roundtrip')
  const vanLeaves = race.van_available ? race.van_departure_time : undefined
  if (vanLeaves && riders.length > 0) {
    at(vanLeaves, riders.every(who.waiting) ? 'Saída da carrinha, se houver lugar' : 'Saída da carrinha', race.van_departure_location)
  }
  // Só quem tem lugar numa carrinha com hora marcada dispensa o encontro; os outros precisam dessa hora
  const withVan = vanLeaves ? riders.filter((r) => !who.waiting(r)).length : 0
  if (race.meeting_time && race.meeting_point && withVan < regs.length) at(race.meeting_time, 'Encontro da equipa', race.meeting_point)

  for (const reg of regs) {
    const gender = who.genderOf(reg)
    const start = startOfRegistration(race.croqui_starts, reg, gender)
    if (!start) continue
    const mine = !reg.is_dependent || reg.dependent_id === who.userId
    const label = mine ? 'A tua partida' : `Partida ${gender === 'F' ? 'da' : gender === 'M' ? 'do' : 'de'} ${reg.athlete_name.split(' ')[0]}`
    if (croquiTimesHold(race)) at(start.time, label)
    else doubts.push(`${label}: ${startDoubt(start.time, race)}`)
  }
  return { rows: rows.sort((a, b) => a.time.localeCompare(b.time)), doubts }
}
