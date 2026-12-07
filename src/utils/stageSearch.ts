import type { TrofeuPublicStageAthlete, TrofeuPublicStageClub } from '../types'

/** Sem acentos e em minúsculas, para "joao" encontrar "João". */
export const normalizeSearch = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()

export interface StageSearchResult {
  clubs: TrofeuPublicStageClub[]
  athletes: TrofeuPublicStageAthlete[]
  /** Quantos atletas corresponderam (antes do limite). */
  athletesTotal: number
}

/**
 * Pesquisa numa prova do Troféu, em todos os clubes: clubes cujo nome tem o texto e atletas cujo
 * nome ou clube o têm (assim, procurar um clube mostra também os atletas dele).
 * Atletas ordenados por escalão e lugar; no máximo `limit`.
 */
export function searchStage(
  athletes: TrofeuPublicStageAthlete[],
  clubs: TrofeuPublicStageClub[],
  query: string,
  limit = 30
): StageSearchResult {
  const q = normalizeSearch(query)
  if (q.length < 2) return { clubs: [], athletes: [], athletesTotal: 0 }
  const clubHits = clubs.filter((c) => normalizeSearch(c.name).includes(q) || (c.sigla && normalizeSearch(c.sigla).includes(q)))
  const hits = athletes
    .filter((a) => normalizeSearch(a.name).includes(q) || normalizeSearch(a.club).includes(q))
    .sort((a, b) => a.escalao.localeCompare(b.escalao, 'pt') || a.pos - b.pos || a.name.localeCompare(b.name, 'pt'))
  return { clubs: clubHits.slice(0, 5), athletes: hits.slice(0, limit), athletesTotal: hits.length }
}
