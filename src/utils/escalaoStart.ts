import { formatMeters, type CroquiStart } from './croquiSchedule'
import { isDistanceTbd } from './display'

type Gender = 'M' | 'F'
interface Group {
  kind: 'sub' | 'senior' | 'vet'
  /** Idade do grupo: 16 em "Sub-16", 40 em "Veteranos M40"; 0 nos Seniores */
  age: number
  genders: Gender[]
  /** "M60+": vale para esse escalão e para os seguintes */
  open?: boolean
}

const gendersOf = (text: string): Gender[] => {
  const m = /\b([MF])(?:\s*\/\s*([MF]))?\b/i.exec(text)
  if (!m) return []
  return [m[1], m[2]].filter(Boolean).map((g) => g!.toUpperCase() as Gender)
}

/** Lê um escalão da ficha ("Veteranos M40", "Juvenis (Sub-18)") ou do croqui ("M40", "SUB16 M/F", "SENIORES F"). */
export function parseEscalao(text: string): Group | null {
  const t = text.trim()
  const sub = /\bsub\s*-?\s*(\d{1,2})\b/i.exec(t)
  if (sub) return { kind: 'sub', age: Number(sub[1]), genders: gendersOf(t.slice(sub.index + sub[0].length)) }
  const vet = /\b([MF])\s*(\d{2})\b\s*(\+)?/i.exec(t)
  if (vet) return { kind: 'vet', age: Number(vet[2]), genders: [vet[1].toUpperCase() as Gender], open: Boolean(vet[3]) }
  if (/^seniores\b/i.test(t)) return { kind: 'senior', age: 0, genders: gendersOf(t.slice(8)) }
  return null
}

const sameGroup = (mine: Group, listed: Group, gender?: Gender): boolean => {
  if (mine.kind !== listed.kind) return false
  const g = mine.genders[0] ?? gender
  if (listed.genders.length === 1 && listed.genders[0] !== g) return false
  if (mine.age === listed.age) return true
  if (mine.kind !== 'vet') return false
  return Boolean((mine.open && listed.age >= mine.age) || (listed.open && mine.age >= listed.age))
}

/** A partida do croqui em que corre este escalão. Sem certeza (nenhuma, ou mais do que uma): undefined. */
export function startForEscalao<S extends CroquiStart>(starts: readonly S[] | null | undefined, escalao: string, gender?: Gender): S | undefined {
  const mine = parseEscalao(escalao)
  if (!mine) return undefined
  const hits = (starts ?? []).filter((s) =>
    (s.escaloes ?? '').split(',').some((part) => {
      const listed = parseEscalao(part)
      return Boolean(listed && sameGroup(mine, listed, gender))
    })
  )
  return hits.length === 1 ? hits[0] : undefined
}

const timeOf = (option: string) => /\b(\d{1,2}:\d{2})\b/.exec(option)?.[1].padStart(5, '0')

/** A partida a que corresponde uma distância da lista ("6,2 km às 09:30" ou "Sub-16: 2030 m"). */
export function startOfDistance<S extends CroquiStart>(starts: readonly S[] | null | undefined, distance: string): S | undefined {
  const list = starts ?? []
  const time = timeOf(distance)
  if (time) return list.find((s) => s.time === time)
  const sub = parseEscalao(distance)
  if (sub?.kind === 'sub') {
    return list.find((s) => (s.escaloes ?? '').split(',').some((p) => { const g = parseEscalao(p); return g?.kind === 'sub' && g.age === sub.age }))
  }
  const same = list.filter((s) => formatMeters(s.meters) === distance.trim())
  return same.length === 1 ? same[0] : undefined
}

/**
 * Distância a pré-escolher na inscrição: a única que existe, ou a do escalão da pessoa. Sem certeza devolve ''
 * (a pessoa tem de escolher): nunca a primeira da lista, que podia ser a de outro escalão.
 */
export function suggestDistance(
  options: readonly string[],
  starts: readonly CroquiStart[] | null | undefined,
  escalao: string,
  gender?: Gender
): string {
  const me = parseEscalao(escalao)
  if (options.length <= 1) {
    // Uma só distância, mas de outro escalão jovem ("Sub-12: 650 m" para um Sub-16): não se escolhe pela pessoa
    const only = parseEscalao(options[0] ?? '')
    return me && only?.kind === 'sub' && (me.kind !== 'sub' || me.age !== only.age) ? '' : (options[0] ?? '')
  }
  const mine = startForEscalao(starts, escalao, gender)
  if (mine) {
    const hits = options.filter((o) => startOfDistance(starts, o) === mine)
    if (hits.length === 1) return hits[0]
  }
  if (me?.kind === 'sub') {
    const hits = options.filter((o) => { const g = parseEscalao(o); return g?.kind === 'sub' && g.age === me.age })
    if (hits.length === 1) return hits[0]
  }
  return ''
}

/**
 * A primeira partida do croqui é a hora da prova na app? Se não for, não se sabe qual das duas está certa: o clube pode
 * ter mudado a hora depois do croqui, ou a prova ainda ter a hora por omissão (as etapas nascem às 09:30).
 */
export function croquiTimesHold(race: { start_time?: string | null; croqui_starts?: CroquiStart[] | null }): boolean {
  const first = (race.croqui_starts ?? []).map((s) => s.time).sort()[0]
  const time = (race.start_time ?? '').slice(0, 5)
  return !first || !time || first === time
}

/** Croqui e app com horas diferentes: mostra as duas e pede confirmação, sem dizer que uma delas está errada. */
export const startDoubt = (own: string, race: { start_time: string; croqui_starts?: CroquiStart[] | null }): string => {
  const first = (race.croqui_starts ?? []).map((s) => s.time).sort()[0] ?? own
  // As horas a comparar são as da primeira partida; a da pessoa pode ser uma hora mais tarde sem haver erro nenhum
  const official = own === first ? `o horário oficial diz ${own}` : `às ${own} pelo horário oficial, que começa às ${first}`
  return `${official}, mas na app a prova está às ${race.start_time.slice(0, 5)}. Confirma a hora com o clube.`
}

/** Partida de uma inscrição: a da distância inscrita; se ainda não se sabe qual é, a do escalão. */
export function startOfRegistration<S extends CroquiStart>(
  starts: readonly S[] | null | undefined,
  reg: { distance: string; escalao: string },
  gender?: Gender
): S | undefined {
  return startOfDistance(starts, reg.distance) ?? startForEscalao(starts, reg.escalao, gender)
}

/**
 * Distâncias que uma pessoa pode escolher. As crianças veem as dos escalões jovens; um Sub-18 corre com os adultos,
 * por isso junta-se a distância da partida dele quando não está na lista das crianças.
 */
export function distanceOptions(
  race: { distances: string[]; children_distances?: string[]; croqui_starts?: CroquiStart[] | null },
  child: boolean,
  escalao: string,
  gender?: Gender
): string[] {
  if (!child || !race.children_distances?.length) return race.distances
  const own = startForEscalao(race.croqui_starts, escalao, gender)
  if (!own || race.children_distances.some((d) => startOfDistance(race.croqui_starts, d) === own)) return race.children_distances
  const adult = race.distances.filter((d) => startOfDistance(race.croqui_starts, d) === own)
  return [...adult, ...race.children_distances]
}

/**
 * Distância de uma inscrição. Quem se inscreveu com ela por confirmar passa a ver a da prova assim que se sabe: a única
 * que há, se não for de outro escalão ("Sub-12: 650 m" não serve a um Sub-16), ou, com várias, a da partida do escalão
 * da pessoa. Sem certeza continua por confirmar.
 */
export function registeredDistance(
  race: { distances: string[]; children_distances?: string[]; croqui_starts?: CroquiStart[] | null } | undefined,
  reg: { distance: string; is_dependent: boolean; escalao: string }
): string {
  if (!race || !isDistanceTbd([reg.distance])) return reg.distance
  const list = distanceOptions(race, reg.is_dependent, reg.escalao)
  if (list.length === 0 || isDistanceTbd(list)) return reg.distance
  // A única distância é a de uma partida do horário oficial onde o escalão desta pessoa não corre: não é a sua. (Uma
  // distância escrita à mão, que não está no horário, continua a valer.)
  const me = parseEscalao(reg.escalao)
  const parts = (race.croqui_starts ?? []).flatMap((s) => (s.escaloes ?? '').split(',').map(parseEscalao))
  const sameSex = (g: Group) => !me?.genders.length || !g.genders.length || g.genders.some((x) => me.genders.includes(x))
  if (me && list.length === 1 && startOfDistance(race.croqui_starts, list[0]) && parts.some(Boolean) && !parts.some((g) => g?.kind === me.kind && sameSex(g) && (g.age === me.age || g.open || me.open))) return reg.distance
  // Distância de um escalão jovem e pessoa sem escalão na ficha: não se sabe se é a dela
  if (list.length === 1 && parseEscalao(list[0])?.kind === 'sub' && !parseEscalao(reg.escalao)) return reg.distance
  return suggestDistance(list, race.croqui_starts, reg.escalao) || reg.distance
}

/**
 * A linha "Partida" de uma inscrição. Só é certa com o croqui (ou fora do Troféu, onde partem todos juntos): sem ele, a
 * hora de uma etapa é a prevista para a primeira partida, e cada escalão parte à sua.
 */
export function startStep(
  race: { start_time?: string | null; category?: string; croqui_starts?: CroquiStart[] | null; documents?: ReadonlyArray<{ type: string }> | null },
  reg: { distance: string; escalao: string },
  gender?: Gender
): { label: string; text: string; done: boolean } | null {
  const time = (race.start_time ?? '').slice(0, 5)
  const holds = croquiTimesHold(race)
  const own = startOfRegistration(race.croqui_starts, reg, gender)
  if (own) return holds ? { label: 'Partida', text: `às ${own.time}.`, done: true } : { label: 'Partida', text: startDoubt(own.time, { ...race, start_time: time }), done: false }
  if (!time) return null
  const times = (race.croqui_starts ?? []).map((s) => s.time).sort()
  if (times.length === 0 && race.category === 'trofeu_cascais') {
    const read = race.documents?.some((d) => d.type === 'croqui')
    return { label: 'Primeira partida', text: `prevista para as ${time}. A hora de cada escalão ${read ? 'está' : 'sai'} no croqui.`, done: false }
  }
  // Com várias partidas no croqui e sem saber qual é a da pessoa, a hora da prova é só a da primeira
  const label = times.length > 1 ? 'Primeira partida' : 'Partida'
  return holds ? { label, text: `às ${time}.`, done: true } : { label, text: startDoubt(times[0], { ...race, start_time: time }), done: false }
}
