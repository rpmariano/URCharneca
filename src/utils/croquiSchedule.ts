import type { RaceDocument } from '../types'
import { getDaysFromReference } from './formatters'

/** Partida lida do croqui: hora, metros e escalões (texto do croqui, ex.: "SUB 20 M, SENIORES M, M35"). */
export interface CroquiStart {
  time: string
  meters: number
  escaloes: string
}

/** "6,2 km"; abaixo de 3 km em metros ("2030 m"), como no croqui (os escalões jovens contam ao metro). */
export function formatMeters(m: number): string {
  if (m < 3000) return `${m} m`
  return `${String(Math.round(m / 100) / 10).replace('.', ',')} km`
}

/** Escalões do croqui em texto legível: "SUB 20 M, SENIORES F" -> "Sub-20 M, Seniores F". */
export function tidyEscaloes(raw: string | null | undefined): string {
  return (raw ?? '')
    .split(',')
    .map((p) =>
      p
        .trim()
        .replace(/\bSUB\s*-?\s*(\d{2})\b/gi, 'Sub-$1')
        .replace(/\bSENIORES\b/gi, 'Seniores')
        .replace(/\bVETERANOS\b/gi, 'Veteranos')
        .replace(/\s+/g, ' ')
    )
    .filter(Boolean)
    .join(', ')
}

export interface CourseMap {
  url: string
  times: string[]
}

/** Horário da prova por partida, por ordem de hora, com o mapa do percurso dessa partida (se houver). */
export function croquiSchedule(
  starts: CroquiStart[] | null | undefined,
  maps?: CourseMap[] | null
): { time: string; distance: string; escaloes: string; map?: string }[] {
  return [...(starts ?? [])]
    .filter((s) => s && s.time && s.meters > 0)
    .sort((a, b) => a.time.localeCompare(b.time))
    .map((s) => ({
      time: s.time,
      distance: formatMeters(s.meters),
      escaloes: tidyEscaloes(s.escaloes),
      map: maps?.find((m) => m.times?.includes(s.time))?.url,
    }))
}

/** Mapas que não ficaram ligados a nenhuma partida (mostram-se à parte, para não se perderem). */
export function unmatchedMaps(starts: CroquiStart[] | null | undefined, maps?: CourseMap[] | null): CourseMap[] {
  const times = new Set((starts ?? []).map((s) => s.time))
  return (maps ?? []).filter((m) => !m.times?.some((t) => times.has(t)))
}

/** Dias em que um documento novo mostra a etiqueta "Novo". */
export const DOC_NEW_DAYS = 5

/** "Novo" nos 5 dias depois de o documento ter sido encontrado (dias 0 a 4); ao 5.º dia deixa de o ser. */
export function isDocNew(doc: Pick<RaceDocument, 'is_new' | 'detected_at'>, today: string): boolean {
  if (!doc.is_new || !doc.detected_at) return false
  const day = doc.detected_at.slice(0, 10)
  return getDaysFromReference(day, today) > -DOC_NEW_DAYS
}
