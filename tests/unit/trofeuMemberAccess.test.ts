import { describe, expect, it } from 'vitest'
import { memberAccess } from '../../supabase/functions/trofeu-sync/parse'

describe('memberAccess (atletas a sincronizar o Troféu)', () => {
  it('deixa atualizar os resultados da época e os documentos de uma prova', () => {
    expect(memberAccess({ historyImport: false, docs: false, raceId: undefined, season: undefined }).ok).toBe(true)
    expect(memberAccess({ historyImport: false, docs: false, raceId: undefined, season: '2026/2027' }).ok).toBe(true)
    expect(memberAccess({ historyImport: false, docs: true, raceId: 'abc', season: undefined }).ok).toBe(true)
  })

  it('não deixa importar épocas passadas', () => {
    expect(memberAccess({ historyImport: true, docs: false, raceId: undefined, season: undefined }).ok).toBe(false)
  })

  it('documentos só de uma prova concreta', () => {
    expect(memberAccess({ historyImport: false, docs: true, raceId: undefined, season: undefined }).ok).toBe(false)
    expect(memberAccess({ historyImport: false, docs: true, raceId: '', season: undefined }).ok).toBe(false)
  })

  it('época tem de ser texto', () => {
    expect(memberAccess({ historyImport: false, docs: false, raceId: undefined, season: 2026 }).ok).toBe(false)
  })
})

describe('memberCooldownOk (um pedido de atleta a cada 10 minutos)', () => {
  const TEN = 10 * 60 * 1000
  const now = Date.parse('2026-12-08T18:00:00Z')
  it('sem pedido anterior: deixa', async () => {
    const { memberCooldownOk } = await import('../../supabase/functions/trofeu-sync/parse')
    expect(memberCooldownOk(null, now, TEN)).toBe(true)
    expect(memberCooldownOk('lixo', now, TEN)).toBe(true)
  })
  it('há menos de 10 minutos: recusa; há 10 ou mais: deixa', async () => {
    const { memberCooldownOk } = await import('../../supabase/functions/trofeu-sync/parse')
    expect(memberCooldownOk('2026-12-08T17:55:00Z', now, TEN)).toBe(false)
    expect(memberCooldownOk('2026-12-08T17:50:00Z', now, TEN)).toBe(true)
  })
})
