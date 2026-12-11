import { describe, expect, it } from 'vitest'
import { officialFirst } from '../../src/utils/trofeuGeneral'
import { searchStage } from '../../src/utils/stageSearch'

const ath = (name: string, club: string, pos: number, points: number, gen?: { pos: number; points: number }) => ({
  name, club, escalao: 'M45', gender: 'M' as const, pos, points, urc: club === 'U.R. Charneca',
  ...(gen ? { gen_pos: gen.pos, gen_points: gen.points } : {}),
})

describe('officialFirst (geral oficial em destaque em todas as vistas)', () => {
  it('Rui: 28.º na prova, 23.º na geral oficial → 23 à frente e "prova 28" por baixo', () => {
    const r = officialFirst(ath('Rui Mariano', 'U.R. Charneca', 28, 2, { pos: 23, points: 2 }), true)
    expect(r).toMatchObject({ pos: 23, points: 2, provaPos: 28, provaPoints: 2 })
    expect(r.noOfficial).toBeUndefined()
  })

  it('clube de fora de Cascais numa prova com geral oficial: sem lugar nem pontos, a prova por baixo', () => {
    const r = officialFirst(ath('Outro', 'Clube de Fora', 27, 3), true)
    expect(r).toMatchObject({ pos: 0, points: 0, provaPos: 27, provaPoints: 3, noOfficial: true })
  })

  it('prova sem geral oficial: fica tudo como está', () => {
    const r = officialFirst(ath('Outro', 'Clube de Fora', 27, 3), false)
    expect(r).toMatchObject({ pos: 27, points: 3 })
    expect(r.provaPos).toBeUndefined()
  })

  it('pesquisa mantém a ordem de chegada na prova', () => {
    const rows = [
      officialFirst(ath('Rui Mariano', 'U.R. Charneca', 28, 2, { pos: 23, points: 2 }), true),
      officialFirst(ath('Jemex Mariano', 'Clube de Fora', 27, 3), true),
    ]
    expect(searchStage(rows, [], 'Mariano').athletes.map((a) => a.name)).toEqual(['Jemex Mariano', 'Rui Mariano'])
  })
})
