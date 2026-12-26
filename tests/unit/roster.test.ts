import { describe, expect, it } from 'vitest'
import type { Race, RaceRegistration } from '../../src/types'
import { generateWhatsAppSummary } from '../../src/utils/formatters'
import { bibText, rosterGroups } from '../../src/utils/roster'

const ADULTS_TBD = 'A confirmar (croqui ainda não publicado)'
const race = (over: Partial<Race> = {}) =>
  ({ id: 'p', title: 'Corta-Mato do NAZA', date: '2027-01-10', start_time: '09:30', location: 'Abóboda', distances: [ADULTS_TBD], children_distances: ['A confirmar'], van_available: false, ...over }) as unknown as Race
const reg = (name: string, over: Partial<RaceRegistration> = {}) =>
  ({ id: name, race_id: 'p', athlete_id: name, athlete_name: name, is_dependent: false, escalao: 'Seniores', distance: ADULTS_TBD, status: 'enrolled_by_admin', transport_mode: 'own_transport', bib_status: 'pending', ...over }) as RaceRegistration
const kid = (name: string, over: Partial<RaceRegistration> = {}) => reg(name, { is_dependent: true, dependent_id: name, escalao: 'Benjamins', distance: 'A confirmar', ...over })
const shape = (r: Race, regs: RaceRegistration[]) => rosterGroups(r, regs).map((g) => [g.title, g.note, g.regs.map((x) => x.athlete_name)])

describe('quem vai: separar os inscritos', () => {
  it('sem distância conhecida, separa adultos e crianças e diz o que falta', () => {
    expect(shape(race(), [kid('Rafael'), reg('Bruno'), reg('Rui'), kid('Constança')])).toEqual([
      ['Adultos', 'Distância por confirmar', ['Bruno', 'Rui']],
      ['Crianças', 'Distância por confirmar', ['Rafael', 'Constança']],
    ])
  })
  it('o mesmo texto provisório em adultos e crianças também não os junta', () => {
    expect(shape(race(), [reg('Bruno', { distance: 'Por confirmar' }), kid('Rafael', { distance: 'Por confirmar' })]).map((g) => g[0])).toEqual(['Adultos', 'Crianças'])
  })
  it('só com adultos, basta um grupo', () => {
    expect(shape(race(), [reg('Bruno'), reg('Rui', { distance: 'A confirmar' })])).toEqual([['Distância por confirmar', undefined, ['Bruno', 'Rui']]])
  })
  it('com distâncias, volta a separar por distância; quem ainda não a tem fica no fim', () => {
    const r = race({ distances: ['6200 m'], children_distances: ['650 m', '1000 m'] })
    expect(shape(r, [kid('Rafael'), reg('Bruno'), kid('Constança', { distance: '650 m' })])).toEqual([
      ['6200 m', undefined, ['Bruno']],
      ['650 m', undefined, ['Constança']],
      ['Crianças', 'Distância por confirmar', ['Rafael']],
    ])
  })
  it('uma distância com número continua a separar, mesmo que falte confirmar o percurso', () => {
    const regs = [reg('Bruno', { distance: '10 km (a confirmar)' }), reg('Rui', { distance: '5 km (a confirmar)' }), reg('Ana', { distance: ' ' })]
    expect(shape(race(), regs).map((g) => g[0])).toEqual(['10 km (a confirmar)', '5 km (a confirmar)', 'Distância por confirmar'])
  })
  it('o resumo do WhatsApp usa os mesmos grupos', () => {
    const text = generateWhatsAppSummary(race(), [reg('Bruno'), kid('Rafael')])
    expect(text).toContain('*Adultos, distância por confirmar (1):*\n• Bruno')
    expect(text).toContain('*Crianças, distância por confirmar (1):*\n• Rafael')
    expect(text).not.toContain('croqui ainda não publicado')
  })
})

describe('quem vai: o dorsal numa frase', () => {
  it('junta o número e o estado, sem "dorsal" sozinho', () => {
    expect(bibText({ bib_number: '1129', bib_status: 'delivered' }, true)).toBe('dorsal 1129 entregue')
    expect(bibText({ bib_number: undefined, bib_status: 'delivered' }, true)).toBe('dorsal entregue')
    expect(bibText({ bib_number: '1129', bib_status: 'at_club' }, true)).toBe('dorsal 1129 no clube')
    expect(bibText({ bib_number: '1129', bib_status: 'delivered' }, false)).toBe('dorsal 1129')
    expect(bibText({ bib_number: undefined, bib_status: 'delivered' }, false)).toBe('')
    expect(bibText({ bib_number: undefined, bib_status: 'pending' }, true)).toBe('')
  })
})
