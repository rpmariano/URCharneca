import { describe, expect, it } from 'vitest'
import { bibQuery, buildBibIndex, matchesAthlete, searchStage } from '../../src/utils/stageSearch'
import { STAGE_TEAM_FIRST, moreStageTeamLabel, nextStageTeamShown } from '../../src/utils/stageResultsState'
import type { TrofeuPublicStageAthlete } from '../../src/types'

const a = (name: string, club = 'U.R. Charneca'): TrofeuPublicStageAthlete => ({ pos: 1, name, club, escalao: 'M40', gender: 'M', points: 10, urc: true })
const bibs = buildBibIndex([{ name: 'André Riscado', dorsal: '1077' }, { name: 'Bruno Pereira', dorsal: '1129' }])

describe('pesquisa por dorsal nos resultados da prova', () => {
  it('"1077" encontra o atleta com esse dorsal na época', () => {
    const r = searchStage([a('Andre Riscado'), a('Bruno Pereira')], [], '1077', 30, bibs)
    expect(r.athletes.map((x) => x.name)).toEqual(['Andre Riscado'])
  })
  it('aceita o início do número e #', () => {
    expect(matchesAthlete(a('Bruno Pereira'), '#112', bibs)).toBe(true)
    expect(matchesAthlete(a('Bruno Pereira'), '107', bibs)).toBe(false)
  })
  it('números não procuram em nomes de clube; texto continua a funcionar', () => {
    expect(bibQuery('1077')).toBe('1077')
    expect(bibQuery('joao')).toBeNull()
    expect(matchesAthlete(a('João Ferrão'), 'joao', bibs)).toBe(true)
  })
})

describe('classificação da equipa: 10 e depois mais 5', () => {
  it('começa nos 10 e avança 5 até ao total', () => {
    expect(STAGE_TEAM_FIRST).toBe(10)
    expect(nextStageTeamShown(10, 48)).toBe(15)
    expect(nextStageTeamShown(45, 48)).toBe(48)
  })
  it('o botão diz quantos faltam e desaparece no fim', () => {
    expect(moreStageTeamLabel(10, 48)).toBe('Mostrar mais 5')
    expect(moreStageTeamLabel(45, 48)).toBe('Mostrar mais 3')
    expect(moreStageTeamLabel(48, 48)).toBeNull()
    expect(moreStageTeamLabel(10, 8)).toBeNull()
  })
})
