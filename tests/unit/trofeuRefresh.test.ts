import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { docsRefresh } from '../../src/utils/trofeuRefresh'

const races = [
  { id: 'passada', category: 'trofeu_cascais' as const, date: '2026-12-08' },
  { id: 'fevereiro', category: 'trofeu_cascais' as const, date: '2027-02-14' },
  { id: 'janeiro', category: 'trofeu_cascais' as const, date: '2027-01-10' },
  { id: 'clube', category: 'equipa' as const, date: '2026-12-27' },
] as Parameters<typeof docsRefresh>[0]['races']
const today = '2026-12-22'

describe('"Atualizar" do Troféu: de onde vêm os documentos', () => {
  it('administrador com a base de dados ligada: só o servidor, nunca a sincronização local que regrava fichas', () => {
    expect(docsRefresh({ admin: true, supabase: true, races, today })).toEqual({ from: 'server' })
  })
  it('administrador na demonstração: sincronização local', () => {
    expect(docsRefresh({ admin: true, supabase: false, races, today })).toEqual({ from: 'demo' })
  })
  it('atleta: a próxima etapa, e no próprio dia a desse dia', () => {
    expect(docsRefresh({ admin: false, supabase: true, races, today })).toEqual({ from: 'server', raceId: 'janeiro' })
    expect(docsRefresh({ admin: false, supabase: true, races, today: '2027-01-10' })).toEqual({ from: 'server', raceId: 'janeiro' })
  })
  it('sem etapas por vir, só as classificações', () => {
    expect(docsRefresh({ admin: false, supabase: true, races, today: '2027-06-01' })).toEqual({ from: 'none' })
  })
  it('no refreshTrofeu, a sincronização local só corre na demonstração', () => {
    const s = readFileSync(new URL('../../src/context/AppContext.tsx', import.meta.url), 'utf8')
    const body = s.slice(s.indexOf('const refreshTrofeu ='), s.indexOf('const resetDemoData ='))
    expect(body.match(/syncTrofeuCascais/g)).toHaveLength(1)
    expect(body).toContain("if (docs.from === 'demo') await syncTrofeuCascais('manual_admin')")
  })
})
