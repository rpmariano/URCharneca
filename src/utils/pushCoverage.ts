/** Quem tem conta na app e ainda não tem alertas ligados (Painel do Gerir). */
export interface CoveragePerson {
  id: string
  name: string
  auth_user_id?: string | null
}

export interface PushCoverage {
  total: number
  withAlerts: number
  missing: Array<{ id: string; name: string }>
}

export function pushCoverage(people: CoveragePerson[], subscribedIds: Iterable<string>): PushCoverage {
  const subscribed = new Set(subscribedIds)
  // Só conta quem já entrou na app: sem conta não há telemóvel onde ligar os alertas
  const withAccount = people.filter((p) => Boolean(p.auth_user_id))
  const missing = withAccount
    .filter((p) => !subscribed.has(p.id))
    .map((p) => ({ id: p.id, name: p.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt'))
  return { total: withAccount.length, withAlerts: withAccount.length - missing.length, missing }
}
