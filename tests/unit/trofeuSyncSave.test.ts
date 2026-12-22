import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { INITIAL_TROFEU_SEASONS, buildTrofeuRaces2026_2027 } from '../../src/data/trofeuData'
import type { AthleteProfile, TrofeuSyncLog } from '../../src/types'

type Call = { table: string; op: 'select' | 'update' | 'upsert' | 'insert'; payload?: unknown; opts?: unknown; key?: string }
const db = vi.hoisted(() => ({ calls: [] as unknown[], rows: {} as Record<string, unknown[]> }))
const calls = db.calls as Call[]

// Cliente falso: regista o que seria gravado e devolve as linhas pedidas
vi.mock('../../src/lib/supabaseClient', () => ({
  isSupabaseConfigured: true,
  supabase: {
    from: (table: string) => {
      const call: Record<string, unknown> = { table, op: 'select' }
      const q: Record<string, unknown> = {
        select: () => q,
        update: (payload: unknown) => (Object.assign(call, { op: 'update', payload }), q),
        upsert: (payload: unknown, opts: unknown) => (Object.assign(call, { op: 'upsert', payload, opts }), q),
        insert: (payload: unknown) => (Object.assign(call, { op: 'insert', payload }), q),
        eq: (_c: string, key: string) => (Object.assign(call, { key }), q),
        then: (ok: (r: unknown) => unknown) => {
          db.calls.push(call)
          return Promise.resolve({ data: call.op === 'select' ? db.rows[table] ?? [] : [{}], error: null, status: 200 }).then(ok)
        },
      }
      return q
    },
  },
}))

const { saveTrofeuSync, saveTrofeuDorsal } = await import('../../src/services/supabaseSyncService')
const { runTrofeuSync } = await import('../../src/services/trofeuSyncService')

const log: TrofeuSyncLog = { id: 'l1', timestamp: '2026-12-22T10:00:00Z', trigger: 'manual_admin', races_created: 0, races_updated: 0, new_documents_found: 0, new_athletes_created: 0, summary: '' }
const person = (id: string, over: Partial<AthleteProfile> = {}): AthleteProfile => ({
  id, name: `Pessoa ${id}`, nickname: id, email: '', phone: '900000000', role: 'athlete', birth_date: '1980-01-01', escalao: 'Veteranos M45',
  nif: '', cc_number: '', shirt_size: 'M', has_official_kit: true, dependents: [], trofeu_seasons: [], ...over,
})

beforeEach(() => {
  calls.length = 0
  db.rows = {}
})

describe('sincronização do Troféu: só grava o que mudou', () => {
  it('sem diferenças, não toca em fichas, provas nem épocas', async () => {
    const data = { races: buildTrofeuRaces2026_2027('x'), profiles: [person('a')], youthAthletes: [], seasons: INITIAL_TROFEU_SEASONS }
    expect((await saveTrofeuSync({ before: data, after: data, log, notifications: [] })).ok).toBe(true)
    expect(calls.map((c) => c.table)).toEqual(['trofeu_sync_logs'])
  })
  it('uma ficha alterada grava só a coluna alterada, nunca o telefone nem a conta', async () => {
    const before = { races: [], profiles: [person('a'), person('b')], youthAthletes: [], seasons: [] }
    const after = { ...before, profiles: [person('a', { trofeu_seasons: ['2026/2027'] }), person('b')] }
    await saveTrofeuSync({ before, after, log, notifications: [] })
    const writes = calls.filter((c) => c.table === 'profiles')
    expect(writes).toHaveLength(1)
    expect(writes[0]).toMatchObject({ op: 'update', key: 'a' })
    expect(Object.keys(writes[0].payload as object).sort()).toEqual(['trofeu_seasons', 'updated_at'])
  })
  it('uma ficha nova entra sem substituir outra que já lá esteja', async () => {
    const before = { races: [], profiles: [], youthAthletes: [], seasons: [] }
    await saveTrofeuSync({ before, after: { ...before, profiles: [person('nova')] }, log, notifications: [] })
    expect(calls[0]).toMatchObject({ table: 'profiles', op: 'upsert', opts: { onConflict: 'id', ignoreDuplicates: true } })
  })
  it('a sincronização completa não regrava horas, locais, carrinhas nem contactos', async () => {
    const races = buildTrofeuRaces2026_2027('2026-12-01T00:00:00Z').map((r) => ({ ...r, start_time: '09:00', van_available: true }))
    const before = { races, profiles: [person('a')], youthAthletes: [], seasons: INITIAL_TROFEU_SEASONS }
    const out = await runTrofeuSync({ currentRaces: races, currentProfiles: before.profiles, currentYouthAthletes: [], currentSeasons: before.seasons, trigger: 'startup', today: '2026-12-22', actorName: 'teste' })
    await saveTrofeuSync({ before, after: out, log, notifications: [] })
    const updates = calls.filter((c) => c.op === 'update')
    expect(updates.length).toBeGreaterThan(0)
    const cols = new Set(updates.filter((c) => c.table !== 'trofeu_seasons').flatMap((c) => Object.keys(c.payload as object)))
    for (const c of ['start_time', 'date', 'location', 'vehicles', 'van_available', 'distances', 'phone', 'email', 'auth_user_id', 'role']) expect(cols.has(c)).toBe(false)
  })
})

describe('dorsal em Gerir', () => {
  it('parte da ficha e da classificação atuais e altera só o dorsal', async () => {
    db.rows.profiles = [{ dorsal_trofeu: null, dorsais_trofeu: { '2025/2026': '7' } }]
    db.rows.trofeu_seasons = [{ athlete_standings: [{ matched_profile_id: 'a', points: 99 }, { matched_profile_id: 'b', points: 5 }] }]
    expect((await saveTrofeuDorsal({ personId: 'a', youth: false, season: '2026/2027', dorsal: '42' })).ok).toBe(true)
    const [ficha, epoca] = calls.filter((c) => c.op === 'update')
    expect(ficha).toMatchObject({ table: 'profiles', key: 'a', payload: { dorsal_trofeu: '42', dorsais_trofeu: { '2025/2026': '7', '2026/2027': '42' }, needs_admin_review: false } })
    expect(epoca).toMatchObject({ table: 'trofeu_seasons', payload: { athlete_standings: [{ matched_profile_id: 'a', points: 99, dorsal: '42' }, { matched_profile_id: 'b', points: 5 }] } })
  })
  it('retirar o único dorsal volta a pedir revisão', async () => {
    db.rows.youth_athletes = [{ dorsais_trofeu: { '2026/2027': '42' } }]
    await saveTrofeuDorsal({ personId: 'c', youth: true, season: '2026/2027', dorsal: '' })
    expect(calls.filter((c) => c.op === 'update')).toMatchObject([{ table: 'youth_athletes', payload: { dorsal_trofeu: null, dorsais_trofeu: {}, needs_admin_review: true } }])
  })
})

describe('Gerir e arranque partem da base de dados', () => {
  it('lê tudo antes de sincronizar e não grava se a leitura falhar', () => {
    const s = readFileSync(new URL('../../src/context/AppContext.tsx', import.meta.url), 'utf8')
    const body = s.slice(s.indexOf('const syncTrofeuCascais = async'), s.indexOf('const syncTrofeuResults = async'))
    const read = body.indexOf('await fetchAllFromSupabase()')
    expect(read).toBeGreaterThan(-1)
    expect(read).toBeLessThan(body.indexOf('await runTrofeuSync('))
    expect(body.slice(read, body.indexOf('await runTrofeuSync('))).toContain('return null')
    expect(body).not.toMatch(/currentProfiles: baseProfiles|currentRaces: races/)
  })
})
