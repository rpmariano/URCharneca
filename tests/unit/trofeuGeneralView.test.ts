import { describe, expect, it } from 'vitest'
import { stageProvaNote, teamFromStage, teamStageProvaLine } from '../../src/utils/stageResultsState'
import { otherValue, stageClubsView, stageClubsWithGeneral } from '../../src/utils/trofeuGeneral'
import type { TrofeuClubStanding, TrofeuPublicStageAthlete, TrofeuPublicStageClub } from '../../src/types'

const A = (o: Partial<TrofeuPublicStageAthlete>): TrofeuPublicStageAthlete => ({
  pos: 1, name: 'X', club: 'C', escalao: 'Sub-23 (M)', gender: 'M', points: 10, urc: true, ...o,
})
const C = (o: Partial<TrofeuPublicStageClub>): TrofeuPublicStageClub => ({
  pos: 1, sigla: 'S', name: 'Clube', athletes: 1, points: 10, urc: false, ...o,
})

describe('página da prova: geral oficial à frente, prova por baixo', () => {
  it('teamFromStage usa o lugar e os pontos da geral quando existem', () => {
    const r = teamFromStage([A({ name: 'Bruno', pos: 3, points: 11, gen_pos: 1, gen_points: 15 }), A({ name: 'Ana', pos: 2, points: 13 })])
    expect(r[0]).toMatchObject({ name: 'Bruno', pos: 1, points: 15, stagePos: 3, stagePoints: 11 })
    expect(r[1]).toMatchObject({ name: 'Ana', pos: 2, points: 13 })
    expect(r[1].stagePoints).toBeUndefined()
  })
  it('stageProvaNote só quando a prova dá outro lugar ou outros pontos', () => {
    expect(stageProvaNote({ pos: 1, points: 15, stagePos: 3, stagePoints: 11 })).toBe('prova: 3.º · 11 pts')
    expect(stageProvaNote({ pos: 1, points: 15, stagePos: 1, stagePoints: 15 })).toBeNull()
    expect(stageProvaNote({ pos: 2, points: 13 })).toBeNull()
  })
  it('linha do clube na prova, só quando difere da geral', () => {
    expect(teamStageProvaLine({ pos: 5, points: 246 }, { pos: 5, points: 210 })).toBe('Na classificação da prova: 5.º lugar, 210 pontos.')
    expect(teamStageProvaLine({ pos: 5, points: 210 }, { pos: 5, points: 210 })).toBeNull()
    expect(teamStageProvaLine(undefined, { pos: 5, points: 210 })).toBeNull()
  })
})

describe('stageClubsView (clubes de uma prova)', () => {
  it('com geral: ordena pela geral; quem não conta para o Troféu fica no fim, sem lugar', () => {
    const v = stageClubsView([
      C({ pos: 1, name: 'Fora', points: 300 }),
      C({ pos: 2, name: 'Galgos', points: 459, gen_points: 501 }),
      C({ pos: 3, name: 'URC', points: 210, gen_points: 246, urc: true }),
      C({ pos: 4, name: 'Naza', points: 518, gen_points: 569 }),
    ])
    expect(v.map((c) => [c.pos, c.name, c.gen, c.prova])).toEqual([
      [1, 'Naza', 569, 518],
      [2, 'Galgos', 501, 459],
      [3, 'URC', 246, 210],
      [0, 'Fora', undefined, 300],
    ])
  })
  it('empates na geral partilham o lugar', () => {
    const v = stageClubsView([C({ pos: 1, name: 'A', gen_points: 9 }), C({ pos: 2, name: 'B', gen_points: 9 }), C({ pos: 3, name: 'C', gen_points: 4 })])
    expect(v.map((c) => c.pos)).toEqual([1, 1, 3])
  })
  it('sem geral: lugar e ordem da coletiva da prova', () => {
    const v = stageClubsView([C({ pos: 2, name: 'B', points: 5 }), C({ pos: 1, name: 'A', points: 9 })])
    expect(v.map((c) => [c.pos, c.name, c.gen, c.prova])).toEqual([
      [1, 'A', undefined, 9],
      [2, 'B', undefined, 5],
    ])
  })
  it('otherValue só quando difere', () => {
    expect(otherValue('prova', 11, 15)).toBe('prova 11')
    expect(otherValue('geral', 15, 15)).toBeNull()
    expect(otherValue('geral', undefined, 15)).toBeNull()
  })
})

describe('stageClubsWithGeneral (todos os clubes da geral, mesmo os que a coletiva não lista)', () => {
  // Como o servidor grava: sem points_per_stage_prova quando o clube nunca apareceu numa coletiva
  const S = (team: string, gen: number, prova: number | undefined, urc = false): TrofeuClubStanding => ({
    season: '2026/2027', pos: 0, team, points_per_stage: { P2: gen }, total: gen, is_urc: urc,
    ...(prova === undefined ? {} : { points_per_stage_prova: { P2: prova } }),
  })
  const remote = [
    C({ pos: 1, name: 'NÚCLEO ATLETISMO ZONA ABÓBODA', points: 518, gen_points: 569, athletes: 60 }),
    C({ pos: 2, name: 'CLUBE DE FORA', points: 300 }),
    C({ pos: 5, name: 'UNIÃO RECREATIVA DA CHARNECA', points: 210, gen_points: 246, urc: true, athletes: 48 }),
  ]
  const season = [
    S('Núcleo Atletismo Zona Abóboda', 569, 518),
    S('UNIÃO RECREATIVA DA CHARNECA', 246, 210, true),
    S('ADM BICESSE', 20, undefined), // conta para a geral, mas não aparece na coletiva da prova
  ]
  it('conta e ordena os clubes da geral; os de fora ficam no fim, sem lugar', () => {
    const v = stageClubsWithGeneral(remote, season, 'P2')
    expect(v.map((c) => [c.pos, c.name, c.gen, c.prova, c.athletes])).toEqual([
      [1, 'NÚCLEO ATLETISMO ZONA ABÓBODA', 569, 518, 60],
      [2, 'UNIÃO RECREATIVA DA CHARNECA', 246, 210, 48],
      [3, 'ADM BICESSE', 20, undefined, 0],
      [0, 'CLUBE DE FORA', undefined, 300, 1],
    ])
  })
  it('sem a geral oficial na época: os clubes da prova tal como estão', () => {
    const v = stageClubsWithGeneral(remote.map((c) => ({ ...c, gen_points: undefined })), season, 'P2')
    expect(v.map((c) => c.name)).toEqual(['NÚCLEO ATLETISMO ZONA ABÓBODA', 'CLUBE DE FORA', 'UNIÃO RECREATIVA DA CHARNECA'])
  })
})
