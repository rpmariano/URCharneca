import { getDaysFromReference } from './dates'

/**
 * Ligações de acompanhamento em direto (Strava Beacon, Garmin LiveTrack, partilha de localização do Google Maps...).
 * A localização em direto do WhatsApp não serve: é partilhada dentro de uma conversa e não gera ligação.
 * O atleta cola o texto que a app de partilha lhe dá; aqui extrai-se a ligação e valida-se.
 * Só https: nunca se guarda nem se abre outro esquema (javascript:, data:, http).
 */
export const TRACKING_URL_MAX = 500

export type TrackingParse = { ok: true; url: string } | { ok: false; message: string }

/** Extrai e valida a ligação. Texto vazio é válido e devolve '' (apagar a ligação). */
export function parseTrackingUrl(input: string): TrackingParse {
  const text = input.trim()
  if (!text) return { ok: true, url: '' }
  // As apps partilham frases como "Segue a minha corrida: https://..." — fica só a ligação
  const match = text.match(/https?:\/\/[^\s<>"']+/i)
  if (!match) return { ok: false, message: 'Cola a ligação completa, a começar por https://' }
  // Pontuação da frase colada à ligação; ")" e "]" só saem se não tiverem par dentro da ligação
  let raw = match[0].replace(/[.,;:!?]+$/, '')
  while (/[)\]]$/.test(raw)) {
    const close = raw[raw.length - 1]
    const open = close === ')' ? '(' : '['
    if (raw.split(open).length > raw.split(close).length - 1) break
    raw = raw.slice(0, -1).replace(/[.,;:!?]+$/, '')
  }
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    return { ok: false, message: 'Esta ligação não parece válida. Copia-a outra vez da app de partilha.' }
  }
  if (parsed.protocol !== 'https:') return { ok: false, message: 'A ligação tem de começar por https://' }
  if (!parsed.hostname.includes('.')) return { ok: false, message: 'Esta ligação não parece válida. Copia-a outra vez da app de partilha.' }
  if (parsed.username || parsed.password) return { ok: false, message: 'Esta ligação não parece válida. Copia-a outra vez da app de partilha.' }
  // href normalizado: esquema em minúsculas e caracteres especiais codificados, como a base de dados exige
  const url = parsed.href
  if (url.length > TRACKING_URL_MAX) return { ok: false, message: 'A ligação é demasiado longa.' }
  if (!/^https:\/\/\S+$/.test(url)) return { ok: false, message: 'Esta ligação não parece válida. Copia-a outra vez da app de partilha.' }
  return { ok: true, url }
}

const SERVICES: Array<[RegExp, string]> = [
  [/(^|\.)garmin\.com$/, 'Garmin LiveTrack'],
  [/(^|\.)strava\.com$|(^|\.)strava\.app\.link$/, 'Strava'],
  [/(^|\.)google\.(com|[a-z]{2}|com?\.[a-z]{2})$|(^|\.)goo\.gl$/, 'Google Maps'],
  [/(^|\.)suunto\.com$/, 'Suunto'],
  [/(^|\.)polar\.com$/, 'Polar'],
  [/(^|\.)coros\.com$/, 'COROS'],
  [/(^|\.)icloud\.com$|(^|\.)apple\.com$/, 'Apple'],
  [/(^|\.)glympse\.com$/, 'Glympse'],
]

/** Nome do serviço para mostrar ao lado da ligação; para serviços desconhecidos, o domínio. */
export function trackingServiceName(url: string): string {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, '')
    return SERVICES.find(([re]) => re.test(host))?.[1] ?? host
  } catch {
    return 'Ligação'
  }
}

/**
 * Quem pode alterar a ligação de uma inscrição. É a mesma regra da base de dados (política regs_update):
 * - o administrador;
 * - quem fez a inscrição (`athlete_id`);
 * - na inscrição de um menor: o próprio menor com conta e qualquer um dos seus responsáveis,
 *   mesmo que tenha sido o outro responsável a inscrevê-lo, ou o próprio jovem
 *   (aí athlete_id é o jovem e dependent_id fica nulo).
 * `childGuardianIds` são os `associated_adult_ids` do jovem `dependent_id ?? athlete_id`
 * (vazio se a inscrição não for de um menor).
 */
export function canEditRegistrationTracking(
  reg: { athlete_id: string; dependent_id?: string | null },
  userId: string,
  isAdmin: boolean,
  childGuardianIds: readonly string[] = [],
): boolean {
  if (isAdmin || reg.athlete_id === userId) return true
  return reg.dependent_id === userId || childGuardianIds.includes(userId)
}

/** A ligação em direto cria-se no dia da prova: o botão só aparece de véspera, em vez de semanas antes. */
export const canStartTracking = (raceDate: string, today: string): boolean => {
  const days = getDaysFromReference(raceDate, today)
  return days === 0 || days === 1
}
