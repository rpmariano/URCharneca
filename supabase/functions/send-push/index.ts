// Edge Function send-push: envia alertas Web Push aos telemóveis da equipa.
//
// Quem chama: só a base de dados (triggers em notifications, races e race_registrations,
// ver supabase/migrations/20261208_web_push.sql), via pg_net, com o cabeçalho x-push-secret
// igual a push_config.hook_secret. Por isso verify_jwt = false (supabase/config.toml).
//
// Pedido: POST { type: 'comunicado' | 'prova' | 'dorsal' | 'inscricao', id } ou { action: 'init' }.
// As chaves VAPID são criadas na primeira chamada e guardadas em push_config.

import { createClient } from 'npm:@supabase/supabase-js@2'
import {
  ApplicationServer,
  exportApplicationServerKey,
  exportVapidKeys,
  generateVapidKeys,
  importVapidKeys,
  PushMessageError,
  Urgency,
  type ExportedVapidKeys,
} from 'jsr:@negrel/webpush@0.5.0'
import { isAdminOnlyNotice, noticeText, noticeUrl, registrationPeople, shouldPushRace } from './rules.ts'

// deno-lint-ignore no-explicit-any
type Db = any

interface Payload {
  title: string
  body: string
  /** Caminho relativo à app (sem barra inicial): o service worker resolve-o no seu âmbito */
  url: string
  tag: string
}

interface Plan {
  payload: Payload
  /** null = todos os subscritos */
  profileIds: string[] | null
  exclude?: string[]
}

const SITE = 'https://rpmariano.github.io/URCharneca/'

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function shortDate(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return ''
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('pt-PT', { day: 'numeric', month: 'long', timeZone: 'UTC' })
}

function todayLisbon(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Lisbon' })
}

function clip(text: string, max = 160): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length > max ? `${t.slice(0, max - 1)}…` : t
}

async function loadServer(db: Db): Promise<ApplicationServer> {
  const { data, error } = await db.from('push_config').select('vapid_keys').eq('id', true).single()
  if (error) throw new Error(`push_config: ${error.message}`)
  let keys: CryptoKeyPair
  if (data?.vapid_keys) {
    keys = await importVapidKeys(data.vapid_keys as ExportedVapidKeys, { extractable: false })
  } else {
    keys = await generateVapidKeys({ extractable: true })
    const exported = await exportVapidKeys(keys)
    const publicKey = await exportApplicationServerKey(keys)
    // Só grava se ninguém gravou entretanto (duas chamadas em simultâneo na primeira vez)
    const { data: saved, error: saveErr } = await db
      .from('push_config')
      .update({ vapid_keys: exported, vapid_public: publicKey, updated_at: new Date().toISOString() })
      .eq('id', true)
      .is('vapid_keys', null)
      .select('id')
    if (saveErr) throw new Error(`push_config: ${saveErr.message}`)
    if (!saved?.length) return loadServer(db)
  }
  return ApplicationServer.new({ contactInformation: SITE, vapidKeys: keys })
}

async function planFor(db: Db, type: string, id: string): Promise<Plan | null> {
  if (type === 'comunicado') {
    // Todos os comunicados geram alerta: os escritos pelo administrador e os automáticos
    // (prova nova, dorsais no clube, inscrições confirmadas, avisos do Troféu)
    const { data: n } = await db.from('notifications').select('id, title, message, related_race_id, type').eq('id', id).maybeSingle()
    if (!n) return null
    // Avisos internos (ex.: atletas novos detetados) só vão aos administradores
    let profileIds: string[] | null = null
    if (isAdminOnlyNotice(n.type)) {
      const { data: admins } = await db.from('profiles').select('id').eq('role', 'admin')
      profileIds = (admins ?? []).map((a: { id: string }) => a.id)
    }
    return {
      payload: {
        title: clip(n.title, 80),
        body: clip(noticeText(n.message)),
        // Comunicado sobre uma prova abre a prova; os outros abrem a lista de comunicados
        url: noticeUrl(n.related_race_id),
        tag: `comunicado-${n.id}`,
      },
      profileIds,
    }
  }

  if (type === 'prova') {
    const { data: r } = await db
      .from('races')
      .select('id, title, date, category, registration_deadline, location, created_by')
      .eq('id', id)
      .maybeSingle()
    // Provas passadas (ex.: importação do histórico do Troféu) não geram alertas
    if (!r || !r.date || r.date < todayLisbon()) return null
    // Só provas sugeridas por atletas: as do administrador geram o comunicado "Inscrições abertas",
    // que já tem alerta (assim ninguém recebe dois alertas da mesma prova)
    if (r.category !== 'individual') return null
    const { data: creator } = await db.from('profiles').select('role').eq('id', r.created_by).maybeSingle()
    if (!shouldPushRace(r.category, creator?.role)) return null
    const when = [shortDate(r.date), r.location].filter(Boolean).join(', ')
    const payload: Payload = { title: 'Nova prova sugerida', body: clip(`${r.title}, ${when}.`), url: `prova/${r.id}`, tag: `prova-${r.id}` }
    return { payload, profileIds: null, exclude: r.created_by ? [r.created_by] : [] }
  }

  if (type === 'inscricao') {
    // Inscrição confirmada pelo clube: só o atleta inscrito e os responsáveis (se for um menor)
    const { data: reg } = await db
      .from('race_registrations')
      .select('id, race_id, athlete_id, dependent_id, athlete_name, status')
      .eq('id', id)
      .maybeSingle()
    if (!reg || reg.status !== 'enrolled_by_admin') return null
    const { data: race } = await db.from('races').select('id, title, date').eq('id', reg.race_id).maybeSingle()
    if (!race || (race.date && race.date < todayLisbon())) return null
    return {
      payload: {
        title: 'Inscrição confirmada',
        body: clip(`O clube confirmou a inscrição de ${reg.athlete_name} em ${race.title}.`),
        url: `prova/${reg.race_id}`,
        tag: `inscricao-${reg.id}`,
      },
      profileIds: await registrationRecipients(db, reg),
    }
  }

  if (type === 'dorsal') {
    const { data: reg } = await db
      .from('race_registrations')
      .select('id, race_id, athlete_id, dependent_id, athlete_name, bib_number, bib_status, status')
      .eq('id', id)
      .maybeSingle()
    if (!reg || reg.bib_status !== 'at_club' || reg.status === 'cancelled') return null
    const { data: race } = await db.from('races').select('id, title').eq('id', reg.race_id).maybeSingle()
    const num = reg.bib_number ? ` nº ${reg.bib_number}` : ''
    return {
      payload: {
        title: 'Dorsal pronto',
        body: clip(`O dorsal${num} de ${reg.athlete_name} para ${race?.title ?? 'a prova'} já está no clube.`),
        url: `prova/${reg.race_id}`,
        tag: `dorsal-${reg.id}`,
      },
      profileIds: await registrationRecipients(db, reg),
    }
  }

  return null
}

/** Quem recebe um alerta de uma inscrição: a pessoa inscrita, quem a inscreveu e os responsáveis do menor. */
async function registrationRecipients(db: Db, reg: { athlete_id: string | null; dependent_id: string | null }): Promise<string[]> {
  const people = registrationPeople(reg)
  // Responsáveis do menor (ou do jovem que se inscreveu a si próprio)
  const { data: youth } = await db.from('youth_athletes').select('associated_adult_ids').in('id', people)
  const guardians = (youth ?? []).flatMap((y: { associated_adult_ids: string[] | null }) => y.associated_adult_ids ?? [])
  return [...new Set([...people, ...guardians])]
}

async function send(db: Db, server: ApplicationServer, plan: Plan): Promise<{ recipients: number; sent: number; gone: number }> {
  let q = db.from('push_subscriptions').select('endpoint, p256dh, auth, profile_id')
  if (plan.profileIds) q = q.in('profile_id', plan.profileIds)
  const { data: subs, error } = await q
  if (error) throw new Error(`push_subscriptions: ${error.message}`)
  const targets = (subs ?? []).filter((s: { profile_id: string | null }) => !plan.exclude?.includes(s.profile_id ?? ''))

  const message = JSON.stringify(plan.payload)
  const gone: string[] = []
  let sent = 0
  // Em lotes, para não abrir centenas de ligações de uma vez
  for (let i = 0; i < targets.length; i += 20) {
    const batch = targets.slice(i, i + 20)
    const results = await Promise.allSettled(
      batch.map((s: { endpoint: string; p256dh: string; auth: string }) =>
        server
          .subscribe({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } })
          .pushTextMessage(message, { ttl: 60 * 60 * 24, urgency: Urgency.High }),
      ),
    )
    results.forEach((r, k) => {
      if (r.status === 'fulfilled') sent++
      // 410 (e 404 no FCM): a subscrição já não existe
      else if (r.reason instanceof PushMessageError && (r.reason.isGone() || r.reason.response?.status === 404)) gone.push(batch[k].endpoint)
      else console.warn('push falhou:', String(r.reason).slice(0, 200))
    })
  }
  if (gone.length) await db.from('push_subscriptions').delete().in('endpoint', gone)
  return { recipients: targets.length, sent, gone: gone.length }
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json(405, { error: 'Método não permitido' })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !serviceKey) return json(500, { error: 'Configuração em falta' })
  const db: Db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

  const { data: cfg } = await db.from('push_config').select('hook_secret').eq('id', true).maybeSingle()
  const secret = req.headers.get('x-push-secret') ?? ''
  if (!cfg?.hook_secret || secret.length !== cfg.hook_secret.length || secret !== cfg.hook_secret) {
    return json(401, { error: 'Não autorizado' })
  }

  let body: { type?: string; id?: string; action?: string }
  try {
    body = await req.json()
  } catch {
    return json(400, { error: 'Pedido inválido' })
  }

  try {
    const server = await loadServer(db)
    if (body.action === 'init') return json(200, { ok: true })

    const type = String(body.type ?? '')
    const id = String(body.id ?? '')
    if (!type || !id) return json(400, { error: 'Falta type ou id' })

    // Cada evento só uma vez
    const eventKey = `${type}:${id}`
    const { data: claimed, error: logError } = await db
      .from('push_log')
      .upsert({ event_key: eventKey }, { onConflict: 'event_key', ignoreDuplicates: true })
      .select('event_key')
    if (logError) throw new Error(`push_log: ${logError.message}`)
    if (!claimed?.length) return json(200, { ok: true, skipped: 'repetido' })

    const plan = await planFor(db, type, id)
    if (!plan) return json(200, { ok: true, skipped: 'sem alerta' })

    const result = await send(db, server, plan)
    await db.from('push_log').update({ recipients: result.recipients, sent: result.sent }).eq('event_key', eventKey)
    return json(200, { ok: true, ...result })
  } catch (e) {
    console.error('send-push:', e)
    return json(500, { error: 'Falha ao enviar' })
  }
})
