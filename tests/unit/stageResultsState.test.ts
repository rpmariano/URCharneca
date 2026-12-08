import { describe, expect, it } from 'vitest'
import { canRefreshStageResults, stageResultsState, teamFromStage } from '../../src/utils/stageResultsState'
import type { TrofeuPublicStageAthlete } from '../../src/types'

const A = (o: Partial<TrofeuPublicStageAthlete>): TrofeuPublicStageAthlete => ({
  pos: 1, name: 'X', club: 'C', escalao: 'Seniores M', gender: 'M', points: 10, urc: false, ...o,
})

describe('stageResultsState', () => {
  it('antes do dia da prova: upcoming', () => {
    expect(stageResultsState({ raceDate: '2027-01-10', today: '2026-12-08', teamCount: 0, remote: null })).toBe('upcoming')
  })
  it('no dia da prova, ainda a ler: loading', () => {
    expect(stageResultsState({ raceDate: '2026-12-08', today: '2026-12-08', teamCount: 0, remote: undefined })).toBe('loading')
  })
  it('no dia da prova (ou depois) sem resultados publicados: waiting (avisa)', () => {
    expect(stageResultsState({ raceDate: '2026-12-08', today: '2026-12-08', teamCount: 0, remote: null })).toBe('waiting')
    expect(stageResultsState({ raceDate: '2026-12-08', today: '2026-12-09', teamCount: 0, remote: { athletes: [] } })).toBe('waiting')
  })
  it('com resultados da equipa ou da classificação completa: results', () => {
    expect(stageResultsState({ raceDate: '2026-11-22', today: '2026-12-08', teamCount: 3, remote: null })).toBe('results')
    expect(stageResultsState({ raceDate: '2026-12-08', today: '2026-12-08', teamCount: 0, remote: { athletes: [1] } })).toBe('results')
  })
})

describe('teamFromStage', () => {
  it('só a equipa, por lugar', () => {
    const r = teamFromStage([A({ name: 'B', pos: 5, urc: true }), A({ name: 'Outro', pos: 1 }), A({ name: 'A', pos: 2, urc: true })])
    expect(r.map((a) => a.name)).toEqual(['A', 'B'])
  })
})

describe('canRefreshStageResults', () => {
  const base = { isAdmin: true, supabase: true, seasonStatus: 'open', raceDate: '2026-12-06', today: '2026-12-08' }
  it('admin, com Supabase, época em curso, no dia da prova ou depois: mostra', () => {
    expect(canRefreshStageResults(base)).toBe(true)
    expect(canRefreshStageResults({ ...base, raceDate: '2026-12-08' })).toBe(true)
  })
  it('não mostra a quem não é admin nem em modo de demonstração', () => {
    expect(canRefreshStageResults({ ...base, isAdmin: false })).toBe(false)
    expect(canRefreshStageResults({ ...base, supabase: false })).toBe(false)
  })
  it('não mostra em épocas fechadas (a recolha só atualiza a época em curso) nem antes da prova', () => {
    expect(canRefreshStageResults({ ...base, seasonStatus: 'closed' })).toBe(false)
    expect(canRefreshStageResults({ ...base, seasonStatus: undefined })).toBe(false)
    expect(canRefreshStageResults({ ...base, raceDate: '2027-01-10' })).toBe(false)
    expect(canRefreshStageResults({ ...base, raceDate: undefined })).toBe(false)
  })
})
