/** Estado de acesso de uma pessoa para a lista de atletas do Gerir: entrou na app, quando, e se tem alertas. */
export interface AccessPerson {
  id: string
  auth_user_id?: string | null
  login_authorized?: boolean
  role?: string
}

export type AccessKind = 'entered' | 'authorized' | 'blocked'

export interface AccessStatus {
  kind: AccessKind
  /** ISO do último acesso conhecido (login ou sessão renovada); null se nunca entrou ou se não se sabe. */
  lastAccess: string | null
  alerts: boolean
}

export function accessStatus(
  p: AccessPerson,
  lastAccessById: Record<string, string | null>,
  alertIds: ReadonlySet<string>
): AccessStatus {
  const lastAccess = lastAccessById[p.id] ?? null
  const entered = Boolean(p.auth_user_id) || p.id in lastAccessById
  const kind: AccessKind = entered ? 'entered' : p.login_authorized || p.role === 'admin' ? 'authorized' : 'blocked'
  return { kind, lastAccess, alerts: entered && alertIds.has(p.id) }
}

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** "hoje", "ontem", "há 3 dias", "12 nov" ou "12 nov 2025" (ano só se não for o atual). */
export function formatLastAccess(iso: string | null, now: Date = new Date()): string {
  if (!iso) return '–'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '–'
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000)
  if (days <= 0) return 'hoje'
  if (days === 1) return 'ontem'
  if (days < 7) return `há ${days} dias`
  const month = d.toLocaleDateString('pt-PT', { month: 'short' }).replace('.', '')
  return d.getFullYear() === now.getFullYear() ? `${d.getDate()} ${month}` : `${d.getDate()} ${month} ${d.getFullYear()}`
}

/** Texto curto de acesso (lista, CSV): "Último acesso hoje", "Nunca entrou", "Sem login". */
export function accessLabel(s: AccessStatus, now: Date = new Date()): string {
  if (s.kind === 'entered') return s.lastAccess ? `Último acesso ${formatLastAccess(s.lastAccess, now)}` : 'Já entrou'
  return s.kind === 'authorized' ? 'Nunca entrou' : 'Sem login'
}
