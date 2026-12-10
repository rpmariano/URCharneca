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

/** Resultado de um atleta da equipa numa etapa: lugar e pontos da geral oficial, com os da prova à parte. */
export interface TeamStageResult {
  name: string
  escalao: string
  pos: number | undefined
  time?: string
  points: number
  /** Lugar e pontos na classificação publicada da prova, quando a geral oficial os corrige */
  stagePos?: number
  stagePoints?: number
}

/**
 * Atletas da U.R. Charneca na classificação completa (para quando a época ainda não os tem). Usa os valores da
 * geral oficial quando existem; os da prova ficam em `stagePos`/`stagePoints`.
 */
export function teamFromStage(athletes: TrofeuPublicStageAthlete[]): TeamStageResult[] {
  return athletes
    .filter((a) => a.urc)
    .map((a) =>
      a.gen_points !== undefined
        ? { name: a.name, escalao: a.escalao, pos: a.gen_pos, time: a.time, points: a.gen_points, stagePos: a.pos, stagePoints: a.points }
        : { name: a.name, escalao: a.escalao, pos: a.pos as number | undefined, time: a.time, points: a.points }
    )
    .sort((a, b) => (a.pos ?? 999) - (b.pos ?? 999) || b.points - a.points || a.name.localeCompare(b.name, 'pt'))
}

/** "prova: 3.º · 11 pts" quando a classificação da prova dá outro lugar ou outros pontos; senão null. */
export function stageProvaNote(r: { pos?: number; points: number; stagePos?: number; stagePoints?: number }): string | null {
  if (r.stagePoints === undefined) return null
  if (r.stagePoints === r.points && r.stagePos === r.pos) return null
  return r.stagePos !== undefined ? `prova: ${r.stagePos}.º · ${r.stagePoints} pts` : `prova: ${r.stagePoints} pts`
}

/** Lugar do clube na coletiva publicada da prova, quando difere do da geral oficial. */
export function teamStageProvaLine(
  general: { pos: number; points: number } | undefined,
  prova: { pos: number; points: number } | undefined
): string | null {
  if (!general || !prova) return null
  if (general.pos === prova.pos && general.points === prova.points) return null
  return `Na classificação da prova: ${prova.pos}.º lugar, ${prova.points} pontos.`
}

/**
 * Mostrar o botão "Atualizar classificação" numa etapa? A qualquer membro com sessão e Supabase (a função
 * aceita atletas, com intervalo mínimo), na época em curso (a única que a recolha atualiza) e a partir do dia da prova.
 */
export function canRefreshStageResults(opts: {
  member: boolean
  supabase: boolean
  seasonStatus: string | undefined
  raceDate: string | undefined
  today: string
}): boolean {
  const { member, supabase, seasonStatus, raceDate, today } = opts
  return member && supabase && seasonStatus === 'open' && Boolean(raceDate) && (raceDate as string) <= today
}

/**
 * Frase do resumo da equipa numa etapa, em partes (`strong` a negrito). O número de atletas vai na frase e não ao
 * lado do título "Classificação", onde se lia como um lugar.
 */
export function teamStageSummary(
  place: { pos: number; points: number; of: number } | undefined,
  athletes: number
): { text: string; strong?: boolean }[] {
  const n = athletes === 1 ? '1 atleta' : `${athletes} atletas`
  if (place) {
    return [
      { text: 'A U.R. Charneca ficou em ' },
      { text: `${place.pos}.º lugar`, strong: true },
      { text: ` entre ${place.of} clubes, com ${place.points} pontos` },
      ...(athletes > 0 ? [{ text: ' e ' }, { text: n, strong: true }] : []),
      { text: '.' },
    ]
  }
  if (athletes > 0) return [{ text: n, strong: true }, { text: ' da U.R. Charneca nesta prova.' }]
  return []
}

/** Classificação da equipa numa etapa: primeiro os 10 melhores, depois mais 5 de cada vez. */
export const STAGE_TEAM_FIRST = 10
export const STAGE_TEAM_STEP = 5

/** Quantos mostrar depois de carregar em "Mostrar mais" (nunca mais do que o total). */
export function nextStageTeamShown(shown: number, total: number): number {
  return Math.min(total, shown + STAGE_TEAM_STEP)
}

/** Texto do botão: "Mostrar mais 5" ou, no fim, só os que faltam ("Mostrar mais 3"); null se já estão todos. */
export function moreStageTeamLabel(shown: number, total: number): string | null {
  const rest = Math.min(STAGE_TEAM_STEP, total - shown)
  return rest > 0 ? `Mostrar mais ${rest}` : null
}
