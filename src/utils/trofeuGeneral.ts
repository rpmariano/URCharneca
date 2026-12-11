import type { TrofeuClubStanding, TrofeuPublicStageClub } from '../types'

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
  /** Pontos na coletiva publicada da prova; ausente se o clube não aparece nela (poucos atletas) */
  prova?: number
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

/** Nome de clube comparável entre a geral (nome completo) e a coletiva da prova. */
const clubKey = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/**
 * Clubes de uma prova com todos os clubes da geral oficial. A coletiva publicada não lista os clubes com
 * poucos atletas, mas esses contam para a geral: vêm da classificação da época (pontos da geral nesta prova).
 * Só quando a época tem a geral oficial desta prova; senão, os clubes da prova tal como estão.
 */
export function stageClubsWithGeneral(remote: TrofeuPublicStageClub[], season: TrofeuClubStanding[], stage: string): StageClubView[] {
  // (points_per_stage_prova só existe nos clubes que já apareceram numa coletiva: não serve de filtro)
  const fromGeneral = season.filter((c) => c.points_per_stage[stage] !== undefined)
  if (fromGeneral.length === 0 || !remote.some((c) => c.gen_points !== undefined)) return stageClubsView(remote)
  const byKey = new Map(remote.map((c) => [clubKey(c.name), c]))
  const rows: StageClubView[] = []
  const used = new Set<TrofeuPublicStageClub>()
  for (const c of fromGeneral) {
    const r = byKey.get(clubKey(c.team))
    if (r) used.add(r)
    rows.push({
      pos: 0,
      name: r?.name ?? c.team,
      athletes: r?.athletes ?? 0,
      urc: c.is_urc,
      gen: c.points_per_stage[stage],
      prova: r?.points ?? c.points_per_stage_prova?.[stage],
    })
  }
  rows.sort((a, b) => (b.gen as number) - (a.gen as number) || a.name.localeCompare(b.name, 'pt'))
  let pos = 0
  rows.forEach((r, i) => {
    if (i === 0 || rows[i - 1].gen !== r.gen) pos = i + 1
    r.pos = pos
  })
  // Clubes da prova que não contam para o Troféu: no fim, sem lugar
  const others = remote
    .filter((c) => !used.has(c))
    .sort((a, b) => a.pos - b.pos)
    .map((c) => ({ pos: 0, name: c.name, athletes: c.athletes, urc: c.urc, prova: c.points }))
  return [...rows, ...others]
}

/** Texto pequeno com o outro valor ("prova 11", "geral 15"), só quando difere do principal. */
export function otherValue(label: 'prova' | 'geral', value: number | undefined, main: number | undefined): string | null {
  return value !== undefined && main !== undefined && value !== main ? `${label} ${value}` : null
}

/**
 * Atleta numa prova com a geral oficial em destaque (como nas outras vistas): `pos`/`points` passam a ser os da
 * geral oficial e os da prova vão para `provaPos`/`provaPoints`, para aparecerem por baixo quando diferem.
 * Numa prova que tem geral oficial, quem não conta para o Troféu (clubes de fora de Cascais) fica sem lugar nem
 * pontos (`noOfficial`), com os da prova por baixo. Sem geral oficial na prova, fica tudo como está.
 */
export function officialFirst<T extends { pos: number; points: number; gen_pos?: number; gen_points?: number }>(
  a: T,
  stageHasGeneral: boolean,
): T & { provaPos?: number; provaPoints?: number; noOfficial?: boolean; src: T } {
  if (!stageHasGeneral) return { ...a, src: a }
  if (a.gen_points !== undefined) {
    return { ...a, pos: a.gen_pos ?? a.pos, points: a.gen_points, provaPos: a.pos, provaPoints: a.points, src: a }
  }
  return { ...a, pos: 0, points: 0, provaPos: a.pos, provaPoints: a.points, noOfficial: true, src: a }
}

/**
 * Ordem dentro de um escalão: pelo lugar à frente (o da geral oficial, quando existe), como nas outras vistas;
 * quem não conta para o Troféu (lugar 0) vai para o fim, pela ordem de chegada na prova.
 */
export function byOfficialPos(
  a: { pos: number; provaPos?: number; name: string },
  b: { pos: number; provaPos?: number; name: string },
): number {
  const main = (x: { pos: number }) => (x.pos > 0 ? x.pos : Number.POSITIVE_INFINITY)
  const arrival = (x: { pos: number; provaPos?: number }) => x.provaPos ?? x.pos
  return main(a) - main(b) || arrival(a) - arrival(b) || a.name.localeCompare(b.name, 'pt')
}
