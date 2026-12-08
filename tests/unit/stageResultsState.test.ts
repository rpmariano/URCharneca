import { describe, expect, it } from 'vitest'
import { canRefreshStageResults, stageResultsState, teamFromStage, teamStageSummary } from '../../src/utils/stageResultsState'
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
  const base = { member: true, supabase: true, seasonStatus: 'open', raceDate: '2026-12-06', today: '2026-12-08' }
  it('membro com conta, com Supabase, época em curso, no dia da prova ou depois: mostra', () => {
    expect(canRefreshStageResults(base)).toBe(true)
    expect(canRefreshStageResults({ ...base, raceDate: '2026-12-08' })).toBe(true)
  })
  it('não mostra a quem não tem conta nem em modo de demonstração', () => {
    expect(canRefreshStageResults({ ...base, member: false })).toBe(false)
    expect(canRefreshStageResults({ ...base, supabase: false })).toBe(false)
  })
  it('não mostra em épocas fechadas (a recolha só atualiza a época em curso) nem antes da prova', () => {
    expect(canRefreshStageResults({ ...base, seasonStatus: 'closed' })).toBe(false)
    expect(canRefreshStageResults({ ...base, seasonStatus: undefined })).toBe(false)
    expect(canRefreshStageResults({ ...base, raceDate: '2027-01-10' })).toBe(false)
    expect(canRefreshStageResults({ ...base, raceDate: undefined })).toBe(false)
  })
})

describe('teamStageSummary', () => {
  const text = (parts: { text: string }[]) => parts.map((p) => p.text).join('')
  it('o total de atletas vai na frase do clube, a negrito (não ao lado do título)', () => {
    const parts = teamStageSummary({ pos: 5, of: 23, points: 210 }, 48)
    expect(text(parts)).toBe('A U.R. Charneca ficou em 5.º lugar entre 23 clubes, com 210 pontos e 48 atletas.')
    expect(parts.filter((p) => p.strong).map((p) => p.text)).toEqual(['5.º lugar', '48 atletas'])
  })
  it('singular e casos sem lugar ou sem atletas', () => {
    expect(text(teamStageSummary({ pos: 1, of: 20, points: 15 }, 1))).toBe('A U.R. Charneca ficou em 1.º lugar entre 20 clubes, com 15 pontos e 1 atleta.')
    expect(text(teamStageSummary({ pos: 2, of: 20, points: 90 }, 0))).toBe('A U.R. Charneca ficou em 2.º lugar entre 20 clubes, com 90 pontos.')
    expect(text(teamStageSummary(undefined, 12))).toBe('12 atletas da U.R. Charneca nesta prova.')
    expect(teamStageSummary(undefined, 0)).toEqual([])
  })
})
