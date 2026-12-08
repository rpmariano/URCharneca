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
