import { describe, expect, it } from 'vitest'
import { accessLabel, accessStatus, formatLastAccess } from '../../src/utils/accessStatus'

const now = new Date(2026, 11, 6, 15, 0)

describe('último acesso na lista de atletas', () => {
  it('datas relativas e curtas', () => {
    expect(formatLastAccess(new Date(2026, 11, 6, 8, 0).toISOString(), now)).toBe('hoje')
    expect(formatLastAccess(new Date(2026, 11, 5, 23, 0).toISOString(), now)).toBe('ontem')
    expect(formatLastAccess(new Date(2026, 11, 2, 12, 0).toISOString(), now)).toBe('há 4 dias')
    expect(formatLastAccess(new Date(2026, 10, 12, 12, 0).toISOString(), now)).toBe('12 nov')
    expect(formatLastAccess(new Date(2025, 2, 3, 12, 0).toISOString(), now)).toBe('3 mar 2025')
    expect(formatLastAccess(null, now)).toBe('–')
  })

  it('quem entrou, quem está autorizado e nunca entrou, quem não tem login', () => {
    const access = { a: '2026-12-06T08:00:00Z' }
    const alerts = new Set(['a', 'c'])
    expect(accessStatus({ id: 'a', auth_user_id: 'u1' }, access, alerts)).toEqual({ kind: 'entered', lastAccess: access.a, alerts: true })
    expect(accessStatus({ id: 'b', login_authorized: true }, access, alerts)).toEqual({ kind: 'authorized', lastAccess: null, alerts: false })
    // alertas de quem não entrou não contam (não pode ter dispositivo)
    expect(accessStatus({ id: 'c' }, access, alerts)).toEqual({ kind: 'blocked', lastAccess: null, alerts: false })
    expect(accessStatus({ id: 'd', role: 'admin' }, access, alerts).kind).toBe('authorized')
  })

  it('texto curto', () => {
    expect(accessLabel({ kind: 'entered', lastAccess: new Date(2026, 11, 6, 9).toISOString(), alerts: false }, now)).toBe('Último acesso hoje')
    expect(accessLabel({ kind: 'entered', lastAccess: null, alerts: false }, now)).toBe('Já entrou')
    expect(accessLabel({ kind: 'authorized', lastAccess: null, alerts: false }, now)).toBe('Nunca entrou')
    expect(accessLabel({ kind: 'blocked', lastAccess: null, alerts: false }, now)).toBe('Sem login')
  })
})
