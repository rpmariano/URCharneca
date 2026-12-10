import { describe, expect, it } from 'vitest'
import { generalFromStored, planAutoSync, timeLisbon, type AutoRace } from '../../supabase/functions/trofeu-sync/parse'

const races: AutoRace[] = [
  { date: '2026-11-22', start_time: '09:30', stage: 'P1' },
  { date: '2026-12-08', start_time: '09:30', stage: 'P2' },
  { date: '2027-01-10', start_time: '10:00', stage: 'P3' },
]
const plan = (today: string, time: string, generalStages: string[] = ['P1'], lastDaily: string | null = null) =>
  planAutoSync({ today, time, races, generalStages, lastDaily })

describe('planAutoSync (regras da atualização automática)', () => {
  it('dia da prova, do início às 13:00: classificação da prova de 5 em 5 minutos', () => {
    expect(plan('2026-12-08', '09:30')).toEqual({ kind: 'stage', stage: 'P2' })
    expect(plan('2026-12-08', '12:55')).toEqual({ kind: 'stage', stage: 'P2' })
  })
  it('se a geral oficial já tem a prova do dia, não a acompanha', () => {
    expect(plan('2026-12-08', '10:00', ['P1', 'P2']).kind).toBe('none')
  })
  it('antes do início e a partir das 13:00, nada de 5 em 5 minutos', () => {
    expect(plan('2026-12-08', '09:25').kind).toBe('none')
    expect(plan('2026-12-08', '13:00').kind).toBe('none')
  })
  it('respeita a hora de início da prova (e 09:30 quando não há)', () => {
    expect(plan('2027-01-10', '09:45', ['P1', 'P2']).kind).toBe('none')
    expect(plan('2027-01-10', '10:00', ['P1', 'P2'])).toEqual({ kind: 'stage', stage: 'P3' })
    expect(planAutoSync({ today: '2026-12-08', time: '09:30', races: [{ date: '2026-12-08', start_time: '', stage: 'P2' }], generalStages: [], lastDaily: null }).kind).toBe('stage')
  })
  it('depois da prova: uma vez por dia, às 21:00, até a geral oficial incluir a prova', () => {
    expect(plan('2026-12-08', '21:00')).toEqual({ kind: 'full', pending: ['P2'] })
    expect(plan('2026-12-09', '20:55').kind).toBe('none')
    expect(plan('2026-12-09', '21:05')).toEqual({ kind: 'full', pending: ['P2'] })
    expect(plan('2026-12-09', '21:10', ['P1'], '2026-12-09')).toEqual({ kind: 'none', reason: 'atualização diária já feita hoje' })
  })
  it('com a classificação limpa (a prova já está na geral), para', () => {
    expect(plan('2026-12-10', '21:00', ['P1', 'P2'])).toEqual({ kind: 'none', reason: 'sem provas à espera da geral oficial' })
  })
  it('desiste ao fim de 14 dias sem a geral oficial', () => {
    expect(plan('2026-12-22', '21:00').kind).toBe('full')
    expect(plan('2026-12-23', '21:00').kind).toBe('none')
  })
})

describe('timeLisbon', () => {
  it('hora de Lisboa (inverno = UTC, verão = UTC+1)', () => {
    expect(timeLisbon(new Date('2026-12-08T09:30:00Z'))).toBe('09:30')
    expect(timeLisbon(new Date('2027-06-01T08:30:00Z'))).toBe('09:30')
  })
})

describe('generalFromStored', () => {
  it('reconstrói a geral a partir da cópia gravada', () => {
    const g = generalFromStored('2026/2027', ['P2', 'P1'], [
      { pos: 1, name: 'Bruno Silva', club: 'UNIÃO RECREATIVA DA CHARNECA', escalao: 'Sub-23 (M)', gender: 'M', total: 30, stages: 2, pts: { P1: 15, P2: 15 }, urc: true, pts_prova: { P2: 11 } },
    ])
    expect(g.stageCodes).toEqual(['P1', 'P2'])
    expect(g.rows[0]).toEqual({ pos: 1, name: 'Bruno Silva', birthYear: 0, club: 'UNIÃO RECREATIVA DA CHARNECA', escalao: 'Sub-23 (M)', gender: 'M', pts: { P1: 15, P2: 15 }, total: 30 })
  })
})
