import type { Race, TeamEvent } from '../types'
import { tidyText } from './display'
import { formatShortDate } from './formatters'
import { isNoticeEventPast } from './noticeEventDate'

export interface TeamNotice {
  title: string
  message: string
}

const hm = (t?: string | null) => (t ?? '').slice(0, 5)
const orNone = (v: string) => v || 'por definir'

type Line = [label: string, before: string, after: string]
const changed = (lines: Line[]) =>
  lines.filter(([, a, b]) => a !== b).map(([label, a, b]) => `${label}: era ${orNone(a)}, passa a ${orNone(b)}.`)

/** Só faz sentido avisar do que ainda não aconteceu, antes ou depois da alteração. */
const stillAhead = (now: Date, ...whens: Array<{ date: string; time?: string | null }>) =>
  whens.some((w) => !isNoticeEventPast({ date: w.date, time: hm(w.time) || undefined }, now))

/** Comunicado de uma alteração de dia, hora ou local de um treino ou evento; `null` se nada disso mudou. */
export function eventChangeNotice(
  before: Pick<TeamEvent, 'date' | 'time' | 'location'>,
  after: Pick<TeamEvent, 'title' | 'date' | 'time' | 'location'>,
  now: Date
): TeamNotice | null {
  const lines = changed([
    ['Dia', formatShortDate(before.date), formatShortDate(after.date)],
    ['Hora', hm(before.time), hm(after.time)],
    ['Local', tidyText(before.location), tidyText(after.location)],
  ])
  if (lines.length === 0 || !stillAhead(now, before, after)) return null
  return { title: `Alteração: ${tidyText(after.title)}`, message: lines.join(' ') }
}

/** Mensagem para quem cria uma prova. Ao publicar, diz também que a equipa foi avisada: o comunicado sai sozinho. */
export const raceCreatedText = (race: Pick<Race, 'title' | 'category'>): string =>
  `Prova "${tidyText(race.title)}" ${race.category === 'individual' ? 'sugerida à equipa.' : 'publicada. A equipa foi avisada.'}`

type RaceWhen = Pick<
  Race,
  'date' | 'start_time' | 'location' | 'meeting_point' | 'meeting_time' | 'van_available' | 'van_departure_time' | 'van_departure_location'
>

/** O mesmo para provas; conta também o encontro e a saída da carrinha, que decidem a que horas se sai de casa. */
export function raceChangeNotice(before: RaceWhen, after: RaceWhen & { title: string }, now: Date): TeamNotice | null {
  const van: Line[] =
    before.van_available && after.van_available
      ? [
          ['Saída da carrinha', hm(before.van_departure_time), hm(after.van_departure_time)],
          ['Local de saída da carrinha', tidyText(before.van_departure_location ?? ''), tidyText(after.van_departure_location ?? '')],
        ]
      : []
  const lines = changed([
    ['Dia', formatShortDate(before.date), formatShortDate(after.date)],
    ['Hora de partida', hm(before.start_time), hm(after.start_time)],
    ['Local', tidyText(before.location), tidyText(after.location)],
    ['Hora de encontro', hm(before.meeting_time), hm(after.meeting_time)],
    ['Ponto de encontro', tidyText(before.meeting_point ?? ''), tidyText(after.meeting_point ?? '')],
    ...van,
  ])
  // Quem contava com lugar tem de saber que a carrinha deixou de haver
  if (before.van_available && !after.van_available) lines.push('Já não há carrinha do clube.')
  if (!before.van_available && after.van_available) {
    const leaves = [hm(after.van_departure_time) && `às ${hm(after.van_departure_time)}`, tidyText(after.van_departure_location ?? '')].filter(Boolean)
    lines.push(`Passa a haver carrinha do clube${leaves.length ? `: sai ${leaves.join(', ')}` : ''}.`)
  }
  if (lines.length === 0 || !stillAhead(now, { date: before.date, time: before.start_time }, { date: after.date, time: after.start_time })) return null
  return { title: `Alteração: ${tidyText(after.title)}`, message: lines.join(' ') }
}

/**
 * Comunicado de um treino, evento ou prova que se apagou. Começa pela data técnica, como os outros comunicados de
 * eventos: é por ela que a app mostra o dia em evidência e tira o aviso do Explorar depois de passar.
 */
export function cancelNotice(item: { title: string; date: string; time?: string; location: string }, now: Date): TeamNotice | null {
  if (!stillAhead(now, item)) return null
  const when = item.time ? `${item.date} às ${hm(item.time)}` : item.date
  return { title: `Cancelado: ${tidyText(item.title)}`, message: `${when} — ${tidyText(item.location)}. Já não se realiza.` }
}
