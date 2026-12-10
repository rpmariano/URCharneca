import type { TrofeuPublicStageClub } from '../types'

/**
 * Geral oficial do Troféu vs. classificação publicada de cada prova.
 * O Troféu recalcula os pontos de cada prova só com as equipas e os individuais de Cascais: é essa a
 * classificação que conta. A da prova (todos os participantes) mostra-se ao lado, quando é diferente.
 */

/** Clube numa prova com os dois valores: `gen` (geral oficial) e `prova` (coletiva publicada). */
export interface StageClubView {
  /** Lugar pela geral; 0 para os clubes que não contam para o Troféu */
  pos: number
  name: string
  athletes: number
  urc: boolean
  gen?: number
  prova: number
}

/**
 * Clubes de uma prova ordenados pela geral oficial, quando existe (os que não contam para o Troféu vão para
 * o fim, sem lugar). Sem geral, fica a ordem e o lugar da coletiva da prova. Empates partilham o lugar.
 */
export function stageClubsView(clubs: TrofeuPublicStageClub[]): StageClubView[] {
  const hasGen = clubs.some((c) => c.gen_points !== undefined)
  if (!hasGen) {
    return [...clubs]
      .sort((a, b) => a.pos - b.pos)
      .map((c) => ({ pos: c.pos, name: c.name, athletes: c.athletes, urc: c.urc, prova: c.points }))
  }
  const withGen = clubs
    .filter((c) => c.gen_points !== undefined)
    .sort((a, b) => (b.gen_points as number) - (a.gen_points as number) || a.pos - b.pos)
  const without = clubs.filter((c) => c.gen_points === undefined).sort((a, b) => a.pos - b.pos)
  let pos = 0
  const ranked = withGen.map((c, i) => {
    if (i === 0 || withGen[i - 1].gen_points !== c.gen_points) pos = i + 1
    return { pos, name: c.name, athletes: c.athletes, urc: c.urc, gen: c.gen_points, prova: c.points }
  })
  return [...ranked, ...without.map((c) => ({ pos: 0, name: c.name, athletes: c.athletes, urc: c.urc, prova: c.points }))]
}

/** Texto pequeno com o outro valor ("prova 11", "geral 15"), só quando difere do principal. */
export function otherValue(label: 'prova' | 'geral', value: number | undefined, main: number | undefined): string | null {
  return value !== undefined && main !== undefined && value !== main ? `${label} ${value}` : null
}
