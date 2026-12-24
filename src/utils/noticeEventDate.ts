import { formatShortDate } from './formatters'

/** Data (e hora) do treino, evento ou prova de que fala um comunicado, para pôr em evidência em vez da data em que foi publicado. */
export interface NoticeEvent {
  date: string
  time?: string
}

// Data só com 8 algarismos (nada colado a seguir); "às" e a hora são opcionais; os segundos ignoram-se
const LEADING_ISO = /^(\d{4}-\d{2}-\d{2})(?!\d)(?:\s+às(?:\s+(\d{1,2}:\d{2})(?::\d{2})?)?(?![\d:]))?/

/**
 * Evento ligado (related_event_id) ou prova associada (related_race_id) primeiro; senão, a data com que começam os comunicados de
 * treinos e eventos ("2026-12-13 às 09:00 — Quinta da Marinha…"). Sem data: undefined.
 */
export function noticeEventDate(
  notice: { message: string; related_race_id?: string; related_event_id?: string },
  races: ReadonlyArray<{ id: string; date: string; start_time?: string | null }>,
  events: ReadonlyArray<{ id: string; date: string; time?: string | null }> = [],
): NoticeEvent | undefined {
  if (notice.related_event_id) {
    const evt = events.find((e) => e.id === notice.related_event_id)
    if (evt?.date) return { date: evt.date, ...(evt.time ? { time: evt.time.slice(0, 5) } : {}) }
  }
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

/** Lugares que havia quando a app anunciou a prova: deixam de ser verdade à primeira inscrição. Texto escrito à mão não se altera. */
const SEATS_AT_PUBLISH = /^(Já te podes inscrever em .*)Há \d+ vagas? de transporte\./

/** Texto do comunicado como se mostra: sem a data que já está em evidência e sem contas de lugares desatualizadas. */
export function noticeBody(message: string, dateShown: boolean): string {
  return (dateShown ? withoutLeadingDate(message) : message).replace(SEATS_AT_PUBLISH, '$1Com carrinha do clube.')
}

/** Prefixos com que a app publica os comunicados de treinos, reuniões e eventos ("Novo treino: …"). */
const EVENT_TITLE_PREFIX = /^(?:novo treino|treino|reunião|nova reunião|evento|novo evento)\s*:\s*/i

/**
 * Treino, reunião ou evento de que fala o comunicado: pela ligação gravada, ou, nos comunicados antigos
 * (sem ligação), pelo título ("Novo treino: X") e pela data no início da mensagem.
 */
export function noticeRelatedEvent<E extends { id: string; title: string; date: string }>(
  notice: { title: string; message: string; related_event_id?: string },
  events: readonly E[],
): E | undefined {
  if (notice.related_event_id) {
    const byId = events.find((e) => e.id === notice.related_event_id)
    if (byId) return byId
  }
  const m = notice.title.trim().match(EVENT_TITLE_PREFIX)
  if (!m) return undefined
  const name = notice.title.trim().slice(m[0].length).trim().toLowerCase()
  const date = noticeEventDate({ message: notice.message }, [])?.date
  if (!name || !date) return undefined
  return events.find((e) => e.date === date && e.title.trim().toLowerCase() === name)
}

/**
 * O evento do comunicado já aconteceu? Com hora, conta a hora (em hora local); sem hora, o fim desse dia.
 * Comunicados sem data de evento nunca ficam "passados" por esta regra.
 */
export function isNoticeEventPast(ev: NoticeEvent | undefined, now: Date): boolean {
  if (!ev) return false
  const [y, m, d] = ev.date.split('-').map(Number)
  const [hh, mm] = ev.time ? ev.time.split(':').map(Number) : [23, 59]
  return new Date(y, m - 1, d, hh, mm).getTime() < now.getTime()
}
