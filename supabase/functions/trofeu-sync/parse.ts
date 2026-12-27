// Parser e cálculos PUROS do Troféu de Atletismo de Cascais (sem imports Deno nem rede).
// Usado pela Edge Function `trofeu-sync` (index.ts) e testado em Node (tests/unit/trofeuParse.test.ts).

// ---------------------------------------------------------------------------
// Tipos (espelham TrofeuAthleteStanding / TrofeuClubStanding de src/types.ts)
// ---------------------------------------------------------------------------

export interface StageResult {
  /** Lugar no escalão: o da geral oficial (só Cascais) quando existe; senão o da prova */
  pos: number
  /** Pontos: os da geral oficial quando existe; senão os da prova */
  points: number
  time?: string
  competition_id?: number
  race_id?: string
  /** Lugar e pontos na classificação publicada da prova (todos os participantes), quando a geral os corrige */
  stage_pos?: number
  stage_points?: number
}

export interface AthleteStanding {
  id: string
  season: string
  season_status: 'open' | 'completed'
  escalao: string
  gender: 'M' | 'F'
  pos: number
  name: string
  birth_year: number
  team: string
  dorsal?: string
  points_per_stage: Record<string, number>
  total: number
  stages_participated: number
  total_season_stages: number
  eligible_for_prize: boolean
  is_urc: boolean
  matched_profile_id?: string
  is_youth?: boolean
  stage_results?: Record<string, StageResult>
}

export interface ClubStanding {
  season: string
  pos: number
  team: string
  points_per_stage: Record<string, number>
  total: number
  is_urc: boolean
  prize_amount_eur?: number
  /** Pontos pela classificação coletiva de cada prova (sem o acerto da geral oficial) */
  points_per_stage_prova?: Record<string, number>
  total_prova?: number
}

export interface CompetitionInfo {
  title: string
  /** AAAA-MM-DD */
  date: string
  time?: string
  location?: string
}

/** Uma linha da classificação individual de uma prova. */
export interface ClassificationRow {
  pos: number
  dorsal: string
  /** MAIÚSCULAS, tal como no site */
  name: string
  /** sigla do clube (ex.: "U R CHARNECA"); '' se sem clube */
  club: string
  /** escalão base sem género: "M35", "Seniores", "Sub-12" */
  escalaoBase: string
  gender: 'M' | 'F'
  /** rótulo no formato da app: "M35", "Seniores (M)", "Sub-12 (F)" */
  escalao: string
  time?: string
  points: number
  /** Preenchidos quando a geral oficial corrige a linha: lugar e pontos originais da prova */
  stagePos?: number
  stagePoints?: number
  /** Lugar do atleta na geral oficial da época (no escalão) */
  generalPos?: number
}

export interface ClubRow {
  pos: number
  sigla: string
  name: string
  athletes: number
  points: number
}

// ---------------------------------------------------------------------------
// Utilitários de texto
// ---------------------------------------------------------------------------

const NAMED_ENTITIES: Record<string, string> = {
  nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú',
  Aacute: 'Á', Eacute: 'É', Iacute: 'Í', Oacute: 'Ó', Uacute: 'Ú',
  atilde: 'ã', otilde: 'õ', Atilde: 'Ã', Otilde: 'Õ',
  agrave: 'à', Agrave: 'À', acirc: 'â', ecirc: 'ê', ocirc: 'ô',
  Acirc: 'Â', Ecirc: 'Ê', Ocirc: 'Ô', ccedil: 'ç', Ccedil: 'Ç',
}

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10)
      return Number.isFinite(code) && code > 0 && code < 0x110000 ? String.fromCodePoint(code) : whole
    }
    return NAMED_ENTITIES[body] ?? whole
  })
}

/** Remove etiquetas, decodifica entidades e normaliza espaços (incl. nbsp). */
export function cellText(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
}

/** Normaliza nomes: sem acentos, minúsculas, espaços únicos (igual a normalizeName da app). */
export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/schaller/g, 'shaller')
    .replace(/\s+/g, ' ')
    .trim()
}

const NAME_PARTICLES = new Set(['da', 'de', 'do', 'das', 'dos', 'e', 'di', 'du', 'del', 'van', 'von', 'der', 'den'])

/** "LUÍS FILIPE DA SILVA" -> "Luís Filipe da Silva" */
export function titleCaseName(name: string): string {
  const cap = (w: string) =>
    w.replace(/(^|[-'’])(\p{L})/gu, (_m, sep: string, ch: string) => sep + ch.toUpperCase())
  return name
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map((word, i) => {
      const lower = word.toLowerCase()
      if (i > 0 && NAME_PARTICLES.has(lower)) return lower
      return cap(lower)
    })
    .join(' ')
}

/** Sigla/nome do clube da U.R. Charneca. */
export function isUrcClub(label: string): boolean {
  const n = normalizeName(label).replace(/[^a-z]/g, '')
  return n === 'urcharneca' || n === 'uniaorecreativadacharneca'
}

// ---------------------------------------------------------------------------
// Pontos por prova (espelha TROFEU_POINTS_TABLE de src/data/trofeuData.ts;
// a Edge Function não pode importar de src/, há um teste que garante a igualdade)
// ---------------------------------------------------------------------------

export function pointsForPlace(place: number): number {
  if (!Number.isFinite(place) || place <= 0) return 0
  const top = [15, 13, 11, 10, 9, 8, 7, 6, 5, 4]
  if (place <= 10) return top[place - 1]
  if (place <= 20) return 3
  if (place <= 30) return 2
  return 1
}

// ---------------------------------------------------------------------------
// Parsing das páginas do site
// ---------------------------------------------------------------------------

function spanById(html: string, idSuffix: string): string {
  const re = new RegExp(`id="[^"]*${idSuffix}"[^>]*>([\\s\\S]*?)</`, 'i')
  const m = re.exec(html)
  return m ? cellText(m[1]) : ''
}

/**
 * /Competicoes/<id>. Ids inexistentes devolvem HTTP 200 com o modelo vazio,
 * por isso a página só "existe" se tiver título e data DD-MM-AAAA.
 */
export function parseCompetitionPage(html: string): CompetitionInfo | null {
  const title = spanById(html, 'EventoDetalhe_span_nome')
  const rawDate = spanById(html, 'EventoDetalhe_span_data')
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(rawDate)
  if (!title || !m) return null
  const time = /(\d{1,2}:\d{2})/.exec(spanById(html, 'EventoDetalhe_span_hora'))?.[1]
  const location = spanById(html, 'EventoDetalhe_span_localidade').replace(/\.$/, '') || undefined
  return { title, date: `${m[3]}-${m[2]}-${m[1]}`, time, location }
}

function tableRows(tableHtml: string): string[][] {
  const rows: string[][] = []
  for (const tr of tableHtml.match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
    const cells = tr.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) ?? []
    rows.push(cells)
  }
  return rows
}

/** Texto do clube: preferir o <span> (sigla); senão o alt da imagem; senão texto simples. */
function clubCell(cellHtml: string): string {
  const span = /<span[^>]*>([\s\S]*?)<\/span>/i.exec(cellHtml)
  if (span && cellText(span[1])) return cellText(span[1])
  const alt = /alt="([^"]*)"/i.exec(cellHtml)
  if (alt && cellText(alt[1])) return cellText(alt[1])
  return cellText(cellHtml)
}

function headerIndex(headers: string[], ...names: string[]): number {
  const norm = headers.map((h) => normalizeName(h).replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim())
  for (const n of names) {
    const i = norm.findIndex((h) => h === n)
    if (i >= 0) return i
  }
  return -1
}

/** "M35  (Masculino)" -> { base: "M35", gender: "M" } */
export function parseBlockHeader(raw: string): { base: string; gender: 'M' | 'F' | null } | null {
  const text = cellText(raw)
  if (!text) return null
  const g = /\((masculino|feminino|m|f)\)\s*$/i.exec(text)
  const base = text.replace(/\s*\((masculino|feminino|m|f)\)\s*$/i, '').trim()
  if (!base) return null
  let gender: 'M' | 'F' | null = null
  if (g) gender = g[1].toLowerCase().startsWith('f') ? 'F' : 'M'
  else if (/^[MF]\d{2}$/.test(base)) gender = base[0] as 'M' | 'F'
  return { base, gender }
}

/** Rótulo de escalão no formato da app: "M35" tal como está; os restantes com "(M)"/"(F)". */
export function escalaoLabel(base: string, gender: 'M' | 'F'): string {
  return /^[MF]\d{2}$/.test(base) ? base : `${base} (${gender})`
}

/**
 * /Classificacao/<id>/1 — classificação individual da prova. A página tem várias tabelas
 * (uma por escalão/género); o género e o escalão vêm do cabeçalho de cada bloco.
 */
export function parseClassificationPage(html: string): ClassificationRow[] {
  const out: ClassificationRow[] = []
  const tokenRe = /nome_bloco_\d+"[^>]*>([\s\S]*?)<\/span>|<table[\s\S]*?<\/table>/gi
  let currentBlock: { base: string; gender: 'M' | 'F' | null } | null = null
  let m: RegExpExecArray | null
  while ((m = tokenRe.exec(html)) !== null) {
    if (m[1] !== undefined) {
      currentBlock = parseBlockHeader(m[1])
      continue
    }
    const rows = tableRows(m[0])
    if (rows.length < 2) continue
    const headers = rows[0].map(cellText)
    const iPos = headerIndex(headers, 'pos', 'posicao')
    const iDorsal = headerIndex(headers, 'dorsal')
    const iName = headerIndex(headers, 'nome')
    if (iPos < 0 || iDorsal < 0 || iName < 0) continue
    const iClub = headerIndex(headers, 'clube')
    const iEsc = headerIndex(headers, 'escalao')
    const iTime = headerIndex(headers, 'marca', 'tempo')
    const iPts = headerIndex(headers, 'pontos')

    for (const cells of rows.slice(1)) {
      const pos = parseInt(cellText(cells[iPos] ?? ''), 10)
      if (!Number.isFinite(pos) || pos <= 0) continue // DNF/DQ/sem lugar: sem pontos
      const name = cellText(cells[iName] ?? '')
      if (!name) continue
      const dorsal = cellText(cells[iDorsal] ?? '')
      const club = iClub >= 0 ? clubCell(cells[iClub] ?? '') : ''
      const escCell = iEsc >= 0 ? cellText(cells[iEsc] ?? '') : ''
      const cellBlock = parseBlockHeader(escCell)
      const base = currentBlock?.base ?? cellBlock?.base ?? ''
      const gender = currentBlock?.gender ?? cellBlock?.gender ?? null
      if (!base || !gender) continue
      const rawPts = iPts >= 0 ? parseInt(cellText(cells[iPts] ?? ''), 10) : NaN
      const time = iTime >= 0 ? cellText(cells[iTime] ?? '') : ''
      out.push({
        pos,
        dorsal,
        name,
        club,
        escalaoBase: base,
        gender,
        escalao: escalaoLabel(base, gender),
        time: time || undefined,
        points: Number.isFinite(rawPts) ? rawPts : pointsForPlace(pos),
      })
    }
  }
  return out
}

/**
 * /Coletiva/<id>/1 — classificação coletiva por clubes da prova. Usa a tabela "Coletivo Misto"
 * (a que tem dados); as tabelas Masculina/Feminina da página vêm vazias.
 */
export function parseCollectivePage(html: string): ClubRow[] {
  const candidates: { id: string; rows: ClubRow[] }[] = []
  const tableRe = /<table([^>]*)>([\s\S]*?)<\/table>/gi
  let m: RegExpExecArray | null
  while ((m = tableRe.exec(html)) !== null) {
    const rows = tableRows(m[0])
    if (rows.length < 1) continue
    const headers = rows[0].map(cellText)
    const iPos = headerIndex(headers, 'posicao', 'pos')
    const iSigla = headerIndex(headers, 'sigla')
    const iName = headerIndex(headers, 'nome equipa', 'equipa', 'clube')
    const iAth = headerIndex(headers, 'n atletas', 'no atletas', 'atletas')
    const iPts = headerIndex(headers, 'pontos')
    if (iPos < 0 || iName < 0 || iPts < 0) continue
    const parsed: ClubRow[] = []
    for (const cells of rows.slice(1)) {
      const pos = parseInt(cellText(cells[iPos] ?? ''), 10)
      const points = parseInt(cellText(cells[iPts] ?? ''), 10)
      const name = cellText(cells[iName] ?? '')
      if (!Number.isFinite(pos) || !Number.isFinite(points) || !name) continue
      parsed.push({
        pos,
        sigla: iSigla >= 0 ? cellText(cells[iSigla] ?? '') : '',
        name,
        athletes: iAth >= 0 ? parseInt(cellText(cells[iAth] ?? ''), 10) || 0 : 0,
        points,
      })
    }
    candidates.push({ id: /id="([^"]*)"/i.exec(m[1])?.[1] ?? '', rows: parsed })
  }
  const withData = candidates.filter((c) => c.rows.length > 0)
  if (withData.length === 0) return []
  const mixed = withData.find((c) => /mista/i.test(c.id))
  if (mixed) return mixed.rows
  return withData.sort((a, b) => b.rows.length - a.rows.length)[0].rows
}

// ---------------------------------------------------------------------------
// Datas e época
// ---------------------------------------------------------------------------

/** Data de hoje (AAAA-MM-DD) em Lisboa. */
export function todayLisbon(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Lisbon',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now)
}

/** "2026/2027" -> 2026 */
export function seasonStartYear(season: string): number | null {
  const m = /^(\d{4})\/(\d{4})$/.exec(season.trim())
  return m ? parseInt(m[1], 10) : null
}

/** A época corre de 1 de agosto a 31 de julho. */
export function isDateInSeason(date: string, season: string): boolean {
  const y = seasonStartYear(season)
  if (y === null) return false
  return date >= `${y}-08-01` && date < `${y + 1}-08-01`
}

/** Mínimo de provas para ser elegível aos prémios (Regra 5.3.1: 70%). */
export function minStagesForPrize(totalSeasonStages: number): number {
  return Math.ceil(0.7 * Math.max(0, totalSeasonStages))
}

// ---------------------------------------------------------------------------
// Descoberta de ids de competição (por data)
// ---------------------------------------------------------------------------

export interface PendingRace {
  id: string
  date: string
  title: string
}

function tokens(s: string): Set<string> {
  return new Set(
    normalizeName(s)
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length > 2 && !['etapa', 'trofeu', 'prova', 'atletismo', 'cascais'].includes(t)),
  )
}

/**
 * Associa competições descobertas às provas por DATA. Se uma data tiver várias competições,
 * desempata pelas palavras em comum com o título da prova; se continuar ambíguo, não associa.
 */
export function matchCompetitionsToRaces(
  races: PendingRace[],
  found: { id: number; info: CompetitionInfo }[],
  alreadyUsedIds: Set<number> = new Set(),
): { matches: { raceId: string; competitionId: number }[]; ambiguous: string[] } {
  const matches: { raceId: string; competitionId: number }[] = []
  const ambiguous: string[] = []
  const used = new Set(alreadyUsedIds)
  for (const race of races) {
    const sameDay = found.filter((f) => f.info.date === race.date && !used.has(f.id))
    if (sameDay.length === 0) continue
    let chosen: { id: number } | undefined
    if (sameDay.length === 1) chosen = sameDay[0]
    else {
      const rt = tokens(race.title)
      const scored = sameDay
        .map((f) => ({ f, score: [...tokens(f.info.title)].filter((t) => rt.has(t)).length }))
        .sort((a, b) => b.score - a.score)
      if (scored[0].score > 0 && scored[0].score > scored[1].score) chosen = scored[0].f
    }
    if (chosen) {
      matches.push({ raceId: race.id, competitionId: chosen.id })
      used.add(chosen.id)
    } else {
      ambiguous.push(race.id)
    }
  }
  return { matches, ambiguous }
}

// ---------------------------------------------------------------------------
// Classificação acumulada por escalão (todos os clubes)
// ---------------------------------------------------------------------------

export interface StageInput {
  /** "P1", "P2", ... */
  code: string
  rows: ClassificationRow[]
  competitionId?: number
  raceId?: string
}

export interface AthleteAggregate {
  key: string
  dorsal: string
  name: string
  club: string
  escalao: string
  gender: 'M' | 'F'
  results: Record<string, StageResult>
  total: number
  stagesParticipated: number
  firsts: number
  seconds: number
  thirds: number
  /** lugar acumulado no escalão (preenchido por rankAthletes) */
  pos: number
  /**
   * lugar na geral oficial da época; só quando todas as provas do atleta estão na geral (senão o lugar
   * da geral não corresponde ao total, que já soma a prova nova)
   */
  generalPos?: number
}

function groupKey(a: { escalao: string; gender: 'M' | 'F' }): string {
  return `${a.gender}|${a.escalao}`
}

/**
 * Soma os pontos por dorsal ao longo das provas. O escalão/clube/nome vêm da prova mais recente
 * em que o atleta aparece. Se o mesmo dorsal aparecer duas vezes numa prova, conta a melhor linha.
 */
export function aggregateAthletes(stages: StageInput[]): AthleteAggregate[] {
  const byKey = new Map<string, AthleteAggregate>()
  const stalePos = new Set<AthleteAggregate>()
  const ordered = [...stages].sort((a, b) => stageNumber(a.code) - stageNumber(b.code))
  for (const stage of ordered) {
    const seen = new Set<string>()
    const rows = [...stage.rows].sort((a, b) => a.pos - b.pos)
    for (const r of rows) {
      const key = r.dorsal ? `d:${r.dorsal}` : `n:${normalizeName(r.name)}`
      if (seen.has(key)) continue
      seen.add(key)
      let agg = byKey.get(key)
      if (!agg) {
        agg = {
          key, dorsal: r.dorsal, name: r.name, club: r.club, escalao: r.escalao, gender: r.gender,
          results: {}, total: 0, stagesParticipated: 0, firsts: 0, seconds: 0, thirds: 0, pos: 0,
        }
        byKey.set(key, agg)
      }
      agg.name = r.name
      agg.club = r.club || agg.club
      agg.escalao = r.escalao
      agg.gender = r.gender
      const res: StageResult = { pos: r.pos, points: r.points }
      if (r.stagePos !== undefined && r.stagePoints !== undefined) {
        res.stage_pos = r.stagePos
        res.stage_points = r.stagePoints
      }
      if (r.generalPos !== undefined) agg.generalPos = r.generalPos
      else stalePos.add(agg)
      if (r.time) res.time = r.time
      if (stage.competitionId !== undefined) res.competition_id = stage.competitionId
      if (stage.raceId) res.race_id = stage.raceId
      agg.results[stage.code] = res
    }
  }
  const list = [...byKey.values()]
  for (const a of stalePos) delete a.generalPos
  for (const a of list) {
    const rs = Object.values(a.results)
    a.total = rs.reduce((s, r) => s + r.points, 0)
    a.stagesParticipated = rs.length
    a.firsts = rs.filter((r) => r.pos === 1).length
    a.seconds = rs.filter((r) => r.pos === 2).length
    a.thirds = rs.filter((r) => r.pos === 3).length
  }
  return list
}

function stageNumber(code: string): number {
  const n = parseInt(code.replace(/\D/g, ''), 10)
  return Number.isFinite(n) ? n : 0
}

/**
 * Atribui o lugar acumulado dentro de cada escalão/género. Critérios: mais pontos, mais provas,
 * mais 1.ºs, 2.ºs e 3.ºs lugares. Empate em tudo = mesmo lugar (ex.: 1, 2, 2, 4).
 */
export function rankAthletes(list: AthleteAggregate[]): AthleteAggregate[] {
  const cmp = (a: AthleteAggregate, b: AthleteAggregate) =>
    b.total - a.total ||
    b.stagesParticipated - a.stagesParticipated ||
    b.firsts - a.firsts ||
    b.seconds - a.seconds ||
    b.thirds - a.thirds
  const groups = new Map<string, AthleteAggregate[]>()
  for (const a of list) {
    const k = groupKey(a)
    const g = groups.get(k)
    if (g) g.push(a)
    else groups.set(k, [a])
  }
  for (const g of groups.values()) {
    g.sort((a, b) => cmp(a, b) || a.name.localeCompare(b.name, 'pt') || a.dorsal.localeCompare(b.dorsal))
    g.forEach((a, i) => {
      a.pos = i > 0 && cmp(g[i - 1], a) === 0 ? g[i - 1].pos : i + 1
    })
  }
  return list
}

// ---------------------------------------------------------------------------
// Fichas (profiles / youth_athletes) e construção dos standings da U.R. Charneca
// ---------------------------------------------------------------------------

export interface FichaLite {
  id: string
  name: string
  /** 0 se desconhecido */
  birthYear: number
  isYouth: boolean
  /** dorsal da ÉPOCA em causa (dorsais_trofeu[época]); undefined se não tiver */
  dorsal?: string
}

export function birthYearFromDate(birthDate: string | null | undefined): number {
  const y = parseInt((birthDate ?? '').slice(0, 4), 10)
  return Number.isFinite(y) && y > 1900 ? y : 0
}

/** Ficha por dorsal da época; se não houver, por nome normalizado (só se for único e sem outro dorsal). */
export function matchFicha(dorsal: string, name: string, fichas: FichaLite[]): FichaLite | undefined {
  if (dorsal) {
    const byDorsal = fichas.filter((f) => f.dorsal === dorsal)
    if (byDorsal.length === 1) return byDorsal[0]
    if (byDorsal.length > 1) return undefined
  }
  const n = normalizeName(name)
  const byName = fichas.filter((f) => !f.dorsal && normalizeName(f.name) === n)
  return byName.length === 1 ? byName[0] : undefined
}

export interface BuildStandingsOptions {
  season: string
  totalSeasonStages: number
  teamName?: string
  fichas: FichaLite[]
}

export const URC_TEAM_NAME = 'UNIÃO RECREATIVA DA CHARNECA'

export function buildUrcStandings(
  ranked: AthleteAggregate[],
  opts: BuildStandingsOptions,
): { standings: AthleteStanding[]; unmatched: { dorsal: string; name: string }[] } {
  const standings: AthleteStanding[] = []
  const unmatched: { dorsal: string; name: string }[] = []
  const minStages = minStagesForPrize(opts.totalSeasonStages)
  for (const a of ranked.filter((x) => isUrcClub(x.club))) {
    const ficha = matchFicha(a.dorsal, a.name, opts.fichas)
    if (!ficha) unmatched.push({ dorsal: a.dorsal, name: titleCaseName(a.name) })
    const birthYear = ficha?.birthYear ?? 0
    const pointsPerStage: Record<string, number> = {}
    for (const [code, r] of Object.entries(a.results)) pointsPerStage[code] = r.points
    const youthByEscalao = /^Sub-(12|14|16|18)\b/i.test(a.escalao)
    const st: AthleteStanding = {
      id: `st-${opts.season}-${a.dorsal || normalizeName(a.name).replace(/[^a-z0-9]+/g, '-')}`,
      season: opts.season,
      season_status: 'open',
      escalao: a.escalao,
      gender: a.gender,
      pos: a.generalPos ?? a.pos,
      name: titleCaseName(a.name),
      birth_year: birthYear,
      team: opts.teamName ?? URC_TEAM_NAME,
      points_per_stage: pointsPerStage,
      total: a.total,
      stages_participated: a.stagesParticipated,
      total_season_stages: opts.totalSeasonStages,
      eligible_for_prize: a.stagesParticipated >= minStages,
      is_urc: true,
      is_youth: ficha ? ficha.isYouth : youthByEscalao || (birthYear > 0 && birthYear >= 2009),
      stage_results: a.results,
    }
    if (a.dorsal) st.dorsal = a.dorsal
    if (ficha) st.matched_profile_id = ficha.id
    standings.push(st)
  }
  standings.sort(
    (x, y) => x.escalao.localeCompare(y.escalao, 'pt') || x.pos - y.pos || x.name.localeCompare(y.name, 'pt'),
  )
  return { standings, unmatched }
}

/** Mantém campos existentes que não conseguimos recalcular (ficha ausente, campos extra). */
export function mergeStanding(existing: Partial<AthleteStanding> | undefined, fresh: AthleteStanding): AthleteStanding {
  if (!existing) return fresh
  const merged: AthleteStanding = { ...existing, ...fresh } as AthleteStanding
  if (!fresh.birth_year && existing.birth_year) merged.birth_year = existing.birth_year
  if (!fresh.matched_profile_id && existing.matched_profile_id) merged.matched_profile_id = existing.matched_profile_id
  if (!fresh.matched_profile_id && existing.is_youth !== undefined) merged.is_youth = existing.is_youth
  return merged
}

// ---------------------------------------------------------------------------
// Classificação coletiva acumulada
// ---------------------------------------------------------------------------

export interface ClubStageInput {
  code: string
  rows: ClubRow[]
}

/** Soma dos pontos por clube ao longo das provas (a Coletiva de cada prova já traz o total do clube). */
export function computeClubStandings(stages: ClubStageInput[], season: string): ClubStanding[] {
  interface Acc {
    team: string
    perStage: Record<string, number>
    lastPos: number
    lastStage: number
  }
  const byKey = new Map<string, Acc>()
  for (const st of stages) {
    const n = stageNumber(st.code)
    for (const r of st.rows) {
      const key = normalizeName(r.name)
      let acc = byKey.get(key)
      if (!acc) {
        acc = { team: r.name, perStage: {}, lastPos: r.pos, lastStage: n }
        byKey.set(key, acc)
      }
      acc.perStage[st.code] = (acc.perStage[st.code] ?? 0) + r.points
      if (n >= acc.lastStage) {
        acc.lastStage = n
        acc.lastPos = r.pos
        acc.team = r.name
      }
    }
  }
  const list = [...byKey.values()].map((a) => ({
    ...a,
    total: Object.values(a.perStage).reduce((s, p) => s + p, 0),
    stages: Object.keys(a.perStage).length,
  }))
  list.sort(
    (a, b) => b.total - a.total || b.stages - a.stages || a.lastPos - b.lastPos || a.team.localeCompare(b.team, 'pt'),
  )
  return list.map((a, i) => ({
    season,
    pos: i + 1,
    team: a.team,
    points_per_stage: a.perStage,
    total: a.total,
    is_urc: isUrcClub(a.team),
  }))
}

// ---------------------------------------------------------------------------
// Classificação geral oficial (/Trofeu/<id>). O Troféu recalcula os pontos de cada prova só com as
// equipas e os individuais de Cascais: os atletas de fora saem e os outros sobem de lugar. É esta a
// classificação que conta; a de cada prova (/Classificacao/<id>) fica como referência.
// ---------------------------------------------------------------------------

export interface GeneralRow {
  /** lugar na geral da época, no escalão */
  pos: number
  /** como no site, ex.: "João Ferrão" (só primeiro e último nome) */
  name: string
  birthYear: number
  /** nome completo da equipa; "INDIVIDUAL" para quem corre sem clube */
  club: string
  /** rótulo no formato da app: "M35", "Sub-12 (M)" */
  escalao: string
  gender: 'M' | 'F'
  /** pontos por prova ("P1", "P2", ...) */
  pts: Record<string, number>
  total: number
}

export interface GeneralPage {
  /** época do título da página, ex.: "2026/2027" (null se não estiver no formato esperado) */
  season: string | null
  /** provas com coluna na tabela */
  stageCodes: string[]
  rows: GeneralRow[]
}

/** Id da classificação geral da época em curso: o primeiro link /Trofeu/<id> do menu do site. */
export function findGeneralPageId(homeHtml: string): number | null {
  const m = /href="?\/Trofeu\/(\d+)/i.exec(homeHtml)
  return m ? parseInt(m[1], 10) : null
}

/** /Trofeu/<id>: um bloco por escalão (<h5 ...nome_escalao_N>) com a tabela Pos, Nome, Ano, Equipa, P1.., Total. */
export function parseGeneralPage(html: string): GeneralPage {
  const t = /TROF(?:É|&#201;|&Eacute;|E)U DE ATLETISMO DE CASCAIS\s+(\d{4}\/\d{4})/i.exec(html)
  const rows: GeneralRow[] = []
  const codes = new Set<string>()
  const tokenRe = /nome_escalao_\d+"[^>]*>([\s\S]*?)<\/h5>|<table[\s\S]*?<\/table>/gi
  let block: { base: string; gender: 'M' | 'F' | null } | null = null
  let m: RegExpExecArray | null
  while ((m = tokenRe.exec(html)) !== null) {
    if (m[1] !== undefined) {
      block = parseBlockHeader(m[1])
      continue
    }
    if (!block?.gender) continue
    const table = tableRows(m[0])
    if (table.length < 2) continue
    const headers = table[0].map(cellText)
    const iPos = headerIndex(headers, 'pos')
    const iName = headerIndex(headers, 'nome')
    const iYear = headerIndex(headers, 'ano')
    const iClub = headerIndex(headers, 'equipa', 'clube')
    const iTotal = headerIndex(headers, 'total')
    if (iPos < 0 || iName < 0 || iClub < 0) continue
    const stageCols = headers.map((h, i) => ({ h: h.toUpperCase(), i })).filter((c) => /^P\d+$/.test(c.h))
    for (const c of stageCols) codes.add(c.h)
    let lastPos = 0
    for (const cells of table.slice(1)) {
      const name = cellText(cells[iName] ?? '')
      if (!name) continue
      const posRaw = parseInt(cellText(cells[iPos] ?? ''), 10)
      const pos = Number.isFinite(posRaw) && posRaw > 0 ? posRaw : lastPos
      lastPos = pos
      const pts: Record<string, number> = {}
      for (const c of stageCols) {
        const v = parseInt(cellText(cells[c.i] ?? ''), 10)
        if (Number.isFinite(v)) pts[c.h] = v
      }
      const sum = Object.values(pts).reduce((a, b) => a + b, 0)
      const totalRaw = iTotal >= 0 ? parseInt(cellText(cells[iTotal] ?? ''), 10) : NaN
      const year = iYear >= 0 ? parseInt(cellText(cells[iYear] ?? ''), 10) : NaN
      rows.push({
        pos,
        name,
        birthYear: Number.isFinite(year) ? year : 0,
        club: cellText(cells[iClub] ?? ''),
        escalao: escalaoLabel(block.base, block.gender),
        gender: block.gender,
        pts,
        total: Number.isFinite(totalRaw) ? totalRaw : sum,
      })
    }
  }
  return {
    season: t ? t[1] : null,
    stageCodes: [...codes].sort((a, b) => stageNumber(a) - stageNumber(b)),
    rows,
  }
}

const firstLast = (name: string) => {
  const parts = normalizeName(name).split(' ').filter(Boolean)
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1]}` : parts[0] ?? ''
}

/** Equipa comparável entre a geral (nome completo) e a prova (sigla, traduzida pela coletiva da prova). */
const clubKey = (label: string) => {
  const n = normalizeName(label).replace(/[^a-z0-9]+/g, ' ').trim()
  return n === '' || n === 'individual' ? 'individual' : n
}

export interface GeneralMatch {
  general: GeneralRow
  /** pontos da geral nesta prova */
  points: number
  /** lugar no escalão só entre os atletas que contam para a geral */
  cascaisPos: number
}

/**
 * Liga cada atleta da geral (que tem pontos nesta prova) à sua linha na classificação da prova.
 * Regra: mesmo escalão; nome igual, senão primeiro e último nome iguais; se ainda houver mais do que
 * um, desempata pelo clube. Sem certeza, não liga: o atleta fica em `unmatched` e a linha da prova
 * mantém os pontos da prova.
 */
export function matchStageToGeneral(
  code: string,
  stageRows: ClassificationRow[],
  stageClubs: ClubRow[],
  general: GeneralRow[],
): { matches: Map<ClassificationRow, GeneralMatch>; unmatched: GeneralRow[] } {
  const siglaToName = new Map<string, string>()
  for (const c of stageClubs) if (c.sigla) siglaToName.set(normalizeName(c.sigla), c.name)
  const stageClub = (r: ClassificationRow) => clubKey(siglaToName.get(normalizeName(r.club)) ?? r.club)
  const byEsc = new Map<string, ClassificationRow[]>()
  for (const r of stageRows) {
    const list = byEsc.get(r.escalao)
    if (list) list.push(r)
    else byEsc.set(r.escalao, [r])
  }
  const claims = new Map<ClassificationRow, GeneralRow[]>()
  const unmatched: GeneralRow[] = []
  for (const g of general) {
    if (g.pts[code] === undefined) continue
    const pool = byEsc.get(g.escalao) ?? []
    const n = normalizeName(g.name)
    let cands = pool.filter((r) => normalizeName(r.name) === n)
    if (cands.length === 0) {
      const fl = firstLast(g.name)
      cands = pool.filter((r) => firstLast(r.name) === fl)
    }
    if (cands.length > 1) cands = cands.filter((r) => stageClub(r) === clubKey(g.club))
    if (cands.length !== 1) {
      unmatched.push(g)
      continue
    }
    const list = claims.get(cands[0])
    if (list) list.push(g)
    else claims.set(cands[0], [g])
  }
  // Duas pessoas da geral apontam para a mesma linha da prova: nenhuma fica ligada
  const found = new Map<ClassificationRow, GeneralRow>()
  for (const [r, gs] of claims) {
    if (gs.length === 1) found.set(r, gs[0])
    else unmatched.push(...gs)
  }
  // Lugar só entre os que contam para a geral, dentro do escalão
  const matchedByEsc = new Map<string, number[]>()
  for (const r of found.keys()) {
    const list = matchedByEsc.get(r.escalao)
    if (list) list.push(r.pos)
    else matchedByEsc.set(r.escalao, [r.pos])
  }
  const matches = new Map<ClassificationRow, GeneralMatch>()
  for (const [r, g] of found) {
    const cascaisPos = (matchedByEsc.get(r.escalao) ?? []).filter((p) => p < r.pos).length + 1
    matches.set(r, { general: g, points: g.pts[code], cascaisPos })
  }
  return { matches, unmatched }
}

/** Linhas da prova com o lugar e os pontos da geral (as originais ficam em stagePos/stagePoints). */
export function applyGeneralToStage(rows: ClassificationRow[], matches: Map<ClassificationRow, GeneralMatch>): ClassificationRow[] {
  return rows.map((r) => {
    const m = matches.get(r)
    if (!m) return r
    return { ...r, pos: m.cascaisPos, points: m.points, stagePos: r.pos, stagePoints: r.points, generalPos: m.general.pos }
  })
}

/**
 * Clubes da época pela geral oficial: soma dos pontos dos atletas de cada equipa (os individuais não
 * contam). Para as provas que a geral ainda não tem, usa a coletiva da prova. Guarda também os pontos
 * da coletiva de cada prova, para mostrar a diferença.
 */
export function computeGeneralClubStandings(general: GeneralPage, provaStages: ClubStageInput[], season: string): ClubStanding[] {
  interface Acc {
    team: string
    perStage: Record<string, number>
    prova: Record<string, number>
  }
  const byKey = new Map<string, Acc>()
  const acc = (team: string) => {
    const k = clubKey(team)
    let a = byKey.get(k)
    if (!a) {
      a = { team, perStage: {}, prova: {} }
      byKey.set(k, a)
    }
    return a
  }
  const inGeneral = new Set(general.stageCodes)
  for (const g of general.rows) {
    if (clubKey(g.club) === 'individual') continue
    for (const [code, p] of Object.entries(g.pts)) {
      const a = acc(g.club)
      a.perStage[code] = (a.perStage[code] ?? 0) + p
    }
  }
  for (const st of provaStages) {
    for (const r of st.rows) {
      const k = clubKey(r.name)
      if (k === 'individual') continue
      // Só os clubes da geral oficial (Cascais); sem geral nenhuma, todos os da coletiva
      const a = byKey.get(k) ?? (general.rows.length === 0 ? acc(r.name) : undefined)
      if (!a) continue // clube de fora de Cascais: não entra na classificação da época
      a.prova[st.code] = (a.prova[st.code] ?? 0) + r.points
      if (!inGeneral.has(st.code)) a.perStage[st.code] = (a.perStage[st.code] ?? 0) + r.points
    }
  }
  const list = [...byKey.values()].map((a) => ({
    ...a,
    total: Object.values(a.perStage).reduce((x, y) => x + y, 0),
    totalProva: Object.values(a.prova).reduce((x, y) => x + y, 0),
  }))
  list.sort((a, b) => b.total - a.total || a.team.localeCompare(b.team, 'pt'))
  let pos = 0
  return list.map((a, i) => {
    if (i === 0 || list[i - 1].total !== a.total) pos = i + 1
    const out: ClubStanding = {
      season,
      pos,
      team: a.team,
      points_per_stage: a.perStage,
      total: a.total,
      is_urc: isUrcClub(a.team),
    }
    if (Object.keys(a.prova).length > 0) {
      out.points_per_stage_prova = a.prova
      out.total_prova = a.totalProva
    }
    return out
  })
}

/** Soma dos pontos individuais por sigla de clube (para validar contra a Coletiva). */
export function sumPointsByClub(rows: ClassificationRow[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const r of rows) {
    const k = r.club || ''
    out[k] = (out[k] ?? 0) + r.points
  }
  return out
}

/** Compara o total da U.R. Charneca na Coletiva com a soma da classificação individual. */
export function crossCheckUrc(rows: ClassificationRow[], clubs: ClubRow[]): { individual: number; collective: number } | null {
  const coll = clubs.find((c) => isUrcClub(c.sigla) || isUrcClub(c.name))
  if (!coll) return null
  const individual = rows.filter((r) => isUrcClub(r.club)).reduce((s, r) => s + r.points, 0)
  return individual === coll.points ? null : { individual, collective: coll.points }
}

// ---------------------------------------------------------------------------
// Classificações completas (todos os clubes) para as tabelas trofeu_stage_results
// e trofeu_general_standings. Sem dorsal nem ano de nascimento (minimização de dados).
// ---------------------------------------------------------------------------

export interface PublicStageAthlete {
  pos: number
  name: string
  club: string
  escalao: string
  gender: 'M' | 'F'
  time?: string
  points: number
  urc: boolean
  /** Lugar (só entre os que contam para a geral) e pontos da geral oficial nesta prova */
  gen_pos?: number
  gen_points?: number
}

export interface PublicStageClub {
  pos: number
  sigla: string
  name: string
  athletes: number
  points: number
  urc: boolean
  /** Pontos do clube nesta prova pela geral oficial */
  gen_points?: number
}

export interface PublicGeneralAthlete {
  pos: number
  name: string
  club: string
  escalao: string
  gender: 'M' | 'F'
  total: number
  stages: number
  pts: Record<string, number>
  urc: boolean
  /** Pontos na classificação de cada prova, quando diferentes dos da geral */
  pts_prova?: Record<string, number>
}

const byGroupThenPos = <T extends { gender: 'M' | 'F'; escalao: string; pos: number; name: string }>(a: T, b: T) =>
  a.gender.localeCompare(b.gender) || a.escalao.localeCompare(b.escalao, 'pt') || a.pos - b.pos || a.name.localeCompare(b.name, 'pt')

/** Classificação individual completa de uma prova, por escalão/género e lugar. */
export function buildStageAthletes(rows: ClassificationRow[], matches?: Map<ClassificationRow, GeneralMatch>): PublicStageAthlete[] {
  return rows
    .map((r) => {
      const m = matches?.get(r)
      const out: PublicStageAthlete = {
        pos: r.pos,
        name: titleCaseName(r.name),
        club: r.club,
        escalao: r.escalao,
        gender: r.gender,
        points: r.points,
        urc: isUrcClub(r.club),
      }
      if (r.time) out.time = r.time
      if (m) {
        out.gen_pos = m.cascaisPos
        out.gen_points = m.points
      }
      return out
    })
    .sort(byGroupThenPos)
}

/** Classificação coletiva de uma prova. */
export function buildStageClubs(clubs: ClubRow[], genPoints?: Map<string, number>): PublicStageClub[] {
  return [...clubs]
    .sort((a, b) => a.pos - b.pos)
    .map((c) => {
      const out: PublicStageClub = {
        pos: c.pos,
        sigla: c.sigla,
        name: c.name,
        athletes: c.athletes,
        points: c.points,
        urc: isUrcClub(c.sigla) || isUrcClub(c.name),
      }
      const g = genPoints?.get(clubKey(c.name))
      if (g !== undefined) out.gen_points = g
      return out
    })
}

/** Pontos de cada clube numa prova pela geral oficial (chave: clube normalizado). */
export function generalClubPoints(general: GeneralRow[], code: string): Map<string, number> {
  const out = new Map<string, number>()
  for (const g of general) {
    const p = g.pts[code]
    const k = clubKey(g.club)
    if (p === undefined || k === 'individual') continue
    out.set(k, (out.get(k) ?? 0) + p)
  }
  return out
}

/**
 * Geral individual da época pela página oficial (só quem conta para o Troféu), com os pontos de cada
 * prova onde a classificação da prova deu outro valor.
 */
export function buildOfficialGeneral(general: GeneralRow[], matchesByStage: Record<string, Map<ClassificationRow, GeneralMatch>>): PublicGeneralAthlete[] {
  const prova = new Map<GeneralRow, Record<string, number>>()
  for (const [code, matches] of Object.entries(matchesByStage)) {
    for (const [r, m] of matches) {
      if (r.points === m.points) continue
      const rec = prova.get(m.general) ?? {}
      rec[code] = r.points
      prova.set(m.general, rec)
    }
  }
  return general
    .map((g) => {
      const out: PublicGeneralAthlete = {
        pos: g.pos,
        name: g.name,
        club: g.club,
        escalao: g.escalao,
        gender: g.gender,
        total: g.total,
        stages: Object.keys(g.pts).length,
        pts: g.pts,
        urc: isUrcClub(g.club),
      }
      const p = prova.get(g)
      if (p) out.pts_prova = p
      return out
    })
    .sort(byGroupThenPos)
}

/** Classificação geral individual acumulada (todos os clubes), a partir de rankAthletes. */
export function buildGeneralStandings(ranked: AthleteAggregate[]): PublicGeneralAthlete[] {
  return ranked
    .map((a) => {
      const pts: Record<string, number> = {}
      for (const [code, r] of Object.entries(a.results)) pts[code] = r.points
      return {
        pos: a.pos,
        name: titleCaseName(a.name),
        club: a.club,
        escalao: a.escalao,
        gender: a.gender,
        total: a.total,
        stages: a.stagesParticipated,
        pts,
        urc: isUrcClub(a.club),
      }
    })
    .sort(byGroupThenPos)
}

// ---------------------------------------------------------------------------
// Documentos de cada etapa (croquis, regulamento...). No site estão por trás do botão
// "Regulamentos e Notas", que é um postback ASP.NET: é preciso reenviar o formulário da página.
// ---------------------------------------------------------------------------

export type StageDocType = 'regulamento_prova' | 'croqui' | 'classificacao' | 'inscritos' | 'comunicado'

export interface StageDocument {
  title: string
  /** AAAA-MM-DD */
  date?: string
  /** caminho relativo no site, ex.: /General/Download.ashx?abc= */
  path: string
}

/** Campos escondidos do formulário (__VIEWSTATE, __EVENTVALIDATION, ...). */
export function hiddenFields(html: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of html.matchAll(/<input[^>]*type="hidden"[^>]*>/gi)) {
    const name = /name="([^"]+)"/i.exec(m[0])?.[1]
    const value = /value="([^"]*)"/i.exec(m[0])?.[1] ?? ''
    if (name) out[name] = decodeEntities(value)
  }
  return out
}

/** Alvo do postback de um botão cujo texto corresponde a `label` (ex.: /Regulamentos e Notas/). */
export function findPostbackTarget(html: string, label: RegExp): string | null {
  for (const m of html.matchAll(/<a[^>]*href="javascript:__doPostBack\(([^)]*)\)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    if (!label.test(cellText(m[2]))) continue
    const args = decodeEntities(m[1])
    const target = /^'([^']+)'/.exec(args)?.[1]
    if (target) return target
  }
  return null
}

/** Lista de documentos da etapa (tabela com uma linha por documento e o link no onclick). */
export function parseStageDocuments(html: string): StageDocument[] {
  const table = /<table[^>]*listaDocumentos[^>]*>([\s\S]*?)<\/table>/i.exec(html)?.[1]
  if (!table) return []
  const docs: StageDocument[] = []
  for (const tr of table.match(/<tr[\s\S]*?<\/tr>/gi) ?? []) {
    const open = /window\.open\((?:'|&#39;)(\/General\/Download\.ashx\?[^'&]+?)(?:'|&#39;)\)/i.exec(tr)
    if (!open) continue
    const cells = tr.match(/<td[^>]*>[\s\S]*?<\/td>/gi) ?? []
    const title = cellText(cells[0] ?? '')
    if (!title) continue
    const d = /(\d{2})-(\d{2})-(\d{4})/.exec(cellText(cells[1] ?? ''))
    docs.push({ title, path: decodeEntities(open[1]), date: d ? `${d[3]}-${d[2]}-${d[1]}` : undefined })
  }
  return docs
}

export function docTypeFor(title: string): StageDocType {
  const t = normalizeName(title)
  if (t.includes('croqui') || t.includes('percurso') || t.includes('mapa')) return 'croqui'
  if (t.includes('regulament')) return 'regulamento_prova'
  if (t.includes('classifica') || t.includes('resultado')) return 'classificacao'
  if (t.includes('inscrit')) return 'inscritos'
  return 'comunicado'
}

// ---------------------------------------------------------------------------
// Distâncias de uma etapa, lidas do texto do croqui (PDF). Cada partida tem a forma
// "Partida: 09h30 Escalões: ... Percurso 6200 m"; às vezes duas partidas partilham um bloco:
// "Partida: 2400 m 10h50 Partida: 1200 m 11h10 Escalão: SUB16 M/F Escalão: SUB14 M/F".
// ---------------------------------------------------------------------------

export interface CroquiStart {
  /** HH:MM */
  time: string
  meters: number
  /** ex.: "SUB 20 M, SUB 23 M, SENIORES M, M35" */
  escaloes: string
}

export function parseCroquiStarts(text: string): CroquiStart[] {
  const flat = text.replace(/\s+/g, ' ')
  const starts: CroquiStart[] = []
  const waiting: { time: string; meters: number }[] = []
  for (const seg of flat.split(/Partida\s*:/i).slice(1)) {
    // Só conta como partida se começar pela hora (ou "2400 m 10h50"); "Partida: Rua ..." é o percurso
    const head = /^\s*(?:([\d.]{3,6})\s*m\s*)?(\d{1,2})\s*h\s*(\d{2})/i.exec(seg)
    if (!head) continue
    const time = `${head[2].padStart(2, '0')}:${head[3]}`
    const metersRaw = head[1] ?? /Percurso\s+([\d.]{3,6})\s*m\b/i.exec(seg)?.[1] ?? /([\d.]{3,6})\s*m\b/.exec(seg)?.[1]
    const meters = metersRaw ? parseInt(metersRaw.replace(/\./g, ''), 10) : NaN
    if (!Number.isFinite(meters) || meters <= 0) continue
    const escaloes = [...seg.matchAll(/Escal(?:ão|ões|ao|oes)\s*:\s*(.*?)(?=Escal(?:ão|ões|ao|oes)\s*:|Percurso|Partida|$)/gi)]
      .map((m) => m[1].trim().replace(/[.\s]+$/, ''))
      .filter(Boolean)
    if (escaloes.length === 0) {
      waiting.push({ time, meters })
      continue
    }
    // Escalões a mais neste bloco pertencem às partidas anteriores que ficaram sem eles
    const own = escaloes.length > waiting.length ? escaloes.slice(waiting.length) : [escaloes[escaloes.length - 1]]
    waiting.forEach((w, i) => starts.push({ ...w, escaloes: escaloes[Math.min(i, escaloes.length - 1)] }))
    waiting.length = 0
    starts.push({ time, meters, escaloes: own.join(', ') })
  }
  return starts.sort((a, b) => a.time.localeCompare(b.time))
}

const REG_START = /(?<!\d)(\d{1,2})\s*[h:]\s*(\d{2})(?!\d)[\s\-–:,]*(?:\(at[eé]\)\s*)?(\d{1,2}(?:[.,]\d{1,3})?\s*km|\d{1,2}\.\d{3}\s*m(?:etros)?|\d{2,5}\s*m(?:etros)?)(?![a-z])/gi
const REG_ESCALAO = /^[\s,;/]*(?:e\s+)?(?:(sub)\s*-?\s*(\d{1,2})\s*([MF](?:\s*\/\s*[MF](?!\d))?)?(?![a-z\d])|(s[eé]n)(?:ior(?:es)?|\.)?\s*([MF](?:\s*\/\s*[MF](?!\d))?)(?![a-z\d])|(?:vet(?:eranos)?\.?\s*)?([MF])\s?(\d{2})(?!\d)(\+)?)/i
/** Qualquer sinal de escalão: se sobrar algum por ler, a leitura não é de confiança. */
const REG_LEFTOVER = /\bsub\s*-?\s*\d|\bs[eé]n(?:ior|\.|\s+[MF]\b)|\b[MF]\s?\d{2}(?!\d)|\bvet(?:eran|\.)|femin|mascul|\d\s*[h:]\s*\d{2}(?!\d)/i
/** "M35 a 65" ou "M35 40 45": idades a seguir ao último escalão lido ("14- Prémios" é um número de artigo). */
const REG_CUT_RANGE = /^\s*(?:a|at[eé]|[-–])?\s*\d{2}(?!\d|\s*[-–.ªº)])/i
const REG_ESCALAO_BEFORE = /(?:\bsub\s*-?\s*\d{1,2}\s*(?:[MF](?:\s*\/\s*[MF])?)?|\bs[eé]n(?:ior(?:es)?|\.)?\s*[MF](?:\s*\/\s*[MF])?|\b[MF]\s?\d{2}\+?)(?:\s*\([^)]*\))?[\s\-–:,;•]*$/i

/**
 * Partidas lidas do regulamento da prova, que costuma sair antes do croqui. Cada uma tem a hora, a distância e os
 * escalões seguidos: "09:30 - 6200m - Sub20M, M35" ou "1ª Prova-09H30 4100m (Três voltas) Sub23 M; Sen. M; M35".
 * Tudo ou nada: se sobrar uma hora ou um escalão por ler, se os escalões vierem antes da hora ou se faltarem os
 * Seniores, devolve [] (antes sem distância do que com uma errada). A corrida aberta das crianças (até 100 m) não conta.
 */
export function parseRegulationStarts(text: string): CroquiStart[] {
  const flat = text.replace(/\s+/g, ' ')
  const hits = [...flat.matchAll(REG_START)]
  if (hits.length === 0 || REG_ESCALAO_BEFORE.test(flat.slice(Math.max(0, hits[0].index! - 80), hits[0].index))) return []
  const starts: CroquiStart[] = []
  for (const [i, hit] of hits.entries()) {
    const last = i === hits.length - 1
    let rest = flat.slice(hit.index! + hit[0].length, hits[i + 1]?.index)
    // A seguir à última partida costuma vir a tabela dos anos de nascimento ("ESCALÃO ANO NASC."), que não é do horário
    if (last) rest = rest.split(/escal(?:ão|ao|ões|oes)\b/i)[0]
    const digits = hit[3].replace(/\s*(?:km|m(?:etros)?)$/i, '')
    const meters = /km$/i.test(hit[3]) ? Math.round(parseFloat(digits.replace(',', '.')) * 1000) : parseInt(digits.replace(/\./g, ''), 10)
    if (meters <= 100) {
      if (/\d\s*[h:]\s*\d{2}(?!\d)/i.test(rest)) return []
      continue
    }
    rest = rest.replace(/^[\s\-–:,]*(?:\([^)]*\))?[\s\-–:,]*/, '')
    const escaloes: string[] = []
    const gender = (g: string) => g.toUpperCase().replace(/\s/g, '')
    for (let m = REG_ESCALAO.exec(rest); m; m = REG_ESCALAO.exec(rest)) {
      escaloes.push(m[1] ? `SUB ${m[2]}${m[3] ? ` ${gender(m[3])}` : ''}` : m[4] ? `SENIORES ${gender(m[5])}` : `${gender(m[6])}${m[7]}${m[8] ?? ''}`)
      rest = rest.slice(m[0].length)
    }
    if (escaloes.length === 0 || /^\s*[,;/+]\s*\S/.test(rest) || REG_CUT_RANGE.test(rest) || REG_LEFTOVER.test(rest)) return []
    starts.push({ time: `${hit[1].padStart(2, '0')}:${hit[2]}`, meters, escaloes: escaloes.join(', ') })
  }
  // O mesmo escalão em duas partidas, ou nenhuma partida para os Seniores, quer dizer que a leitura falhou
  const all = starts.flatMap((s) => s.escaloes.split(', '))
  const seniors = all.filter((e) => e.startsWith('SENIORES')).join(' ').slice('SENIORES'.length)
  if (new Set(all).size !== all.length || !/M/.test(seniors) || !/F/.test(seniors)) return []
  return starts.sort((a, b) => a.time.localeCompare(b.time))
}

const sameList = (a: string[] | null | undefined, b: string[]) => b.length > 0 && (a ?? []).join('|') === b.join('|')

/** As distâncias da prova são as que a sincronização escreveu a partir destas partidas? (Se não, foram corrigidas à mão.) */
export function distancesFromStarts(distances: string[] | null | undefined, starts: CroquiStart[] | null | undefined): boolean {
  return sameList(distances, croquiDistances(starts ?? []).distances)
}

/**
 * O que se grava depois de voltar a ler um documento já conhecido. Adultos e crianças decidem-se em separado: só muda o
 * que está por definir ou o que a sincronização escreveu. O que alguém corrigiu à mão fica. Sem alterações, vem vazio.
 */
export function autoDistancePatch(
  race: { distances?: string[] | null; children_distances?: string[] | null; croqui_starts?: CroquiStart[] | null },
  read: { distances: string[]; children: string[] }
): { distances?: string[]; children_distances?: string[] } {
  const old = croquiDistances(race.croqui_starts ?? [])
  const patch: { distances?: string[]; children_distances?: string[] } = {}
  if (!sameList(race.distances, read.distances) && (isPlaceholderDistances(race.distances) || sameList(race.distances, old.distances))) patch.distances = read.distances
  if (read.children.length > 0 && !sameList(race.children_distances, read.children) && (isPlaceholderDistances(race.children_distances) || sameList(race.children_distances, old.children))) patch.children_distances = read.children
  return patch
}

const isYouthOnly = (escaloes: string) => {
  const parts = escaloes.split(/,/).map((p) => p.trim()).filter(Boolean)
  return parts.length > 0 && parts.every((p) => /^SUB\s*-?\s*1[246]\b/i.test(p))
}

function formatMeters(m: number): string {
  if (m < 1000) return `${m} m`
  const km = Math.round(m / 100) / 10
  return `${String(km).replace('.', ',')} km`
}

/** Rótulos para a app: adultos "6,2 km às 09:30"; jovens "Sub-16: 2030 m". */
export function croquiDistances(starts: CroquiStart[]): { distances: string[]; children: string[] } {
  const distances: string[] = []
  const children: string[] = []
  for (const s of starts) {
    if (isYouthOnly(s.escaloes)) {
      const n = /SUB\s*-?\s*(1[246])/i.exec(s.escaloes)?.[1]
      children.push(`Sub-${n}: ${s.meters} m`)
    } else {
      distances.push(`${formatMeters(s.meters)} às ${s.time}`)
    }
  }
  return { distances, children }
}

/**
 * O que se grava na prova depois de ler o croqui. Sem partidas jovens, as distâncias das crianças ficam como estavam:
 * podem estar escritas à mão ou vir noutro documento (e a coluna não aceita null, que fazia falhar a gravação toda).
 */
export function croquiDistancePatch(read: { distances: string[]; children: string[] }): { distances: string[]; children_distances?: string[] } {
  return read.children.length > 0 ? { distances: read.distances, children_distances: read.children } : { distances: read.distances }
}

/** Distâncias ainda por definir (texto genérico antigo, "A confirmar" da sincronização ou "Por confirmar" da app). */
export function isPlaceholderDistances(distances: string[] | null | undefined): boolean {
  if (!distances || distances.length === 0) return true
  return distances.every((d) => /\b(?:a|por) confirmar\b|3[–-]9 km|corrida principal/i.test(d))
}

// ---------------------------------------------------------------------------
// Importação de épocas passadas: lista de provas enviada pela app (etapa e id da competição no site)
// ---------------------------------------------------------------------------

export interface HistoryCompetition {
  stage: number
  competition_id: number
  race_id?: string
}

export function validateHistoryCompetitions(
  raw: unknown,
): { ok: true; value: HistoryCompetition[] } | { ok: false; message: string } {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 20) {
    return { ok: false, message: 'Lista de provas inválida (esperava entre 1 e 20 provas).' }
  }
  const out: HistoryCompetition[] = []
  const stages = new Set<number>()
  for (const item of raw) {
    const c = (item ?? {}) as Record<string, unknown>
    const stage = Number(c.stage)
    const competitionId = Number(c.competition_id)
    if (!Number.isInteger(stage) || stage < 1 || stage > 30 || !Number.isInteger(competitionId) || competitionId <= 0) {
      return { ok: false, message: 'Lista de provas inválida (etapa ou id de competição em falta).' }
    }
    if (stages.has(stage)) return { ok: false, message: `Etapa ${stage} repetida na lista de provas.` }
    stages.add(stage)
    out.push({ stage, competition_id: competitionId, ...(typeof c.race_id === 'string' ? { race_id: c.race_id } : {}) })
  }
  return { ok: true, value: out.sort((a, b) => a.stage - b.stage) }
}

/** Imagem JPEG embebida num PDF (os mapas do croqui), pela ordem em que aparece no ficheiro. */
export interface PdfJpeg {
  width: number
  height: number
  bytes: Uint8Array
}

/**
 * Tira os JPEG (filtro DCTDecode) de um PDF sem os descodificar: o conteúdo do stream já é o ficheiro .jpg.
 * Só os maiores do que `minSide` px (ignora logótipos e ícones). Os streams de imagem nunca vão dentro de
 * object streams, por isso basta procurar no ficheiro: cada "/DCTDecode" -> o "obj" antes (início do dicionário)
 * e o "stream" depois (início dos bytes). Pesquisa linear, sem expressões que recuem no binário.
 */
export function extractPdfJpegs(pdf: Uint8Array, minSide = 400): PdfJpeg[] {
  // latin1: um carácter por byte, para as posições baterem certo
  let text = ''
  for (let i = 0; i < pdf.length; i += 0x8000) text += String.fromCharCode(...pdf.subarray(i, i + 0x8000))
  const out: PdfJpeg[] = []
  let from = 0
  for (;;) {
    const at = text.indexOf('/DCTDecode', from)
    if (at < 0) break
    from = at + 10
    const objAt = text.lastIndexOf(' obj', at)
    const streamAt = text.indexOf('stream', at)
    if (objAt < 0 || streamAt < 0 || streamAt - objAt > 4000) continue
    const dict = text.slice(objAt, streamAt)
    if (!/\/Subtype\s*\/Image\b/.test(dict)) continue
    const width = Number(/\/Width\s+(\d+)/.exec(dict)?.[1])
    const height = Number(/\/Height\s+(\d+)/.exec(dict)?.[1])
    const lenM = /\/Length\s+(\d+)(\s+\d+\s+R)?/.exec(dict)
    let start = streamAt + 6
    if (text[start] === '\r') start++
    if (text[start] === '\n') start++
    // Comprimento direto; se for uma referência (/Length 12 0 R), até ao "endstream"
    let end = lenM && !lenM[2] ? start + Number(lenM[1]) : text.indexOf('endstream', start)
    // Até ao "endstream": o fim de linha antes dele não faz parte da imagem
    if (!(lenM && !lenM[2])) while (end > start && (text[end - 1] === '\n' || text[end - 1] === '\r')) end--
    if (end <= start) continue
    from = end
    const bytes = pdf.slice(start, end)
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8) continue // um JPEG começa por FF D8
    if (Math.min(width || 0, height || 0) < minSide) continue
    out.push({ width, height, bytes })
  }
  return out
}

/**
 * O que um atleta (não administrador) pode pedir à trofeu-sync: procurar documentos de uma prova e
 * atualizar a classificação da época em curso. Importar épocas passadas fica para os administradores.
 */
export function memberAccess(req: { historyImport: boolean; docs: boolean; raceId: unknown; season: unknown }): { ok: true } | { ok: false; message: string } {
  if (req.historyImport) return { ok: false, message: 'Só os administradores podem importar épocas passadas.' }
  if (req.docs && (typeof req.raceId !== 'string' || !req.raceId)) return { ok: false, message: 'Escolhe a prova para procurar documentos.' }
  if (!req.docs && req.season !== undefined && req.season !== null && req.season !== '') {
    // A app pede sempre a época aberta; o servidor confirma-o à frente (só épocas com estado open)
    if (typeof req.season !== 'string') return { ok: false, message: 'Época inválida.' }
  }
  return { ok: true }
}

/** Intervalo entre pedidos de atletas: true se o último pedido (ISO) já foi há mais de `cooldownMs`, ou se não houve. */
export function memberCooldownOk(lastIso: string | null | undefined, nowMs: number, cooldownMs: number): boolean {
  if (!lastIso) return true
  const last = Date.parse(lastIso)
  if (Number.isNaN(last)) return true
  return nowMs - last >= cooldownMs
}

// ---------------------------------------------------------------------------
// Atualização automática (pg_cron chama a função; estas regras decidem o que fazer)
// ---------------------------------------------------------------------------

/** Hora (Lisboa) em que termina a atualização de 5 em 5 minutos no dia da prova. */
export const AUTO_RACE_DAY_END = '13:00'
/** Hora (Lisboa) da atualização diária até a geral oficial incluir a prova. */
export const AUTO_DAILY_AT = '21:00'
/** Dias, depois da prova, em que se continua a procurar a geral oficial com a prova. */
export const AUTO_MAX_DAYS = 14
const DEFAULT_START = '09:30'

export interface AutoRace {
  /** AAAA-MM-DD */
  date: string
  /** HH:mm (início da primeira prova); vazio = 09:30 */
  start_time?: string | null
  /** "P1", "P2", ... */
  stage: string
}

export type AutoPlan =
  | { kind: 'none'; reason: string }
  /** Dia da prova: só a classificação da prova do dia (trofeu_stage_results); não mexe na época nem na geral. */
  | { kind: 'stage'; stage: string }
  /** Uma vez por dia: tudo, com a geral oficial (para quando a geral ainda não tem estas provas). */
  | { kind: 'full'; pending: string[] }

/** Hora HH:mm em Lisboa. */
export function timeLisbon(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit', hour12: false }).format(now)
}

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/**
 * Regras acordadas:
 * - dia da prova, do início da primeira prova (normalmente 09:30) até às 13:00: de 5 em 5 minutos, a classificação da prova
 *   (só a prova do dia; as tabelas da época atualizam-se na diária ou no pedido manual);
 * - depois, uma vez por dia (21:00), tudo com a geral oficial, até a geral do Troféu incluir a prova (a "classificação
 *   limpa"), no máximo 14 dias;
 * - a atualização manual mantém-se sempre (não passa por aqui).
 */
export function planAutoSync(opts: {
  today: string
  time: string
  races: AutoRace[]
  /** Provas já incluídas na geral oficial gravada */
  generalStages: string[]
  /** Dia (AAAA-MM-DD) da última atualização diária */
  lastDaily: string | null
}): AutoPlan {
  const { today, time, races, generalStages, lastDaily } = opts
  const inGeneral = new Set(generalStages)
  const raceToday = races.find((r) => r.date === today)
  // Se a geral oficial já tem a prova do dia, a classificação está limpa: não há nada a acompanhar
  if (raceToday && !inGeneral.has(raceToday.stage)) {
    const start = /^\d{2}:\d{2}$/.test(raceToday.start_time ?? '') ? (raceToday.start_time as string) : DEFAULT_START
    if (time >= start && time < AUTO_RACE_DAY_END) return { kind: 'stage', stage: raceToday.stage }
  }
  const pending = races
    .filter((r) => r.date <= today && r.date >= addDays(today, -AUTO_MAX_DAYS) && !inGeneral.has(r.stage))
    .filter((r) => r.date < today || time >= AUTO_RACE_DAY_END)
    .map((r) => r.stage)
  if (pending.length === 0) return { kind: 'none', reason: 'sem provas à espera da geral oficial' }
  if (time < AUTO_DAILY_AT) return { kind: 'none', reason: 'antes da hora da atualização diária' }
  if (lastDaily === today) return { kind: 'none', reason: 'atualização diária já feita hoje' }
  return { kind: 'full', pending }
}

/** Reconstrói a geral oficial a partir da cópia gravada (quando o site falha). */
export function generalFromStored(season: string, stageCodes: string[], athletes: PublicGeneralAthlete[]): GeneralPage {
  return {
    season,
    stageCodes: [...stageCodes].sort((a, b) => stageNumber(a) - stageNumber(b)),
    rows: athletes.map((a) => ({
      pos: a.pos,
      name: a.name,
      birthYear: 0,
      club: a.club,
      escalao: a.escalao,
      gender: a.gender,
      pts: a.pts,
      total: a.total,
    })),
  }
}
