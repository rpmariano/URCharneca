import type { AppNotification } from '../types'

/** Ao apagar um evento: os comunicados deixam de apontar para ele (na base de dados, on delete set null). */
export function unlinkEventNotices(list: AppNotification[], eventId: string): AppNotification[] {
  return list.map((n) => (n.related_event_id === eventId ? { ...n, related_event_id: undefined } : n))
}

/**
 * Se apagar o evento falhar no servidor: devolve a ligação aos comunicados que a tinham. Só repõe o
 * `related_event_id`, para não desfazer o que mudou entretanto (ex.: lidos). Comunicados já removidos não voltam.
 */
export function relinkEventNotices(list: AppNotification[], eventId: string, linkedIds: readonly string[]): AppNotification[] {
  const ids = new Set(linkedIds)
  return list.map((n) => (ids.has(n.id) && !n.related_event_id ? { ...n, related_event_id: eventId } : n))
}
