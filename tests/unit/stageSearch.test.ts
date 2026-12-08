import { describe, expect, it } from 'vitest'
import { searchStage } from '../../src/utils/stageSearch'

const ath = (name: string, club: string, escalao: string, pos: number) => ({ name, club, escalao, pos, gender: 'M' as const, points: 1, urc: false })
const athletes = [
  ath('João Silva', 'NAZA', 'M40', 3),
  ath('Pedro Rodrigues', 'NAZA', 'M40', 1),
  ath('Ana Costa', 'OSGALGOS', 'F35', 2),
  ath('Rui Naza', 'CBAM', 'M45', 5),
]
const clubs = [
  { pos: 1, sigla: 'NAZA', name: 'NAZA', athletes: 2, points: 40, urc: false },
  { pos: 2, sigla: 'OSG', name: 'OSGALGOS', athletes: 1, points: 20, urc: false },
]

describe('pesquisa numa prova do Troféu', () => {
  it('encontra atletas de outros clubes pelo nome, sem acentos', () => {
    const r = searchStage(athletes, clubs, 'joao')
    expect(r.athletes.map((a) => a.name)).toEqual(['João Silva'])
    expect(r.clubs).toEqual([])
  })
  it('procurar um clube mostra o clube e os atletas dele, por escalão e lugar', () => {
    const r = searchStage(athletes, clubs, 'naza')
    expect(r.clubs.map((c) => c.name)).toEqual(['NAZA'])
    expect(r.athletes.map((a) => a.name)).toEqual(['Pedro Rodrigues', 'João Silva', 'Rui Naza'])
  })
  it('menos de 2 letras não pesquisa; limite de resultados', () => {
    expect(searchStage(athletes, clubs, 'a').athletes).toEqual([])
    const r = searchStage(athletes, clubs, 'na', 2)
    expect(r.athletes).toHaveLength(2)
    expect(r.athletesTotal).toBe(4)
  })
})

describe('bibForName', () => {
  it('devolve o dorsal da época pelo nome, sem acentos nem maiúsculas', async () => {
    const { bibForName, buildBibIndex } = await import('../../src/utils/stageSearch')
    const bibs = buildBibIndex([{ name: 'João Gonçalves', dorsal: '1234' }, { name: 'Ana Sem', dorsal: null }])
    expect(bibForName(bibs, 'joao goncalves')).toBe('1234')
    expect(bibForName(bibs, 'Ana Sem')).toBeUndefined()
    expect(bibForName(undefined, 'João Gonçalves')).toBeUndefined()
  })
})
