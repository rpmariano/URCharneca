import { getDaysFromReference } from './formatters'
import { todayISO } from './dates'

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

/** Dia local (YYYY-MM-DD) de um instante ISO; datas sem hora ficam como estão. */
export function localDay(iso: string): string {
  if (iso.length <= 10) return iso
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Título do grupo de um dia: Hoje, Ontem, Últimos 7 dias, ou o mês (com o ano se não for o de hoje). */
export function dayGroupLabel(day: string, today = todayISO()): string {
  const diff = getDaysFromReference(day, today)
  if (diff >= 0) return 'Hoje'
  if (diff === -1) return 'Ontem'
  if (diff >= -7) return 'Últimos 7 dias'
  const [y, m] = day.split('-').map(Number)
  const month = MESES[m - 1]
  return y === Number(today.slice(0, 4)) ? month[0].toUpperCase() + month.slice(1) : `${month[0].toUpperCase()}${month.slice(1)} de ${y}`
}

export interface NoticeGroup<T> {
  label: string
  items: T[]
}

/**
 * Agrupa comunicados por data (mais recentes primeiro). Os fixados ficam num grupo próprio, no topo.
 */
export function groupNoticesByDate<T extends { created_at: string; pinned?: boolean }>(
  notices: T[],
  today = todayISO()
): NoticeGroup<T>[] {
  const byDate = [...notices].sort((a, b) => b.created_at.localeCompare(a.created_at))
  const groups: NoticeGroup<T>[] = []
  const pinned = byDate.filter((n) => n.pinned)
  if (pinned.length) groups.push({ label: 'Fixados', items: pinned })
  for (const n of byDate) {
    if (n.pinned) continue
    const label = dayGroupLabel(localDay(n.created_at), today)
    const last = groups[groups.length - 1]
    if (last && last.label === label && last.label !== 'Fixados') last.items.push(n)
    else groups.push({ label, items: [n] })
  }
  return groups
}

/**
 * Comunicados a mostrar no filtro escolhido. Em "Por ler", os que o utilizador abriu enquanto está no
 * separador (`keptIds`) continuam na lista, mesmo já lidos, para não desaparecerem debaixo do dedo.
 */
export function visibleNotices<T extends { id: string; read_by: string[] }>(
  notices: T[],
  filter: 'all' | 'unread',
  userId: string,
  keptIds: ReadonlySet<string> = new Set()
): T[] {
  if (filter === 'all') return notices
  return notices.filter((n) => !n.read_by.includes(userId) || keptIds.has(n.id))
}

/** Tipos de comunicado só para administradores (igual a ADMIN_ONLY_NOTICE_TYPES da send-push). */
export const ADMIN_ONLY_NOTICE_TYPES: readonly string[] = ['athlete_detected']
export function isAdminOnlyNotice(type: string | null | undefined): boolean {
  return ADMIN_ONLY_NOTICE_TYPES.includes(type ?? '')
}
