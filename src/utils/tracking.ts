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
  const raw = match[0].replace(/[.,;:!?)\]]+$/, '')
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    return { ok: false, message: 'Esta ligação não parece válida. Copia-a outra vez da app de partilha.' }
  }
  if (parsed.protocol !== 'https:') return { ok: false, message: 'A ligação tem de começar por https://' }
  if (!parsed.hostname.includes('.')) return { ok: false, message: 'Esta ligação não parece válida. Copia-a outra vez da app de partilha.' }
  if (raw.length > TRACKING_URL_MAX) return { ok: false, message: 'A ligação é demasiado longa.' }
  return { ok: true, url: raw }
}

const SERVICES: Array<[RegExp, string]> = [
  [/(^|\.)garmin\.com$/, 'Garmin LiveTrack'],
  [/(^|\.)strava\.com$|(^|\.)strava\.app\.link$/, 'Strava'],
  [/(^|\.)google\.[a-z.]+$|(^|\.)goo\.gl$|(^|\.)maps\.app\.goo\.gl$/, 'Google Maps'],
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
