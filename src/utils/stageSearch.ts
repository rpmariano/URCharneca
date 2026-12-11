import type { TrofeuPublicStageAthlete, TrofeuPublicStageClub } from '../types'

/** Sem acentos e em minúsculas, para "joao" encontrar "João". */
export const normalizeSearch = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

/** Dorsal da época -> nomes (normalizados). As classificações do site não trazem o dorsal: vem da época e dos perfis. */
export type BibIndex = Map<string, string[]>

export function buildBibIndex(entries: Array<{ name: string; dorsal?: string | null }>): BibIndex {
  const idx: BibIndex = new Map()
  for (const e of entries) {
    const bib = (e.dorsal || '').trim()
    if (!bib || !e.name) continue
    const n = normalizeSearch(e.name)
    const list = idx.get(bib) ?? []
    if (!list.includes(n)) idx.set(bib, [...list, n])
  }
  return idx
}

/** Dorsal da época de um atleta, pelo nome (o primeiro, se houver mais do que um). */
export function bibForName(bibs: BibIndex | undefined, name: string): string | undefined {
  if (!bibs) return undefined
  const n = normalizeSearch(name)
  for (const [bib, names] of bibs) if (names.includes(n)) return bib
  return undefined
}

/** Só algarismos (com # opcional): é uma pesquisa por dorsal. */
export const bibQuery = (query: string): string | null => {
  const m = query.trim().match(/^#?(\d+)$/)
  return m ? m[1] : null
}

/**
 * Atleta corresponde à pesquisa: nome ou clube têm o texto; ou, se for um número, o dorsal da época
 * começa por ele (ex.: "1077" ou "107").
 */
export function matchesAthlete(row: { name: string; club: string }, query: string, bibs?: BibIndex): boolean {
  const q = normalizeSearch(query)
  if (!q) return true
  const bib = bibQuery(query)
  if (bib) {
    if (!bibs) return false
    const n = normalizeSearch(row.name)
    for (const [b, names] of bibs) if (b.startsWith(bib) && names.includes(n)) return true
    return false
  }
  return normalizeSearch(row.name).includes(q) || normalizeSearch(row.club).includes(q)
}

export interface StageSearchResult<A = TrofeuPublicStageAthlete> {
  clubs: TrofeuPublicStageClub[]
  athletes: A[]
  /** Quantos atletas corresponderam (antes do limite). */
  athletesTotal: number
}

/**
 * Pesquisa numa prova do Troféu, em todos os clubes: clubes cujo nome tem o texto e atletas cujo
 * nome ou clube o têm (assim, procurar um clube mostra também os atletas dele).
 * Atletas ordenados por escalão e lugar; no máximo `limit`.
 */
export function searchStage<A extends TrofeuPublicStageAthlete & { provaPos?: number }>(
  athletes: A[],
  clubs: TrofeuPublicStageClub[],
  query: string,
  limit = 30,
  bibs?: BibIndex
): StageSearchResult<A> {
  const q = normalizeSearch(query)
  if (q.length < 2) return { clubs: [], athletes: [], athletesTotal: 0 }
  const byBib = bibQuery(query) !== null
  const clubHits = byBib ? [] : clubs.filter((c) => normalizeSearch(c.name).includes(q) || (c.sigla && normalizeSearch(c.sigla).includes(q)))
  const hits = athletes
    .filter((a) => matchesAthlete(a, query, bibs))
    // Ordem de chegada na prova (`provaPos` quando o lugar à frente é o da geral oficial)
    .sort((a, b) => a.escalao.localeCompare(b.escalao, 'pt') || (a.provaPos ?? a.pos) - (b.provaPos ?? b.pos) || a.name.localeCompare(b.name, 'pt'))
  return { clubs: clubHits.slice(0, 5), athletes: hits.slice(0, limit), athletesTotal: hits.length }
}
