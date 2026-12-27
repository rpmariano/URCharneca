// Edge Function `trofeu-sync` (Deno).
// Lê as classificações OFICIAIS de https://trofeuatletismocascais.pt e atualiza `trofeu_seasons`
// (athlete_standings, club_standings, last_synced_at) da época em curso.
// Administradores fazem tudo; os atletas com conta podem atualizar a classificação da época em curso e
// procurar documentos de uma prova, com 10 min entre pedidos (JWT validado com `is_admin` / `my_profile_id`).
// Não regista nomes nem dorsais nos logs.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { extractText, getDocumentProxy } from 'npm:unpdf@0.12.1'
import {
  aggregateAthletes,
  applyGeneralToStage,
  birthYearFromDate,
  buildOfficialGeneral,
  computeGeneralClubStandings,
  findGeneralPageId,
  generalClubPoints,
  matchStageToGeneral,
  parseGeneralPage,
  generalFromStored,
  planAutoSync,
  timeLisbon,
  type AutoPlan,
  type PublicGeneralAthlete,
  type GeneralMatch,
  type GeneralPage,
  buildGeneralStandings,
  buildStageAthletes,
  buildStageClubs,
  buildUrcStandings,
  computeClubStandings,
  crossCheckUrc,
  isDateInSeason,
  isUrcClub,
  matchCompetitionsToRaces,
  mergeStanding,
  parseClassificationPage,
  parseCollectivePage,
  parseCompetitionPage,
  docTypeFor,
  findPostbackTarget,
  hiddenFields,
  parseStageDocuments,
  type StageDocument,
  croquiDistances,
  type CroquiStart,
  memberAccess,
  memberCooldownOk,
  extractPdfJpegs,
  croquiDistancePatch,
  isPlaceholderDistances,
  parseCroquiStarts,
  parseRegulationStarts,
  autoDistancePatch,
  distancesFromStarts,
  validateHistoryCompetitions,
  type HistoryCompetition,
  rankAthletes,
  seasonStartYear,
  todayLisbon,
  type AthleteStanding,
  type ClassificationRow,
  type ClubRow,
  type CompetitionInfo,
  type FichaLite,
  type PendingRace,
  type StageInput,
} from './parse.ts'

const SITE = 'https://trofeuatletismocascais.pt'
const USER_AGENT = 'URCharneca-TrofeuSync/1.0 (+https://github.com/rpmariano/URCharneca)'
const FETCH_TIMEOUT_MS = 15_000
const GENERAL_TIMEOUT_MS = 40_000 // a geral da época tem ~10 MB; uma só tentativa, para caber no tempo da função
const STAGE_CONCURRENCY = 3 // pedidos em paralelo às etapas
const SCAN_CONCURRENCY = 6 // máximo pedido: ~6 em paralelo
const SCAN_PAUSE_MS = 150
const DEFAULT_SCAN_AHEAD = 80
const MAX_SCAN_AHEAD = 200

const DEFAULT_ORIGINS = [
  'https://rpmariano.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
]

function allowedOrigins(): string[] {
  const extra = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  return [...DEFAULT_ORIGINS, ...extra]
}

function corsHeaders(origin: string | null): Record<string, string> {
  const h: Record<string, string> = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
  if (origin && allowedOrigins().includes(origin)) h['Access-Control-Allow-Origin'] = origin
  return h
}

function reply(status: number, body: Record<string, unknown>, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
  })
}

/** Intervalo mínimo entre atualizações pedidas por atletas (os administradores não têm limite). */
const MEMBER_COOLDOWN_MS = 10 * 60 * 1000
const COOLDOWN_MESSAGE = 'Já foi atualizado há poucos minutos. Tenta daqui a um bocado.'

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** GET com timeout e 1 nova tentativa em erros de rede/5xx. 404 -> null. */
async function fetchText(url: string, timeoutMs = FETCH_TIMEOUT_MS, attempts = 2): Promise<string | null> {
  let lastErr: unknown
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (res.status === 404) return null
      if (res.status >= 500) throw new Error(`HTTP ${res.status}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return await res.text()
    } catch (e) {
      lastErr = e
      await sleep(600)
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error('falha de rede')
}

/** A última geral oficial gravada (para o dia da prova); null se não houver uma desta época. */
async function storedGeneral(db: Db, season: string, state: AutoState): Promise<GeneralPage | null> {
  if (state.general_season !== season || !state.general_stages?.length) return null
  const { data, error } = await db.from('trofeu_general_standings').select('athletes').eq('season', season).maybeSingle()
  if (error || !Array.isArray(data?.athletes) || data.athletes.length === 0) return null
  return generalFromStored(season, state.general_stages, data.athletes as PublicGeneralAthlete[])
}

/**
 * Lê a classificação geral oficial da época em curso (o id vem do menu do site). Devolve null, com aviso,
 * se não for possível lê-la ou se for de outra época.
 */
async function fetchGeneral(season: string, warnings: string[]): Promise<GeneralPage | null> {
  const fallback = 'fica a última geral oficial gravada (ou, se não houver, os pontos de cada prova)'
  try {
    const home = await fetchText(`${SITE}/`)
    const id = home ? findGeneralPageId(home) : null
    if (id == null) {
      warnings.push(`Não foi encontrada a classificação geral oficial no site do Troféu; ${fallback}.`)
      return null
    }
    const html = await fetchText(`${SITE}/Trofeu/${id}`, GENERAL_TIMEOUT_MS, 1)
    const page = html ? parseGeneralPage(html) : null
    if (!page || page.rows.length === 0) {
      warnings.push(`A classificação geral oficial do Troféu está vazia ou não foi possível lê-la; ${fallback}.`)
      return null
    }
    if (page.season !== season) {
      warnings.push(`A classificação geral oficial do site é de outra época (${page.season ?? 'desconhecida'}); ${fallback}.`)
      return null
    }
    return page
  } catch {
    warnings.push(`Falha de ligação ao ler a classificação geral oficial do Troféu; ${fallback}.`)
    return null
  }
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (true) {
      const i = next++
      if (i >= items.length) return
      out[i] = await fn(items[i])
    }
  })
  await Promise.all(workers)
  return out
}

interface RaceRow {
  id: string
  title: string
  date: string
  start_time?: string | null
  trophy_stage_number: number | null
  trofeu_competition_id: number | null
}

/** Estado da atualização automática (tabela trofeu_sync_auto, uma linha; só o service role a lê). */
interface AutoState {
  hook_secret: string
  general_season: string | null
  general_stages: string[] | null
  last_daily_on: string | null
}

interface PersonRow {
  id: string
  name: string
  birth_date: string | null
  dorsal_trofeu: string | null
  dorsais_trofeu: Record<string, string> | null
}

function toFichas(rows: PersonRow[], season: string, isYouth: boolean): FichaLite[] {
  return rows.map((p) => ({
    id: p.id,
    name: p.name,
    birthYear: birthYearFromDate(p.birth_date),
    isYouth,
    dorsal: p.dorsais_trofeu?.[season] ?? (season === '2026/2027' ? (p.dorsal_trofeu ?? undefined) : undefined),
  }))
}

// deno-lint-ignore no-explicit-any
type Db = any

async function discoverCompetitionIds(
  pending: PendingRace[],
  anchorId: number,
  scanAhead: number,
  usedIds: Set<number>,
): Promise<{ matches: { raceId: string; competitionId: number }[]; ambiguous: string[]; scanned: number }> {
  const found: { id: number; info: CompetitionInfo }[] = []
  const dates = new Set(pending.map((r) => r.date))
  const foundDates = new Set<string>()
  let scanned = 0
  for (let start = anchorId + 1; start <= anchorId + scanAhead; start += SCAN_CONCURRENCY) {
    if ([...dates].every((d) => foundDates.has(d))) break // early-exit: todas as datas já têm candidato
    const ids = Array.from(
      { length: Math.min(SCAN_CONCURRENCY, anchorId + scanAhead - start + 1) },
      (_, i) => start + i,
    )
    const chunk = await Promise.all(
      ids.map(async (id) => {
        try {
          const html = await fetchText(`${SITE}/Competicoes/${id}`)
          return html ? { id, info: parseCompetitionPage(html) } : null
        } catch {
          return null // tolerar erros: o id fica por ver nesta execução
        }
      }),
    )
    scanned += ids.length
    for (const c of chunk) {
      if (c?.info) {
        found.push({ id: c.id, info: c.info })
        if (dates.has(c.info.date)) foundDates.add(c.info.date)
      }
    }
    await sleep(SCAN_PAUSE_MS)
  }
  return { ...matchCompetitionsToRaces(pending, found, usedIds), scanned }
}

/** Documentos de uma competição: abre a página e reenvia o formulário do botão "Regulamentos e Notas". */
async function fetchStageDocuments(competitionId: number): Promise<StageDocument[]> {
  const url = `${SITE}/Competicoes/${competitionId}`
  const first = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  })
  if (!first.ok) throw new Error(`HTTP ${first.status}`)
  const html = await first.text()
  const target = findPostbackTarget(html, /Regulamentos e Notas/i)
  if (!target) return []
  const cookie = (first.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ')
  const form = new URLSearchParams({ ...hiddenFields(html), __EVENTTARGET: target, __EVENTARGUMENT: '' })
  const second = await fetch(url, {
    method: 'POST',
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'text/html',
      'Content-Type': 'application/x-www-form-urlencoded',
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: form.toString(),
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  })
  if (!second.ok) throw new Error(`HTTP ${second.status}`)
  return parseStageDocuments(await second.text())
}

/** Mapa do percurso tirado do croqui: a imagem e as horas das partidas que estão na mesma página. */
interface CroquiMap {
  jpeg: Uint8Array
  times: string[]
}

/**
 * Distâncias, partidas (hora, metros, escalões) e mapas lidos do croqui (PDF). null se não for possível ler.
 * Os croquis têm uma página por percurso, cada uma com um mapa (JPEG) e as partidas desse percurso.
 */
async function distancesFromCroqui(
  url: string
): Promise<{ distances: string[]; children: string[]; starts: CroquiStart[]; maps: CroquiMap[] } | null> {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
    if (!res.ok) return null
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (String.fromCharCode(...bytes.slice(0, 4)) !== '%PDF') return null
    const { text } = await extractText(await getDocumentProxy(bytes.slice()), { mergePages: false })
    const pages = Array.isArray(text) ? text : [text]
    const starts = parseCroquiStarts(pages.join(' '))
    const out = croquiDistances(starts)
    if (out.distances.length === 0) return null
    // Um mapa por página com partidas; se as contas não baterem, os mapas ficam sem horas
    const jpegs = extractPdfJpegs(bytes)
    const pageTimes = pages.map((t) => parseCroquiStarts(t).map((s) => s.time)).filter((t) => t.length > 0)
    const maps = jpegs.map((jpeg, i) => ({ jpeg: jpeg.bytes, times: jpegs.length === pageTimes.length ? pageTimes[i] : [] }))
    return { ...out, starts, maps }
  } catch {
    return null
  }
}

/** Partidas lidas do regulamento da prova (PDF). null se não for possível ler com segurança. */
async function startsFromRegulation(url: string): Promise<CroquiStart[] | null> {
  try {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
    if (!res.ok) return null
    const bytes = new Uint8Array(await res.arrayBuffer())
    if (String.fromCharCode(...bytes.slice(0, 4)) !== '%PDF') return null
    const { text } = await extractText(await getDocumentProxy(bytes), { mergePages: false })
    const starts = parseRegulationStarts(Array.isArray(text) ? text.join(' ') : text)
    return croquiDistances(starts).distances.length > 0 ? starts : null
  } catch {
    return null
  }
}

/** Grava os mapas no armazenamento público (pasta croquis/<prova>/) e devolve os endereços. */
async function saveCourseMaps(db: Db, raceId: string, croquiUrl: string, maps: CroquiMap[]): Promise<{ url: string; times: string[] }[]> {
  const out: { url: string; times: string[] }[] = []
  for (const [i, m] of maps.entries()) {
    // O nome muda com o croqui: uma versão corrigida não fica escondida pela cache
    const path = `${raceId}/${shortHash(croquiUrl)}-${i + 1}.jpg`
    const { error } = await db.storage.from('croquis').upload(path, m.jpeg, { contentType: 'image/jpeg', upsert: true })
    if (error) continue
    out.push({ url: db.storage.from('croquis').getPublicUrl(path).data.publicUrl, times: m.times })
  }
  return out
}

const shortHash = (text: string) => {
  let h = 0
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) | 0
  return (h >>> 0).toString(36)
}

interface DocRaceRow {
  id: string
  title: string
  date: string
  trophy_stage_number: number | null
  trofeu_competition_id: number | null
  documents: Array<{ id: string; url: string; type?: string; title?: string }> | null
  distances: string[] | null
  children_distances: string[] | null
  croqui_starts: CroquiStart[] | null
  course_maps: unknown[] | null
}

/**
 * Procura documentos novos no site para as etapas do Troféu: as próximas (até 5 meses) e as do último mês,
 * ou só a etapa pedida. Grava os novos em `races.documents` (marcados como novos) e avisa a equipa.
 */
async function handleDocs(db: Db, raceId: string | undefined, scanAhead: number, cors: Record<string, string>): Promise<Response> {
  const { data: allRaces, error } = await db
    .from('races')
    .select('id,title,date,trophy_stage_number,trofeu_competition_id,documents,distances,children_distances,croqui_starts,course_maps')
    .eq('category', 'trofeu_cascais')
  if (error) throw new HttpError(500, 'Não foi possível ler as provas do Troféu.')
  const races = (allRaces ?? []) as DocRaceRow[]
  const today = todayLisbon()
  const from = new Date(Date.parse(today) - 31 * 864e5).toISOString().slice(0, 10)
  const until = new Date(Date.parse(today) + 150 * 864e5).toISOString().slice(0, 10)
  const targets = raceId
    ? races.filter((r) => r.id === raceId)
    : races.filter((r) => r.trophy_stage_number != null && r.date >= from && r.date <= until)
  if (targets.length === 0) throw new HttpError(404, 'Etapa do Troféu não encontrada.')

  // Ids de competição em falta: procura no site pela data (como nas classificações)
  const knownIds = races.map((r) => r.trofeu_competition_id).filter((x): x is number => typeof x === 'number')
  const idByRace = new Map<string, number>()
  for (const r of targets) if (r.trofeu_competition_id != null) idByRace.set(r.id, r.trofeu_competition_id)
  const missing = targets.filter((r) => !idByRace.has(r.id))
  const warnings: string[] = []
  const discovered = new Set<string>()
  if (missing.length > 0 && knownIds.length > 0) {
    const res = await discoverCompetitionIds(
      missing.map((r) => ({ id: r.id, date: r.date, title: r.title })),
      Math.max(...knownIds),
      scanAhead,
      new Set(knownIds),
    )
    for (const m of res.matches) {
      idByRace.set(m.raceId, m.competitionId)
      discovered.add(m.raceId)
    }
  }
  for (const r of targets) {
    if (!idByRace.has(r.id)) warnings.push(`Etapa ${r.trophy_stage_number ?? '?'}: ainda não está no site do Troféu.`)
  }

  const nowIso = new Date().toISOString()
  const found: { race_id: string; stage: number | null; title: string; type: string }[] = []
  const distancesSet: { race_id: string; stage: number | null; distances: string[]; children: string[] }[] = []
  const withId = targets.filter((r) => idByRace.has(r.id))
  await mapLimit(withId, STAGE_CONCURRENCY, async (race) => {
    const competitionId = idByRace.get(race.id)!
    let docs: StageDocument[]
    try {
      docs = await fetchStageDocuments(competitionId)
    } catch {
      warnings.push(`Etapa ${race.trophy_stage_number ?? '?'}: não foi possível ler os documentos no site.`)
      return
    }
    const existing = race.documents ?? []
    const known = new Set(existing.map((d) => d.url))
    const fresh = docs
      .filter((d) => !known.has(SITE + d.path))
      .map((d) => ({
        id: `doc-${competitionId}-${shortHash(d.path)}`,
        title: d.title,
        type: docTypeFor(d.title),
        url: SITE + d.path,
        detected_at: nowIso,
        is_new: true,
      }))
    const patch: Record<string, unknown> = { last_doc_check_at: nowIso }
    if (discovered.has(race.id)) patch.trofeu_competition_id = competitionId
    if (fresh.length > 0) patch.documents = [...existing, ...fresh]
    // Distâncias da prova: lidas do croqui quando chega um novo ou enquanto ainda estão por definir
    const croqui = [...fresh, ...existing].find((d) => d.type === 'croqui')
    const freshCroqui = fresh.some((d) => d.type === 'croqui')
    // (também quando ainda não há horários por escalão guardados)
    // null = o croqui ainda não foi lido para isto (lista vazia = lido, sem nada): lê-se uma vez, não em cada verificação
    const noStarts = race.croqui_starts == null
    const noMaps = race.course_maps == null
    const rewriteDistances = freshCroqui || isPlaceholderDistances(race.distances)
    if (croqui && (rewriteDistances || noStarts || noMaps)) {
      // O croqui mais recente (pode haver uma versão corrigida)
      const latest = [...existing, ...fresh].filter((d) => d.type === 'croqui').pop() ?? croqui
      const dist = await distancesFromCroqui(latest.url)
      if (dist) {
        // Um croqui novo manda; a voltar a ler o mesmo, só muda o que está por definir ou veio da sincronização
        const change = freshCroqui ? croquiDistancePatch(dist) : autoDistancePatch(race, dist)
        Object.assign(patch, change)
        if (change.distances || change.children_distances) {
          distancesSet.push({ race_id: race.id, stage: race.trophy_stage_number, distances: dist.distances, children: dist.children })
        }
        patch.croqui_starts = dist.starts
        if (dist.maps.length === 0) patch.course_maps = []
        else {
          const saved = await saveCourseMaps(db, race.id, latest.url, dist.maps)
          // Se a gravação falhar fica null, para tentar outra vez na próxima verificação
          if (saved.length > 0) patch.course_maps = saved
          else warnings.push(`Etapa ${race.trophy_stage_number ?? '?'}: não foi possível guardar o mapa do percurso.`)
        }
      } else if (freshCroqui) {
        warnings.push(`Etapa ${race.trophy_stage_number ?? '?'}: não foi possível ler as distâncias do croqui.`)
      }
    }
    // Enquanto o croqui não sai (ou não se consegue ler), valem as distâncias e horas do regulamento da prova
    // Lê-se em cada verificação: assim uma versão corrigida que falhe uma vez volta a ser tentada
    const regulations = [...existing, ...fresh].filter((d) => d.type === 'regulamento_prova').reverse()
    const automatic = !croqui && distancesFromStarts(race.distances, race.croqui_starts)
    if (regulations.length > 0 && !patch.distances && (isPlaceholderDistances(race.distances) || automatic)) {
      let starts: CroquiStart[] | null = null
      for (const d of regulations) {
        starts = await startsFromRegulation(d.url)
        if (starts) break
        // Já havia horas e o mais recente não se lê: ficam as que estão. Nunca se volta às de um regulamento mais antigo
        if (automatic) {
          warnings.push(`Etapa ${race.trophy_stage_number ?? '?'}: não foi possível ler as horas e distâncias do regulamento mais recente.`)
          break
        }
      }
      if (starts) {
        const read = croquiDistances(starts)
        const change = autoDistancePatch(race, read)
        Object.assign(patch, change)
        patch.croqui_starts = starts
        if (change.distances || change.children_distances) {
          distancesSet.push({ race_id: race.id, stage: race.trophy_stage_number, distances: read.distances, children: read.children })
        }
      }
    }
    const { error: upErr } = await db.from('races').update(patch).eq('id', race.id)
    if (upErr) {
      warnings.push(`Etapa ${race.trophy_stage_number ?? '?'}: não foi possível gravar os documentos.`)
      return
    }
    if (fresh.length === 0) return
    for (const d of fresh) found.push({ race_id: race.id, stage: race.trophy_stage_number, title: d.title, type: d.type })
    const { error: nErr } = await db.from('notifications').insert({
      id: `notif-docs-${race.id}-${shortHash(fresh.map((d) => d.url).join('|'))}`,
      title: `Nova documentação: etapa ${race.trophy_stage_number ?? ''} do Troféu`.replace('  ', ' '),
      message: `Já estão no site do Troféu: ${fresh.map((d) => d.title).join(', ')}.`,
      type: 'new_document',
      related_race_id: race.id,
      created_by_name: 'Sincronização Troféu Cascais',
      created_at: nowIso,
      pinned: fresh.some((d) => d.type === 'croqui'),
      read_by: [],
    })
    if (nErr) warnings.push(`Etapa ${race.trophy_stage_number ?? '?'}: documentos gravados, mas o aviso à equipa falhou.`)
  })

  console.log(`trofeu-sync docs: etapas=${withId.length} novos=${found.length}`)
  return reply(200, {
    ok: true,
    races_checked: withId.length,
    new_documents: found,
    distances_updated: distancesSet,
    warnings,
    message:
      found.length > 0
        ? `${found.length} ${found.length === 1 ? 'documento novo' : 'documentos novos'}: ${found.map((f) => `${f.title} (etapa ${f.stage})`).join(', ')}.`
        : `Sem documentos novos em ${withId.length} ${withId.length === 1 ? 'etapa' : 'etapas'}.`,
  }, cors)
}

/**
 * Importa a classificação de uma época passada a partir do site oficial: grava a classificação de cada
 * prova (trofeu_stage_results) e a geral individual de todos os clubes (trofeu_general_standings).
 * Não toca em trofeu_seasons: as classificações da equipa dessas épocas já estão guardadas e não se perdem.
 */
async function handleHistoryImport(db: Db, seasonRaw: unknown, competitionsRaw: unknown, cors: Record<string, string>): Promise<Response> {
  const season = typeof seasonRaw === 'string' ? seasonRaw.trim() : ''
  if (seasonStartYear(season) === null) throw new HttpError(400, 'Época inválida (esperava AAAA/AAAA).')
  const parsed = validateHistoryCompetitions(competitionsRaw)
  if (!parsed.ok) throw new HttpError(400, parsed.message)
  const competitions = parsed.value

  const { data: seasonRows, error: seasonErr } = await db
    .from('trofeu_seasons')
    .select('season,status,athlete_standings,club_standings')
    .eq('season', season)
  if (seasonErr) throw new HttpError(500, 'Não foi possível ler as épocas do Troféu.')
  const seasonRow = seasonRows?.[0]
  if (seasonRow?.status === 'open') {
    throw new HttpError(409, 'Esta é a época em curso: usa "Atualizar classificações".')
  }

  interface Fetched {
    c: HistoryCompetition
    rows: ClassificationRow[]
    clubs: ClubRow[]
  }
  let fetched: Fetched[]
  try {
    fetched = await mapLimit(competitions, STAGE_CONCURRENCY, async (c) => {
      const [indHtml, colHtml] = await Promise.all([
        fetchText(`${SITE}/Classificacao/${c.competition_id}/1`),
        fetchText(`${SITE}/Coletiva/${c.competition_id}/1`),
      ])
      return { c, rows: indHtml ? parseClassificationPage(indHtml) : [], clubs: colHtml ? parseCollectivePage(colHtml) : [] }
    })
  } catch {
    throw new HttpError(502, 'Não foi possível ler as classificações do site do Troféu (falha de ligação). Nada foi gravado; tenta de novo daqui a pouco.')
  }

  const withResults = fetched.filter((f) => f.rows.length > 0)
  const warnings = fetched
    .filter((f) => f.rows.length === 0)
    .map((f) => `Etapa P${f.c.stage}: o site não tem classificação publicada (competição ${f.c.competition_id}).`)
  if (withResults.length === 0) {
    throw new HttpError(404, 'O site oficial não tem classificações para as provas desta época. Nada foi gravado.')
  }

  const stageInputs: StageInput[] = withResults.map((f) => ({
    code: `P${f.c.stage}`,
    rows: f.rows,
    competitionId: f.c.competition_id,
    raceId: f.c.race_id,
  }))
  const ranked = rankAthletes(aggregateAthletes(stageInputs))
  const nowIso = new Date().toISOString()

  const stageRows = withResults.map((f) => ({
    season,
    stage: `P${f.c.stage}`,
    race_id: f.c.race_id ?? null,
    competition_id: f.c.competition_id,
    athletes: buildStageAthletes(f.rows),
    clubs: buildStageClubs(f.clubs),
    synced_at: nowIso,
  }))
  const { error: stErr } = await db.from('trofeu_stage_results').upsert(stageRows, { onConflict: 'season,stage' })
  if (stErr) throw new HttpError(500, 'Não foi possível gravar as classificações das provas.')
  // Não substitui uma geral oficial do Troféu já gravada para esta época (a versão da prova é pior)
  const { data: st } = await db.from('trofeu_sync_auto').select('general_season,general_stages').eq('id', true).maybeSingle()
  const keepOfficial = st?.general_season === season && Array.isArray(st.general_stages) && st.general_stages.length > 0
  const general = buildGeneralStandings(ranked)
  if (!keepOfficial) {
    const { error: genErr } = await db
      .from('trofeu_general_standings')
      .upsert({ season, athletes: general, synced_at: nowIso }, { onConflict: 'season' })
    if (genErr) throw new HttpError(500, 'As provas foram gravadas, mas não foi possível gravar a classificação geral.')
  }

  // Classificação por clubes e atletas da equipa dessa época: só se a época ainda não os tiver
  // (nunca substitui o que já está guardado, que pode ter sido acertado à mão).
  let clubsFilled = 0
  let teamFilled = 0
  if (seasonRow) {
    const patch: Record<string, unknown> = {}
    const hasClubs = Array.isArray(seasonRow.club_standings) && seasonRow.club_standings.length > 0
    const hasTeam = Array.isArray(seasonRow.athlete_standings) && seasonRow.athlete_standings.length > 0
    if (!hasClubs) {
      const clubs = computeClubStandings(withResults.map((f) => ({ code: `P${f.c.stage}`, rows: f.clubs })), season)
      if (clubs.length > 0) {
        patch.club_standings = clubs
        clubsFilled = clubs.length
      }
    }
    if (!hasTeam) {
      const [{ data: profs, error: e1 }, { data: youths, error: e2 }] = await Promise.all([
        db.from('profiles').select('id,name,birth_date,dorsal_trofeu,dorsais_trofeu'),
        db.from('youth_athletes').select('id,name,birth_date,dorsal_trofeu,dorsais_trofeu'),
      ])
      if (e1 || e2) {
        warnings.push('Não foi possível ler as fichas: os atletas da equipa desta época ficaram por montar.')
      } else {
        const fichas = [...toFichas((profs ?? []) as PersonRow[], season, false), ...toFichas((youths ?? []) as PersonRow[], season, true)]
        const { standings } = buildUrcStandings(ranked, { season, totalSeasonStages: competitions.length, fichas })
        if (standings.length > 0) {
          patch.athlete_standings = standings.map((st) => ({ ...st, season_status: 'completed' }))
          teamFilled = standings.length
        }
      }
    }
    if (Object.keys(patch).length > 0) {
      const { error: upErr } = await db.from('trofeu_seasons').update(patch).eq('season', season)
      if (upErr) {
        warnings.push('A geral foi gravada, mas não foi possível montar a classificação por clubes e os atletas da equipa.')
        clubsFilled = 0
        teamFilled = 0
      }
    }
  } else {
    warnings.push(`A época ${season} não existe na app: só foi gravada a geral individual.`)
  }

  console.log(`trofeu-sync history: epoca=${season} etapas=${withResults.length} atletas=${general.length} clubes=${clubsFilled} equipa=${teamFilled}`)
  return reply(200, {
    ok: true,
    season,
    stages_imported: withResults.length,
    athletes: general.length,
    urc_athletes: general.filter((a) => a.urc).length,
    clubs_filled: clubsFilled,
    team_filled: teamFilled,
    warnings,
    message:
      `Época ${season}: ${general.length} atletas de todos os clubes em ${withResults.length} ${withResults.length === 1 ? 'prova' : 'provas'}.` +
      (clubsFilled ? ` Classificação por clubes montada (${clubsFilled} clubes).` : '') +
      (teamFilled ? ` ${teamFilled} atletas da U.R. Charneca.` : ''),
  }, cors)
}

async function handle(req: Request, cors: Record<string, string>): Promise<Response> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !anonKey || !serviceKey) {
    throw new HttpError(500, 'Função mal configurada: faltam variáveis de ambiente do Supabase.')
  }

  const db: Db = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

  // 1. Autenticação: administradores fazem tudo; qualquer membro com conta pode atualizar a classificação
  //    da época em curso e procurar documentos de uma prova (com intervalo mínimo entre pedidos).
  //    A base de dados (pg_cron) chama com o cabeçalho x-trofeu-cron igual a trofeu_sync_auto.hook_secret:
  //    só a classificação da época em curso, segundo as regras de planAutoSync.
  let isAdmin = false
  let autoState: AutoState | null = null
  const cronSecret = req.headers.get('x-trofeu-cron')
  if (cronSecret !== null) {
    const { data: cfg } = await db.from('trofeu_sync_auto').select('hook_secret,general_season,general_stages,last_daily_on').eq('id', true).maybeSingle()
    if (!cfg?.hook_secret || cronSecret.length !== cfg.hook_secret.length || cronSecret !== cfg.hook_secret) {
      throw new HttpError(401, 'Chamada automática não autorizada.')
    }
    autoState = cfg as AutoState
  } else {
    const auth = req.headers.get('Authorization') ?? ''
    const jwt = /^Bearer\s+(.+)$/i.exec(auth)?.[1]
    if (!jwt) throw new HttpError(401, 'Sem sessão. Inicia sessão para atualizar.')
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${jwt}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: adminFlag, error: adminErr } = await userClient.rpc('is_admin')
    if (adminErr) throw new HttpError(401, 'Sessão inválida ou expirada. Volta a iniciar sessão.')
    isAdmin = adminFlag === true
    let member = isAdmin
    if (!member) {
      // Adultos com login e menores com conta própria (os mesmos que a app trata como autenticados)
      const { data: myIds } = await userClient.rpc('my_ids')
      member = Array.isArray(myIds) && myIds.length > 0
    }
    if (!member) throw new HttpError(403, 'Só membros da equipa com conta podem atualizar o Troféu.')
  }
  const auto = autoState !== null
  // Estado da geral oficial gravada (também no pedido manual; a tabela pode ainda não existir)
  let syncState: AutoState | null = autoState
  if (!syncState) {
    const { data } = await db.from('trofeu_sync_auto').select('general_season,general_stages,last_daily_on').eq('id', true).maybeSingle()
    syncState = data ? ({ hook_secret: '', ...data } as AutoState) : null
  }

  // 2. Pedido
  let body: {
    season?: unknown
    dry_run?: unknown
    scan_ahead?: unknown
    docs?: unknown
    race_id?: unknown
    history_import?: unknown
    competitions?: unknown
  } = {}
  try {
    const text = await req.text()
    if (text.trim()) body = JSON.parse(text)
  } catch {
    throw new HttpError(400, 'Corpo do pedido inválido: esperava JSON.')
  }
  if (auto) body = {} // a chamada automática só atualiza a época em curso, nunca em ensaio
  // Ensaio e procura alargada só para administradores: um ensaio não grava nada e escaparia ao intervalo
  const dryRun = isAdmin && body.dry_run === true
  const scanAhead =
    isAdmin
      ? Math.min(MAX_SCAN_AHEAD, Math.max(1, typeof body.scan_ahead === 'number' ? Math.floor(body.scan_ahead) : DEFAULT_SCAN_AHEAD))
      : DEFAULT_SCAN_AHEAD

  // Atletas (não administradores): só o que é seguro e com intervalo, para não sobrecarregar o site do Troféu
  if (!isAdmin && !auto) {
    const access = memberAccess({ historyImport: body.history_import === true, docs: body.docs === true, raceId: body.race_id, season: body.season })
    if (!access.ok) throw new HttpError(403, access.message)
    // O pedido marca logo a hora, mesmo que o site ainda não tenha nada: o intervalo conta sempre
    const now = Date.now()
    const stamp = new Date(now).toISOString()
    if (body.docs === true) {
      const raceId = body.race_id as string
      const { data: r } = await db.from('races').select('last_doc_check_at').eq('id', raceId).eq('category', 'trofeu_cascais').maybeSingle()
      if (!r) throw new HttpError(404, 'Prova não encontrada.')
      if (!memberCooldownOk(r.last_doc_check_at, now, MEMBER_COOLDOWN_MS)) throw new HttpError(429, COOLDOWN_MESSAGE)
      await db.from('races').update({ last_doc_check_at: stamp }).eq('id', raceId)
    } else {
      const { data: s } = await db
        .from('trofeu_seasons')
        .select('season,last_member_request_at')
        .eq('status', 'open')
        .order('season', { ascending: false })
        .limit(1)
      const open = s?.[0]
      if (open) {
        if (!memberCooldownOk(open.last_member_request_at, now, MEMBER_COOLDOWN_MS)) throw new HttpError(429, COOLDOWN_MESSAGE)
        await db.from('trofeu_seasons').update({ last_member_request_at: stamp }).eq('season', open.season)
      }
    }
  }

  // Época passada: importa a classificação completa (todos os clubes) sem mexer em trofeu_seasons
  if (body.history_import === true) {
    return await handleHistoryImport(db, body.season, body.competitions, cors)
  }

  // Só documentos (croquis, regulamentos): pedido do botão "Procurar novos documentos" e da verificação automática
  if (body.docs === true) {
    return await handleDocs(db, typeof body.race_id === 'string' ? body.race_id : undefined, scanAhead, cors)
  }

  // 3. Época
  let seasonQuery = db.from('trofeu_seasons').select('*')
  seasonQuery =
    typeof body.season === 'string' && body.season
      ? seasonQuery.eq('season', body.season)
      : seasonQuery.eq('status', 'open').order('season', { ascending: false }).limit(1)
  const { data: seasonRows, error: seasonErr } = await seasonQuery
  if (seasonErr) throw new HttpError(500, 'Não foi possível ler as épocas do Troféu.')
  const seasonRow = seasonRows?.[0]
  if (!seasonRow) throw new HttpError(404, 'Não existe nenhuma época do Troféu em curso na base de dados.')
  if (!isAdmin && seasonRow.status !== 'open') throw new HttpError(403, 'Só os administradores podem atualizar épocas já fechadas.')
  const season: string = seasonRow.season
  if (seasonStartYear(season) === null) throw new HttpError(500, 'Época com formato inesperado (esperava AAAA/AAAA).')

  // 4. Provas da época
  const { data: allRaces, error: racesErr } = await db
    .from('races')
    .select('id,title,date,start_time,trophy_stage_number,trofeu_competition_id')
    .eq('category', 'trofeu_cascais')
  if (racesErr) throw new HttpError(500, 'Não foi possível ler as provas do Troféu.')
  const races = (allRaces ?? []) as RaceRow[]
  const seasonRaces = races
    .filter((r) => isDateInSeason(r.date, season) && r.trophy_stage_number != null)
    .sort((a, b) => a.date.localeCompare(b.date))
  const totalSeasonStages = seasonRaces.length || (Array.isArray(seasonRow.stages) ? seasonRow.stages.length : 0)
  const today = todayLisbon()

  // Chamada automática: as regras decidem se há algo a fazer agora e de que forma
  let plan: AutoPlan | null = null
  if (autoState) {
    plan = planAutoSync({
      today,
      time: timeLisbon(),
      races: seasonRaces.map((r) => ({ date: r.date, start_time: r.start_time, stage: `P${r.trophy_stage_number}` })),
      generalStages: autoState.general_season === season ? autoState.general_stages ?? [] : [],
      lastDaily: autoState.last_daily_on,
    })
    if (plan.kind === 'none') return reply(200, { ok: true, auto: plan, message: `Nada a fazer: ${plan.reason}.` }, cors)
    // A diária marca-se logo, para não repetir de 5 em 5 minutos se o site falhar
    if (plan.kind === 'full') await db.from('trofeu_sync_auto').update({ last_daily_on: today }).eq('id', true)
  }
  const pastRaces = seasonRaces.filter((r) => r.date <= today)
  if (pastRaces.length === 0) {
    return reply(200, {
      ok: true, season, stages: [], athletes_updated: 0, unmatched: [],
      message: 'Ainda não há provas desta época realizadas. Nada para sincronizar.',
    }, cors)
  }

  // 5. Descoberta de ids em falta (por data)
  const knownIds = races.map((r) => r.trofeu_competition_id).filter((x): x is number => typeof x === 'number')
  const idByRace = new Map<string, number>()
  for (const r of pastRaces) if (r.trofeu_competition_id != null) idByRace.set(r.id, r.trofeu_competition_id)
  const missing = pastRaces.filter((r) => !idByRace.has(r.id))
  const warnings: string[] = []
  const discovered: { stage: string; competition_id: number }[] = []
  if (missing.length > 0) {
    if (knownIds.length === 0) {
      warnings.push('Sem nenhum id de competição conhecido como ponto de partida; não foi possível descobrir ids novos.')
    } else {
      const anchor = Math.max(...knownIds)
      const res = await discoverCompetitionIds(
        missing.map((r) => ({ id: r.id, date: r.date, title: r.title })),
        anchor,
        scanAhead,
        new Set(knownIds),
      )
      for (const m of res.matches) {
        idByRace.set(m.raceId, m.competitionId)
        const race = missing.find((r) => r.id === m.raceId)
        discovered.push({ stage: `P${race?.trophy_stage_number}`, competition_id: m.competitionId })
        // Grava já o id: no dia da prova a atualização repete-se e não deve voltar a procurá-lo no site
        if (!dryRun && race) {
          const { error } = await db.from('races').update({ trofeu_competition_id: m.competitionId }).eq('id', race.id)
          if (!error) race.trofeu_competition_id = m.competitionId
        }
      }
      for (const raceId of res.ambiguous) {
        const race = missing.find((r) => r.id === raceId)
        warnings.push(`Etapa P${race?.trophy_stage_number}: várias competições na mesma data; id não associado.`)
      }
      const stillMissing = missing.filter((r) => !idByRace.has(r.id) && !res.ambiguous.includes(r.id))
      for (const r of stillMissing) {
        warnings.push(`Etapa P${r.trophy_stage_number}: competição ainda não encontrada no site (procurados ${res.scanned} ids a seguir ao ${anchor}).`)
      }
    }
  }

  // 5b. Dia da prova (automático, de 5 em 5 minutos): só a classificação da prova do dia, em
  //     trofeu_stage_results. Não lê as outras etapas nem a geral, nem mexe na época: isso faz-se na
  //     atualização diária ou no pedido manual. Poupa o site do Troféu e não arrisca as tabelas da época.
  if (plan?.kind === 'stage') {
    const race = pastRaces.find((r) => `P${r.trophy_stage_number}` === plan.stage)
    const competitionId = race ? idByRace.get(race.id) : undefined
    if (!race || competitionId === undefined) {
      return reply(200, { ok: true, auto: plan, season, warnings, message: `Prova ${plan.stage}: competição ainda não encontrada no site.` }, cors)
    }
    let indHtml: string | null
    let colHtml: string | null
    try {
      ;[indHtml, colHtml] = await Promise.all([
        fetchText(`${SITE}/Classificacao/${competitionId}/1`),
        fetchText(`${SITE}/Coletiva/${competitionId}/1`),
      ])
    } catch {
      throw new HttpError(502, 'Não foi possível ler a classificação da prova no site do Troféu. Nada foi gravado.')
    }
    const rows = indHtml ? parseClassificationPage(indHtml) : []
    const clubs = colHtml ? parseCollectivePage(colHtml) : []
    if (rows.length === 0) {
      return reply(200, { ok: true, auto: plan, season, warnings, message: `Prova ${plan.stage}: o site ainda não publicou a classificação.` }, cors)
    }
    const { error } = await db.from('trofeu_stage_results').upsert({
      season,
      stage: plan.stage,
      race_id: race.id,
      competition_id: competitionId,
      athletes: buildStageAthletes(rows),
      clubs: buildStageClubs(clubs),
      synced_at: new Date().toISOString(),
    }, { onConflict: 'season,stage' })
    if (error) throw new HttpError(500, 'Não foi possível gravar a classificação da prova.')
    console.log(`trofeu-sync: auto=stage etapa=${plan.stage} atletas=${rows.length} clubes=${clubs.length}`)
    return reply(200, {
      ok: true, auto: plan, season, warnings,
      stages: [{ stage: plan.stage, competition_id: competitionId, date: race.date, urc_athletes: rows.filter((r) => isUrcClub(r.club)).length }],
      message: `Classificação da prova ${plan.stage} atualizada (${rows.length} atletas).`,
    }, cors)
  }

  // 6. Classificações de cada etapa realizada com id conhecido
  const withId = pastRaces.filter((r) => idByRace.has(r.id))
  interface Fetched {
    race: RaceRow
    competitionId: number
    rows: ClassificationRow[]
    clubs: ClubRow[]
  }
  let fetched: Fetched[]
  try {
    fetched = await mapLimit(withId, STAGE_CONCURRENCY, async (race) => {
      const competitionId = idByRace.get(race.id)!
      const [indHtml, colHtml] = await Promise.all([
        fetchText(`${SITE}/Classificacao/${competitionId}/1`),
        fetchText(`${SITE}/Coletiva/${competitionId}/1`),
      ])
      return {
        race,
        competitionId,
        rows: indHtml ? parseClassificationPage(indHtml) : [],
        clubs: colHtml ? parseCollectivePage(colHtml) : [],
      }
    })
  } catch {
    throw new HttpError(502, 'Não foi possível ler as classificações do site do Troféu (falha de ligação). Nada foi gravado; tenta de novo daqui a pouco.')
  }

  const withResults = fetched.filter((f) => f.rows.length > 0)
  // Salvaguarda: não apagar etapas que já estavam gravadas se o site deixar de as mostrar.
  const existingStandings: AthleteStanding[] = Array.isArray(seasonRow.athlete_standings) ? seasonRow.athlete_standings : []
  const codesNow = new Set(withResults.map((f) => `P${f.race.trophy_stage_number}`))
  const lost = new Set<string>()
  for (const st of existingStandings) for (const code of Object.keys(st.points_per_stage ?? {})) if (!codesNow.has(code)) lost.add(code)
  if (lost.size > 0) {
    throw new HttpError(
      409,
      `O site não devolveu resultados das etapas já gravadas (${[...lost].sort().join(', ')}). Nada foi alterado, para não perder dados.`,
    )
  }
  if (withResults.length === 0) {
    return reply(200, {
      ok: true, season, stages: fetched.map((f) => ({ stage: `P${f.race.trophy_stage_number}`, competition_id: f.competitionId, date: f.race.date, urc_athletes: 0 })),
      athletes_updated: 0, unmatched: [], warnings,
      message: 'O site ainda não tem classificações publicadas para as provas realizadas.',
    }, cors)
  }

  // 6b. Classificação geral oficial: os pontos de cada prova recalculados só com Cascais. Tem prioridade
  // sobre a classificação da prova; se não for possível lê-la, ficam os pontos da prova (com aviso).
  // Se o site falhar, usa-se a última geral oficial gravada. Nunca se grava a versão da prova por cima dela.
  const fromSite = await fetchGeneral(season, warnings)
  const generalFromSite = fromSite !== null
  const hasStoredOfficial = syncState?.general_season === season && (syncState.general_stages?.length ?? 0) > 0
  const general = fromSite ?? (hasStoredOfficial && syncState ? await storedGeneral(db, season, syncState) : null)
  if (!general && hasStoredOfficial) {
    throw new HttpError(503, 'Não foi possível ler a classificação geral oficial do Troféu nem a última cópia gravada. Nada foi alterado; tenta de novo daqui a pouco.')
  }
  const matchesByStage: Record<string, Map<ClassificationRow, GeneralMatch>> = {}
  if (general) {
    for (const f of withResults) {
      const code = `P${f.race.trophy_stage_number}`
      if (!general.stageCodes.includes(code)) {
        warnings.push(`Etapa ${code}: ainda não está na classificação geral oficial; contam os pontos da prova.`)
        continue
      }
      const { matches, unmatched } = matchStageToGeneral(code, f.rows, f.clubs, general.rows)
      matchesByStage[code] = matches
      if (unmatched.length > 0) {
        const urc = unmatched.filter((g) => isUrcClub(g.club)).map((g) => g.name)
        const who = urc.length > 0 ? `, da equipa: ${urc.slice(0, 5).join(', ')}${urc.length > 5 ? '…' : ''}` : ''
        warnings.push(`Etapa ${code}: ${unmatched.length} atleta(s) da geral sem correspondência na prova${who}. Ficam com os pontos da prova.`)
      }
    }
  }

  // 7. Fichas (por dorsal da época, senão por nome)
  const [{ data: profs, error: e1 }, { data: youths, error: e2 }] = await Promise.all([
    db.from('profiles').select('id,name,birth_date,dorsal_trofeu,dorsais_trofeu'),
    db.from('youth_athletes').select('id,name,birth_date,dorsal_trofeu,dorsais_trofeu'),
  ])
  if (e1 || e2) throw new HttpError(500, 'Não foi possível ler as fichas dos atletas.')
  const fichas = [...toFichas((profs ?? []) as PersonRow[], season, false), ...toFichas((youths ?? []) as PersonRow[], season, true)]

  // 8. Cálculos
  const stageInputs: StageInput[] = withResults.map((f) => {
    const code = `P${f.race.trophy_stage_number}`
    const m = matchesByStage[code]
    return { code, rows: m ? applyGeneralToStage(f.rows, m) : f.rows, competitionId: f.competitionId, raceId: f.race.id }
  })
  const ranked = rankAthletes(aggregateAthletes(stageInputs))
  const { standings, unmatched } = buildUrcStandings(ranked, { season, totalSeasonStages, fichas })
  const existingById = new Map(existingStandings.map((s) => [s.id, s]))
  const athleteStandings = standings.map((s) => mergeStanding(existingById.get(s.id), s))

  const provaClubs = withResults.map((f) => ({ code: `P${f.race.trophy_stage_number}`, rows: f.clubs }))
  const clubStandings = general ? computeGeneralClubStandings(general, provaClubs, season) : computeClubStandings(provaClubs, season)
  for (const f of withResults) {
    if (f.clubs.length === 0) warnings.push(`Etapa P${f.race.trophy_stage_number}: sem classificação coletiva no site; clubes incompletos.`)
    const diff = crossCheckUrc(f.rows, f.clubs)
    if (diff) warnings.push(`Etapa P${f.race.trophy_stage_number}: total da U.R. Charneca difere entre a coletiva (${diff.collective}) e a soma individual (${diff.individual}).`)
  }

  // 9. Gravação (só depois de tudo lido e calculado)
  const nowIso = new Date().toISOString()
  if (!dryRun) {
    for (const [raceId, competitionId] of idByRace) {
      const race = pastRaces.find((r) => r.id === raceId)
      if (race && race.trofeu_competition_id == null) {
        const { error } = await db.from('races').update({ trofeu_competition_id: competitionId }).eq('id', raceId)
        if (error) warnings.push(`Não foi possível gravar o id da competição da etapa P${race.trophy_stage_number}.`)
      }
    }
    const { error: upErr } = await db
      .from('trofeu_seasons')
      .update({ athlete_standings: athleteStandings, club_standings: clubStandings, last_synced_at: nowIso })
      .eq('season', season)
    if (upErr) throw new HttpError(500, 'Não foi possível gravar as classificações na base de dados.')

    // Classificações completas (todos os clubes): uma linha por etapa e a geral da época.
    // Só se escrevem as etapas lidas agora; as já gravadas que o site deixe de mostrar mantêm-se.
    const stageRows = withResults.map((f) => {
      const code = `P${f.race.trophy_stage_number}`
      const m = matchesByStage[code]
      return {
        season,
        stage: code,
        race_id: f.race.id,
        competition_id: f.competitionId,
        athletes: buildStageAthletes(f.rows, m),
        clubs: buildStageClubs(f.clubs, m && general ? generalClubPoints(general.rows, code) : undefined),
        synced_at: nowIso,
      }
    })
    const { error: stErr } = await db.from('trofeu_stage_results').upsert(stageRows, { onConflict: 'season,stage' })
    if (stErr) warnings.push('Não foi possível gravar as classificações completas de cada prova.')
    const { error: genErr } = await db
      .from('trofeu_general_standings')
      .upsert({
        season,
        athletes: general ? buildOfficialGeneral(general.rows, matchesByStage) : buildGeneralStandings(ranked),
        synced_at: nowIso,
      }, { onConflict: 'season' })
    if (genErr) warnings.push('Não foi possível gravar a classificação geral de todos os clubes.')
    // Provas já na geral oficial: é isto que termina a atualização diária automática
    if (general && generalFromSite && !genErr) {
      await db.from('trofeu_sync_auto').update({ general_season: season, general_stages: general.stageCodes }).eq('id', true)
    }
  }

  const stagesOut = fetched.map((f) => ({
    stage: `P${f.race.trophy_stage_number}`,
    competition_id: f.competitionId,
    date: f.race.date,
    urc_athletes: f.rows.filter((r) => isUrcClub(r.club)).length,
  }))
  console.log(`trofeu-sync: auto=${plan ? plan.kind : 'nao'} etapas=${withResults.length} geral_oficial=${general ? general.stageCodes.join('+') : 'nao'} atletas=${athleteStandings.length} clubes=${clubStandings.length} dry_run=${dryRun}`)
  return reply(200, {
    ok: true,
    season,
    dry_run: dryRun,
    ...(plan ? { auto: plan } : {}),
    stages: stagesOut,
    athletes_updated: athleteStandings.length,
    clubs_updated: clubStandings.length,
    discovered_ids: discovered,
    unmatched,
    warnings,
    message: dryRun
      ? `Simulação: ${athleteStandings.length} atletas e ${clubStandings.length} clubes calculados a partir de ${withResults.length} etapa(s); nada foi gravado.`
      : `Sincronização concluída: ${athleteStandings.length} atletas e ${clubStandings.length} clubes atualizados a partir de ${withResults.length} etapa(s).`,
  }, cors)
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('Origin')
  const cors = corsHeaders(origin)
  if (origin && !cors['Access-Control-Allow-Origin']) {
    return reply(403, { ok: false, message: 'Origem não autorizada.' }, cors)
  }
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (req.method !== 'POST') return reply(405, { ok: false, message: 'Método não permitido. Usa POST.' }, cors)
  try {
    return await handle(req, cors)
  } catch (e) {
    if (e instanceof HttpError) return reply(e.status, { ok: false, message: e.message }, cors)
    console.error('trofeu-sync: erro inesperado', e instanceof Error ? e.name : 'desconhecido')
    return reply(500, { ok: false, message: 'Erro inesperado na sincronização. Tenta de novo; se persistir, avisa o responsável técnico.' }, cors)
  }
})
