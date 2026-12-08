// Regras puras da send-push (sem dependências): testadas em Vitest (tests/unit/pushRules.test.ts).

/**
 * Prova nova: só as sugeridas por atletas têm alerta próprio. As do administrador geram o comunicado
 * "Inscrições abertas" (ou a partilha da prova), que já tem alerta: assim ninguém recebe dois.
 * O jovem com conta própria não está em profiles (creatorRole null) e conta como atleta.
 */
export function shouldPushRace(category: string | null | undefined, creatorRole: string | null | undefined): boolean {
  return category === 'individual' && creatorRole !== 'admin'
}

/** Onde abre o alerta de um comunicado: na prova, se for sobre uma; senão na lista de comunicados. */
export function noticeUrl(relatedRaceId: string | null | undefined): string {
  return relatedRaceId ? `prova/${relatedRaceId}` : 'comunicados'
}

/** Pessoas de uma inscrição que recebem os alertas dela (sem repetidos nem vazios); os responsáveis juntam-se depois. */
export function registrationPeople(reg: { athlete_id: string | null; dependent_id: string | null }): string[] {
  return [...new Set([reg.athlete_id, reg.dependent_id].filter((v): v is string => Boolean(v)))]
}

/** Comunicados só para administradores (ex.: atletas novos detetados no Troféu): não vão à equipa. */
export const ADMIN_ONLY_NOTICE_TYPES: readonly string[] = ['athlete_detected']
export function isAdminOnlyNotice(type: string | null | undefined): boolean {
  return ADMIN_ONLY_NOTICE_TYPES.includes(type ?? '')
}
