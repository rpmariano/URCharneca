import { formatShortDate } from './formatters'

/** Data (e hora) do treino, evento ou prova de que fala um comunicado, para pôr em evidência em vez da data em que foi publicado. */
export interface NoticeEvent {
  date: string
  time?: string
}

// Data só com 8 algarismos (nada colado a seguir); "às" e a hora são opcionais; os segundos ignoram-se
const LEADING_ISO = /^(\d{4}-\d{2}-\d{2})(?!\d)(?:\s+às(?:\s+(\d{1,2}:\d{2})(?::\d{2})?)?(?![\d:]))?/

/**
 * Prova associada (related_race_id) primeiro; senão, a data com que começam os comunicados de
 * treinos e eventos ("2026-12-13 às 09:00 — Quinta da Marinha…"). Sem data: undefined.
 */
export function noticeEventDate(
  notice: { message: string; related_race_id?: string },
  races: ReadonlyArray<{ id: string; date: string; start_time?: string | null }>,
): NoticeEvent | undefined {
  if (notice.related_race_id) {
    const race = races.find((r) => r.id === notice.related_race_id)
    if (race?.date) return { date: race.date, ...(race.start_time ? { time: race.start_time.slice(0, 5) } : {}) }
  }
  const m = notice.message.trim().match(LEADING_ISO)
  if (!m) return undefined
  const [y, mo, d] = m[1].split('-').map(Number)
  const dt = new Date(y, mo - 1, d)
  if (dt.getFullYear() !== y || dt.getMonth() !== mo - 1 || dt.getDate() !== d) return undefined
  return { date: m[1], ...(m[2] ? { time: m[2] } : {}) }
}

/** "Dom, 13 Dez às 09:00" */
export function formatNoticeEvent(ev: NoticeEvent): string {
  return ev.time ? `${formatShortDate(ev.date)} às ${ev.time}` : formatShortDate(ev.date)
}

/** Tira a data técnica do início da mensagem (já aparece em evidência): "2026-12-13 às 09:00 — Quinta…" → "Quinta…". */
export function withoutLeadingDate(message: string): string {
  const t = message.trim()
  const m = t.match(LEADING_ISO)
  if (!m) return message
  return t.slice(m[0].length).replace(/^\s*[—–,-]\s*/, '')
}
