import { describe, expect, it } from 'vitest'
import { matchesMember, memberDorsal, telHref, type TeamMember } from '../../src/utils/teamDirectory'

const S = '2026/2027'
const rui: TeamMember = { kind: 'adult', id: 'a', name: 'Rui Mariano', nickname: 'Rui', escalao: 'Veteranos M45', dorsal_trofeu: '1129', dorsais_trofeu: { '2025/2026': '845', [S]: '1129' } }
const ana: TeamMember = { kind: 'adult', id: 'b', name: 'Ana Conceição', escalao: 'Seniores F' }

describe('memberDorsal', () => {
  it('usa o dorsal da época, senão o último conhecido', () => {
    expect(memberDorsal(rui, S)).toBe('1129')
    expect(memberDorsal({ dorsal_trofeu: '77' }, S)).toBe('77')
    expect(memberDorsal(ana, S)).toBe('')
  })
})

describe('matchesMember', () => {
  it('procura por dorsal (inteiro, início, com #, ou de época anterior)', () => {
    expect(matchesMember(rui, '1129', S)).toBe(true)
    expect(matchesMember(rui, '11', S)).toBe(true)
    expect(matchesMember(rui, '#1129', S)).toBe(true)
    expect(matchesMember(rui, '845', S)).toBe(true)
    expect(matchesMember(rui, '29', S)).toBe(false)
    expect(matchesMember(ana, '1', S)).toBe(false)
  })
  it('procura por nome, alcunha e escalão, sem acentos', () => {
    expect(matchesMember(ana, 'conceicao', S)).toBe(true)
    expect(matchesMember(rui, 'veteranos', S)).toBe(true)
    expect(matchesMember(rui, 'ana', S)).toBe(false)
    expect(matchesMember(rui, '', S)).toBe(true)
  })
})

describe('telHref', () => {
  it('limpa espaços e mantém o +', () => {
    expect(telHref('+351 912 345 678')).toBe('tel:+351912345678')
    expect(telHref('912 345 678')).toBe('tel:912345678')
  })
})
