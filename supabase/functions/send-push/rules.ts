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

const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
// Só o formato que a app escreve: a data, a hora e um travessão (ou mais nada). O que se escreve à mão não se altera
const LEADING_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:\s+às\s+(\d{1,2}:\d{2})(?::\d{2})?)?(?:\s+—(?:\s+|$)|$)/

/**
 * Texto do comunicado no alerta. Os de treinos e eventos começam pela data técnica ("2026-12-25 às 18:00 — Quinta…"),
 * de que a app precisa; no telemóvel lê-se como na app: "Sex, 25 Dez às 18:00. Quinta…". Um travessão a meio da
 * frase passa a vírgula; no início de uma linha é uma lista e fica.
 */
export function noticeText(message: string | null | undefined): string {
  let text = (message ?? '').trim()
  const m = text.match(LEADING_DATE)
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
    const day = new Date(Date.UTC(y, mo - 1, d))
    // Uma data impossível fica como foi escrita
    if (day.getUTCFullYear() === y && day.getUTCMonth() === mo - 1 && day.getUTCDate() === d) {
      const when = `${WEEKDAYS[day.getUTCDay()]}, ${d} ${MONTHS[mo - 1]}${m[4] ? ` às ${m[4]}` : ''}`
      const rest = text.slice(m[0].length).trim()
      text = rest ? `${when}. ${rest}` : `${when}.`
    }
  }
  return text.replace(/(\S)[^\S\r\n]+—[^\S\r\n]+/g, '$1, ')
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
