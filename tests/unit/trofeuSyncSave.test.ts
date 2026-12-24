import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { actionDoneText } from '../../src/utils/registrationActions'
import { vanRequestTime } from '../../src/utils/formatters'
import { rebaseEdit, rowChanges } from '../../src/utils/rowChanges'
import { INITIAL_TROFEU_SEASONS, buildTrofeuRaces2026_2027 } from '../../src/data/trofeuData'
import type { AthleteProfile, RaceRegistration, TeamEvent, TrofeuSyncLog, YouthAthlete } from '../../src/types'

type Call = { table: string; op: 'select' | 'update' | 'upsert' | 'insert'; payload?: unknown; opts?: unknown; key?: string; filters?: string[] }
const db = vi.hoisted(() => ({ calls: [] as unknown[], rows: {} as Record<string, unknown[]>, updated: null as unknown[] | null, failTable: '' }))
const calls = db.calls as Call[]

// Cliente falso: regista o que seria gravado e devolve as linhas pedidas
vi.mock('../../src/lib/supabaseClient', () => ({
  isSupabaseConfigured: true,
  supabase: {
    from: (table: string) => {
      const filters: string[] = []
      const call: Record<string, unknown> = { table, op: 'select', filters }
      const q: Record<string, unknown> = {
        select: () => q,
        update: (payload: unknown) => (Object.assign(call, { op: 'update', payload }), q),
        upsert: (payload: unknown, opts: unknown) => (Object.assign(call, { op: 'upsert', payload, opts }), q),
        insert: (payload: unknown) => (Object.assign(call, { op: 'insert', payload }), q),
        eq: (c: string, key: string) => (Object.assign(call, { key }), filters.push(`${c}=${key}`), q),
        neq: (c: string, v: string) => (filters.push(`${c}!=${v}`), q),
        in: (c: string, v: string[]) => (filters.push(`${c} in ${v.join()}`), q),
        then: (ok: (r: unknown) => unknown) => {
          db.calls.push(call)
          if (call.op === 'update' && db.failTable === table) return Promise.resolve({ data: null, error: { message: 'Failed to fetch' }, status: 0 }).then(ok)
          return Promise.resolve({ data: call.op === 'select' ? db.rows[table] ?? [] : call.op === 'update' && db.updated ? db.updated : [{}], error: null, status: 200 }).then(ok)
        },
      }
      return q
    },
  },
}))

const { saveTrofeuSync, saveTrofeuDorsal, saveProfile, saveEvent, saveRegistration, saveRegistrationByAdmin, saveYouthGuardian, applyRegistrationAction } = await import('../../src/services/supabaseSyncService')
const { runTrofeuSync } = await import('../../src/services/trofeuSyncService')

const log: TrofeuSyncLog = { id: 'l1', timestamp: '2026-12-22T10:00:00Z', trigger: 'manual_admin', races_created: 0, races_updated: 0, new_documents_found: 0, new_athletes_created: 0, summary: '' }
const person = (id: string, over: Partial<AthleteProfile> = {}): AthleteProfile => ({
  id, name: `Pessoa ${id}`, nickname: id, email: '', phone: '900000000', role: 'athlete', birth_date: '1980-01-01', escalao: 'Veteranos M45',
  nif: '', cc_number: '', shirt_size: 'M', has_official_kit: true, dependents: [], trofeu_seasons: [], ...over,
})

beforeEach(() => {
  calls.length = 0
  db.rows = {}
  db.updated = null
  db.failTable = ''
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
  it('se a classificação falhar, diz que a ficha ficou gravada', async () => {
    db.rows.profiles = [{ dorsais_trofeu: {} }]
    db.rows.trofeu_seasons = [{ athlete_standings: [{ matched_profile_id: 'a' }] }]
    const o = { personId: 'a', youth: false, season: '2026/2027', dorsal: '42' }
    expect(await saveTrofeuDorsal(o)).toEqual({ ok: true, data: { standings: true } })
    db.failTable = 'trofeu_seasons'
    expect(await saveTrofeuDorsal(o)).toEqual({ ok: true, data: { standings: false } })
    db.failTable = 'profiles'
    expect(await saveTrofeuDorsal(o)).toMatchObject({ ok: false, kind: 'network' })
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

const reg = (id: string, over: Partial<RaceRegistration> = {}): RaceRegistration => ({
  id, race_id: 'r1', athlete_id: `a-${id}`, athlete_name: `Atleta ${id}`, is_dependent: false, escalao: 'Seniores M', distance: '10 km',
  status: 'interested', transport_mode: 'own_transport', bib_status: 'pending', bib_transfer_available: false, created_at: '2026-12-01T10:00:00Z', ...over,
})
const updates = () => calls.filter((c) => c.op === 'update')
const cols = (c: Call) => Object.keys(c.payload as object).filter((k) => k !== 'updated_at').sort()

describe('ações de Gerir: só mudam o que a ação muda', () => {
  it('confirmar várias não envia a inscrição inteira e só toca nas que ainda estão por confirmar', async () => {
    db.updated = [reg('1', { status: 'enrolled_by_admin' })]
    db.rows.race_registrations = [reg('2', { status: 'cancelled' })]
    const res = await applyRegistrationAction(['1', '2', '3'], 'confirm', 'Admin')
    expect(updates()).toMatchObject([{ payload: { status: 'enrolled_by_admin' }, filters: ['id in 1,2,3', 'status!=cancelled', 'status=interested'] }])
    expect(calls.some((c) => c.op === 'upsert' || c.op === 'insert')).toBe(false)
    // a 2 foi cancelada e a 3 apagada entretanto: a app fica a saber
    expect(res.ok && [res.data.applied.map((r) => r.id), res.data.others?.map((r) => [r.id, r.status])]).toEqual([['1'], [['2', 'cancelled']]])
  })
  it('a mensagem conta só as que mudaram, no singular e no plural', () => {
    expect(actionDoneText('confirm', 1)).toBe('1 inscrição confirmada.')
    expect(actionDoneText('bib_at_club', 1)).toBe('1 dorsal marcado como no clube.')
    expect(actionDoneText('bib_delivered', 3)).toBe('3 dorsais marcados como entregues.')
  })
  it('dorsais no clube: só os que faltam', async () => {
    db.updated = [reg('1', { bib_status: 'at_club' })]
    await applyRegistrationAction(['1'], 'bib_at_club', 'Admin')
    expect(updates()).toMatchObject([{ payload: { bib_status: 'at_club', bib_pickup_by: 'Admin' }, filters: ['id in 1', 'status!=cancelled', 'bib_status=pending'] }])
  })
  it('se o servidor recusar em silêncio, é uma falha e não um sucesso', async () => {
    db.updated = []
    db.rows.race_registrations = [reg('1')]
    expect(await applyRegistrationAction(['1'], 'confirm', 'Admin')).toMatchObject({ ok: false, kind: 'permission' })
  })
  it('editar uma inscrição, uma ficha ou um evento grava só os campos mudados', async () => {
    await saveRegistration(reg('1', { bib_number: '9' }), { create: false, asAdmin: true, before: reg('1') })
    await saveProfile(person('a', { role: 'admin' }), { create: false, asAdmin: true, before: person('a') })
    const evt: TeamEvent = { id: 'e', type: 'training', title: 'Treino', date: '2026-12-30', time: '19:00', location: 'Pista', created_by_name: 'x', attendees: [] } as unknown as TeamEvent
    await saveEvent({ ...evt, time: '20:00' }, { create: false, before: evt })
    expect(updates().map(cols)).toEqual([['bib_number'], ['login_authorized', 'role'], ['time']])
  })
  it('um atleta que muda a distância não desfaz a confirmação feita entretanto pelo admin', async () => {
    await saveRegistration(reg('1', { distance: '5 km' }), { create: false, asAdmin: false, before: reg('1') })
    expect(updates().map(cols)).toEqual([['distance']])
  })
  it('mudar o estado de uma inscrição cancelada entretanto não a volta a ativar', async () => {
    const before = reg('1')
    db.updated = []
    db.rows.race_registrations = [reg('1', { status: 'cancelled' })]
    const res = await saveRegistrationByAdmin({ ...before, status: 'enrolled_by_admin' }, before)
    expect(updates()).toMatchObject([{ payload: { status: 'enrolled_by_admin' }, filters: ['id=1', 'status!=cancelled'] }])
    expect(res).toMatchObject({ ok: true, data: { status: 'cancelled' } })
    db.rows.race_registrations = []
    expect(await saveRegistrationByAdmin({ ...before, bib_number: '9' }, before)).toEqual({ ok: true, data: null })
    db.rows.race_registrations = [before]
    expect(await saveRegistrationByAdmin({ ...before, bib_number: '9' }, before)).toMatchObject({ ok: false, kind: 'permission' })
  })
  it('reinscrever-se depois de cancelar grava a nova hora do pedido de lugar na carrinha', async () => {
    const before = reg('1', { status: 'cancelled', transport_mode: 'van_roundtrip', van_requested_at: '2026-12-01T10:00:00Z' })
    const agora = '2026-12-22T10:00:00Z'
    await saveRegistration({ ...before, status: 'interested', van_requested_at: vanRequestTime(before, 'van_roundtrip', agora) }, { create: false, asAdmin: false, before })
    expect(updates()).toMatchObject([{ payload: { status: 'interested', van_requested_at: agora } }])
  })
  it('um formulário aberto antes da releitura só leva o que lá foi mudado', () => {
    const opened = { id: 'r', time: '09:30', documents: ['a'], note: 'x' as string | undefined }
    const current = { ...opened, documents: ['a', 'croqui'] }
    expect(rebaseEdit(opened, { ...opened, time: '10:00', documents: ['a'], note: undefined }, current)).toEqual({ id: 'r', time: '10:00', documents: ['a', 'croqui'], note: undefined })
  })
  it('a mesma viatura com as chaves noutra ordem (como a base de dados as devolve) não conta como alterada', () => {
    const db = { id: 'r', vehicles: [{ id: 'v', driver_name: 'Ana', driver_athlete_id: 'a' }] }
    const app = { id: 'r', vehicles: [{ id: 'v', driver_athlete_id: 'a', driver_name: 'Ana' }] }
    expect(rowChanges([db], [app], 'id').patches).toEqual([])
    const now = { id: 'r', vehicles: [...db.vehicles, { id: 'v2', driver_name: 'Rui', driver_athlete_id: 'b' }] }
    expect(rebaseEdit(db, app, now)).toEqual(now)
    // a ordem das viaturas e um condutor diferente continuam a contar
    expect(rowChanges([db], [{ ...app, vehicles: [{ ...app.vehicles[0], driver_name: 'Eva' }] }], 'id').patches).toHaveLength(1)
  })
  it('retirar o papel de admin confirma sempre o acesso que a app mostra', async () => {
    const before = person('a', { role: 'admin', login_authorized: true })
    await saveProfile({ ...before, role: 'athlete' }, { create: false, asAdmin: true, before })
    expect(updates()).toMatchObject([{ payload: { role: 'athlete', login_authorized: true } }])
  })
  it('sem nada mudado, não grava nada', async () => {
    expect((await saveProfile(person('a'), { create: false, asAdmin: true, before: person('a') })).ok).toBe(true)
    expect(calls).toHaveLength(0)
  })
  it('mudar o email de login desliga a conta anterior; autorizar sem mudar o email não lhe toca', async () => {
    const before = person('a', { login_email: 'antigo@x.pt' })
    await saveProfile({ ...before, login_email: 'novo@x.pt' }, { create: false, asAdmin: true, before })
    await saveProfile({ ...before, login_authorized: true }, { create: false, asAdmin: true, before })
    expect(updates().map(cols)).toEqual([['auth_user_id', 'login_email'], ['login_authorized']])
  })
  it('responsáveis de uma criança: parte da lista atual e respeita o máximo de 2', async () => {
    db.rows.youth_athletes = [{ associated_adult_ids: ['x'] } as Partial<YouthAthlete>]
    expect(await saveYouthGuardian('c', 'y', true)).toEqual({ ok: true, data: ['x', 'y'] })
    expect(await saveYouthGuardian('c', 'x', false)).toEqual({ ok: true, data: [] })
    db.rows.youth_athletes = [{ associated_adult_ids: ['x', 'z'] }]
    expect(await saveYouthGuardian('c', 'y', true)).toMatchObject({ ok: false })
    expect(updates()).toHaveLength(2)
  })
  it('nenhuma alteração na app grava uma ficha, prova ou evento sem dizer o que estava antes', () => {
    const s = readFileSync(new URL('../../src/context/AppContext.tsx', import.meta.url), 'utf8')
    const whole = [...s.matchAll(/save(Profile|Youth|Race|Event|Notification|Registration)\((\w+), \{ create: false[^}]*\}/g)].filter((m) => !m[0].includes('before:')).map((m) => m[0])
    // checkRaceDocumentsNow só chega aqui em demonstração, onde não se grava
    expect(whole).toEqual(['saveRace(updatedRace, { create: false }'])
  })
})
