/**
 * Formatação só de apresentação (não altera dados nem ids).
 * A interface não usa travessões: os textos vindos dos dados com " — " mostram-se com vírgula, e os títulos
 * das etapas do Troféu ("1ª Etapa Troféu — 1º GP ...") separam o número da etapa do nome da prova.
 */
import type { Race, RaceRegistration } from '../types'
import { splitList } from './splitList'

/** Troca travessões por vírgulas ("Bairro Irene — Alcabideche" -> "Bairro Irene, Alcabideche"). */
export const tidyText = (s: string | undefined | null): string =>
  (s ?? '')
    .replace(/\s*—\s*$/g, '')
    .replace(/\s+—\s+/g, ', ')
    .replace(/—/g, '-')

const STAGE_TITLE = /^\s*(\d+)\s*[ªº.]?\s*etapa\s+(?:do\s+)?trof[eé]u\s*[—–:-]?\s*/i

/** Número da etapa do Troféu (se houver) e nome da prova sem o prefixo "Nª Etapa Troféu —". */
export const raceTitleParts = (race: Pick<Race, 'title' | 'trophy_stage_number' | 'category'>): { stage?: number; name: string } => {
  const m = race.title.match(STAGE_TITLE)
  const stage = race.trophy_stage_number ?? (m ? Number(m[1]) : undefined)
  const name = tidyText(m ? race.title.slice(m[0].length) : race.title) || tidyText(race.title)
  return { stage: race.category === 'trofeu_cascais' || m ? stage : undefined, name }
}

/** Distâncias ainda por saber (o croqui da prova não saiu): "A confirmar (croqui ainda não publicado)". */
export const isDistanceTbd = (list: string[] | undefined | null): boolean =>
  Boolean(list?.length) && list!.every((d) => /\b(a|por) confirmar\b/i.test(d))

const DISTANCE_TBD = 'Por confirmar'

/** Distâncias no campo do formulário: as que ainda não se sabem deixam-no vazio. */
export const distancesToInput = (list: string[] | undefined): string => (isDistanceTbd(list) ? '' : (list ?? []).join(', '))

/** Distâncias a gravar. Campo vazio = por confirmar (nunca uma distância inventada); mantém o texto que a prova já tinha. */
export const distancesFromInput = (input: string, before?: string[]): string[] => {
  const list = splitList(input)
  if (list.length > 0) return list
  return before && isDistanceTbd(before) ? before : [DISTANCE_TBD]
}

/**
 * Distância de uma inscrição. Quem se inscreveu com ela por confirmar passa a ver a da prova assim que se sabe, se for
 * só uma; com várias, ou com uma que é de um escalão jovem ("Sub-12: 650 m"), continua por escolher.
 */
export const registeredDistance = (
  race: Pick<Race, 'distances' | 'children_distances'> | undefined,
  reg: Pick<RaceRegistration, 'distance' | 'is_dependent'>
): string => {
  if (!race || !isDistanceTbd([reg.distance])) return reg.distance
  const list = reg.is_dependent && race.children_distances?.length ? race.children_distances : race.distances
  return list.length === 1 && !isDistanceTbd(list) && !/\bsub-?\d/i.test(list[0]) ? list[0] : reg.distance
}

/** Título numa só linha: "Etapa 2, Corrida da Padroeira" ou o nome da prova. */
export const raceDisplayTitle = (race: Pick<Race, 'title' | 'trophy_stage_number' | 'category'>): string => {
  const { stage, name } = raceTitleParts(race)
  return stage ? `Etapa ${stage}, ${name}` : name
}

/** Tempo de prova como os atletas o dizem: "00:05:41" -> "5:41"; "00:41:05" -> "41:05"; "01:02:03" -> "1:02:03". */
export const raceTime = (t: string | undefined | null): string => {
  const s = (t ?? '').trim()
  const m = s.match(/^(\d{1,2}):(\d{2}):(\d{2})(?:[.,]\d+)?$/)
  if (!m) return s
  const [h, mm, ss] = [Number(m[1]), m[2], m[3]]
  return h > 0 ? `${h}:${mm}:${ss}` : `${Number(mm)}:${ss}`
}

/** O nosso clube aparece sempre como "U.R. Charneca" (o site usa siglas e maiúsculas). */
export const clubName = (name: string, isUrc: boolean): string => (isUrc ? 'U.R. Charneca' : name)
