import type { Race, RaceRegistration, TeamEvent } from '../types'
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
