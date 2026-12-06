import { describe, expect, it } from 'vitest'
import { pushCoverage } from '../../src/utils/pushCoverage'

describe('quem tem alertas no telemóvel (Painel)', () => {
  const people = [
    { id: 'a', name: 'Rui Exemplo', auth_user_id: 'u1' },
    { id: 'b', name: 'Ana Exemplo', auth_user_id: 'u2' },
    { id: 'c', name: 'Sem Conta', auth_user_id: null },
    { id: 'k', name: 'Jovem Exemplo', auth_user_id: 'u3' },
  ]

  it('conta só quem tem conta e lista por ordem quem falta', () => {
    expect(pushCoverage(people, ['a'])).toEqual({
      total: 3,
      withAlerts: 1,
      missing: [
        { id: 'b', name: 'Ana Exemplo' },
        { id: 'k', name: 'Jovem Exemplo' },
      ],
    })
  })
  it('duas pessoas com o mesmo nome aparecem as duas, cada uma com o seu id', () => {
    const twins = [
      { id: 'x1', name: 'Ana Exemplo', auth_user_id: 'u1' },
      { id: 'x2', name: 'Ana Exemplo', auth_user_id: 'u2' },
    ]
    expect(pushCoverage(twins, []).missing.map((p) => p.id)).toEqual(['x1', 'x2'])
  })
  it('subscrições de quem já não tem ficha não contam', () => {
    expect(pushCoverage(people, ['a', 'b', 'k', 'apagado']).withAlerts).toBe(3)
  })
})
