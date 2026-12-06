import { describe, expect, it } from 'vitest'
import {
  canCreateChild,
  canDeleteChild,
  canRemoveGuardian,
  leaveGuardianshipDetails,
  linkableChildren,
} from '../../src/utils/childGuardianship'

// Dados inventados: o repositório é público
const names: Record<string, string> = { a1: 'Ana Exemplo', a2: 'Rui Exemplo' }
const personName = (id: string) => names[id]

describe('criar e apagar crianças', () => {
  it('só o administrador cria', () => {
    expect(canCreateChild(true)).toBe(true)
    expect(canCreateChild(false)).toBe(false)
  })
  it('só o administrador apaga', () => {
    expect(canDeleteChild(true)).toBe(true)
    expect(canDeleteChild(false)).toBe(false)
  })
})

describe('deixar de ser responsável', () => {
  const child = { name: 'Beatriz', associated_adult_ids: ['a1', 'a2'] }

  it('o responsável pode tirar-se a si próprio', () => {
    expect(canRemoveGuardian(child, 'a1', 'a1', false)).toBe(true)
  })
  it('um responsável não tira o outro', () => {
    expect(canRemoveGuardian(child, 'a2', 'a1', false)).toBe(false)
  })
  it('quem não é responsável não se pode tirar', () => {
    expect(canRemoveGuardian(child, 'x9', 'x9', false)).toBe(false)
  })
  it('o administrador tira qualquer responsável', () => {
    expect(canRemoveGuardian(child, 'a2', 'adm', true)).toBe(true)
  })

  it('a confirmação diz quem fica responsável', () => {
    expect(leaveGuardianshipDetails(child, 'a1', personName)[0]).toBe('Beatriz continua a cargo de Rui Exemplo.')
  })
  it('a confirmação avisa quando a criança fica sem responsável', () => {
    const only = { name: 'Beatriz', associated_adult_ids: ['a1'] }
    expect(leaveGuardianshipDetails(only, 'a1', personName)[0]).toMatch(/fica sem adulto responsável/)
  })
})

describe('associar criança existente', () => {
  const kids = [
    { id: 'k1', name: 'Tomás', escalao: 'Benjamins', associated_adult_ids: ['a1'] },
    { id: 'k2', name: 'Beatriz', escalao: 'Infantis', associated_adult_ids: ['a1', 'a2'] },
    { id: 'k3', name: 'Alice', escalao: 'Iniciados', associated_adult_ids: [] as string[] },
    { id: 'k4', name: 'Duarte', escalao: 'Benjamins', associated_adult_ids: ['a3'] },
  ]

  it('mostra só crianças com menos de 2 responsáveis que ainda não são minhas, por ordem alfabética', () => {
    expect(linkableChildren(kids, 'a3').map((c) => c.id)).toEqual(['k3', 'k1'])
  })
  it('a lista não leva os adultos responsáveis, só nome, escalão e quantos são', () => {
    expect(linkableChildren(kids, 'a2')[0]).toEqual({ id: 'k3', name: 'Alice', escalao: 'Iniciados', guardians: 0 })
  })
})
