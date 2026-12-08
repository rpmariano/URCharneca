import type { TrofeuPublicStageAthlete } from '../types'

/**
 * O que mostrar na secção de classificação de uma etapa do Troféu, na página da prova.
 * - `upcoming`: a prova ainda não aconteceu.
 * - `loading`: a ler os resultados já recolhidos.
 * - `waiting`: já foi o dia da prova, mas o site do Troféu ainda não publicou resultados.
 * - `results`: há resultados (da equipa ou, pelo menos, de outros clubes).
 */
export type StageResultsState = 'upcoming' | 'loading' | 'waiting' | 'results'

export function stageResultsState(opts: {
  raceDate: string
  today: string
  /** Resultados da equipa já guardados na época (sincronização anterior). */
  teamCount: number
  /** Classificação completa da etapa: `undefined` a carregar, `null` se ainda não existe. */
  remote: { athletes: unknown[] } | null | undefined
}): StageResultsState {
  const { raceDate, today, teamCount, remote } = opts
  if (teamCount > 0) return 'results'
  if (remote && remote.athletes.length > 0) return 'results'
  if (raceDate > today) return 'upcoming'
  if (remote === undefined) return 'loading'
  return 'waiting'
}

/** Atletas da U.R. Charneca na classificação completa (para quando a época ainda não os tem). */
export function teamFromStage(athletes: TrofeuPublicStageAthlete[]) {
  return athletes
    .filter((a) => a.urc)
    .map((a) => ({ name: a.name, escalao: a.escalao, pos: a.pos as number | undefined, time: a.time, points: a.points }))
    .sort((a, b) => (a.pos ?? 999) - (b.pos ?? 999) || b.points - a.points || a.name.localeCompare(b.name, 'pt'))
}

/**
 * Mostrar o botão "Atualizar classificação" numa etapa? Só a administradores com Supabase (a recolha é uma
 * Edge Function só para admins), na época em curso (a única que a recolha atualiza) e a partir do dia da prova.
 */
export function canRefreshStageResults(opts: {
  isAdmin: boolean
  supabase: boolean
  seasonStatus: string | undefined
  raceDate: string | undefined
  today: string
}): boolean {
  const { isAdmin, supabase, seasonStatus, raceDate, today } = opts
  return isAdmin && supabase && seasonStatus === 'open' && Boolean(raceDate) && (raceDate as string) <= today
}
