import { describe, expect, it } from 'vitest'
import type { RaceRegistration } from '../../src/types'
import { myRegStates } from '../../src/utils/myRegStates'

const reg = (id: string, name: string, over: Partial<RaceRegistration> = {}) =>
  ({ id, race_id: 'p', athlete_id: 'eu', athlete_name: name, is_dependent: false, status: 'enrolled_by_admin', ...over }) as RaceRegistration
const kid = (id: string, name: string, over: Partial<RaceRegistration> = {}) => reg(id, name, { is_dependent: true, dependent_id: id, ...over })
const labels = (regs: RaceRegistration[], user = 'eu') => myRegStates(regs, user).map((s) => s.label)

describe('estado das minhas inscrições numa prova', () => {
  it('diz o estado de cada pessoa, a própria primeiro, em vez de "2 inscrições"', () => {
    expect(labels([kid('c1', 'João Silva', { status: 'interested' }), reg('r1', 'Ana Silva')])).toEqual(['Inscrito', 'João: À espera do clube'])
  })
  it('só a criança inscrita não passa por inscrição da própria pessoa', () => {
    expect(labels([kid('c1', 'João Silva')])).toEqual(['João: Inscrito'])
  })
  it('um menor com conta própria vê a sua inscrição sem nome', () => {
    expect(labels([kid('c1', 'João Silva')], 'c1')).toEqual(['Inscrito'])
  })
  it('crianças com o mesmo primeiro nome mostram o apelido', () => {
    expect(labels([kid('c1', 'Maria Costa'), kid('c2', 'Maria João Lopes')])).toEqual(['Maria Costa: Inscrito', 'Maria Lopes: Inscrito'])
  })
  it('a mesma criança com duas inscrições não passa por duas crianças com o mesmo nome', () => {
    expect(labels([kid('a', 'João Silva', { dependent_id: 'c1' }), kid('b', 'João Silva', { dependent_id: 'c1' })])).toEqual(['João: Inscrito', 'João: Inscrito'])
  })
  it('sem inscrições, nenhuma etiqueta', () => {
    expect(labels([])).toEqual([])
  })
})
