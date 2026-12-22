import { describe, expect, it } from 'vitest'
import { nextForMe, splitNext } from '../../src/utils/nextForMe'
import type { Race, RaceRegistration, TeamEvent } from '../../src/types'

const race = (id: string, date: string, start_time = '09:30') => ({ id, date, start_time, title: id }) as Race
const reg = (race_id: string, o: Partial<RaceRegistration> = {}) =>
  ({ id: `r-${race_id}`, race_id, athlete_id: 'me', is_dependent: false, status: 'interested', ...o }) as RaceRegistration
const evt = (id: string, date: string, time: string, status?: 'going' | 'not_going') =>
  ({ id, date, time, title: id, attendees: status ? [{ athlete_id: 'me', athlete_name: 'Eu', status }] : [] }) as unknown as TeamEvent
const run = (o: Partial<Parameters<typeof nextForMe>[0]>) =>
  nextForMe({ races: [], registrations: [], events: [], userId: 'me', childIds: new Set(), now: new Date(2026, 11, 22, 12, 0), ...o })

describe('a seguir para ti', () => {
  it('o treino de hoje vem antes da prova de março em que não estou inscrito', () => {
    const items = run({
      races: [race('marco', '2027-03-07'), race('silvestre', '2026-12-30', '18:00')],
      registrations: [reg('silvestre')],
      events: [evt('treino', '2026-12-22', '18:00')],
    })
    expect(items.map((i) => i.id)).toEqual(['treino', 'silvestre'])
    const { first, then } = splitNext(items)
    expect([first?.id, then?.id]).toEqual(['treino', 'silvestre'])
  })
  it('sai o que já passou hoje, o que recusei e o que cancelei; a prova de hoje fica até ao fim do dia', () => {
    const items = run({
      races: [race('hoje', '2026-12-22'), race('ontem', '2026-12-21'), race('cancelada', '2026-12-23')],
      registrations: [reg('hoje'), reg('ontem'), reg('cancelada', { status: 'cancelled' })],
      events: [evt('manha', '2026-12-22', '09:00'), evt('recusado', '2026-12-23', '18:00', 'not_going')],
    })
    expect(items.map((i) => i.id)).toEqual(['hoje'])
  })
  it('conta a inscrição das crianças a cargo, não a das outras', () => {
    const items = run({
      races: [race('a', '2026-12-28'), race('b', '2026-12-29')],
      registrations: [
        reg('a', { is_dependent: true, dependent_id: 'filho', athlete_id: 'outro-adulto' }),
        reg('b', { is_dependent: true, dependent_id: 'alheio', athlete_id: 'x' }),
      ],
      childIds: new Set(['filho']),
    })
    expect(items.map((i) => i.id)).toEqual(['a'])
  })
})
