/**
 * Percursos de uma prova do Troféu e o que deles se calcula para cada atleta: lugar na geral
 * (entre todos os que correram a mesma distância, de todos os clubes) e média por km.
 *
 * Regra das provas (confirmada nos tempos de todas as etapas sincronizadas): o percurso longo é dos
 * homens Seniores, Sub-20, Sub-23 e M35 a M55; o curto é de todas as mulheres, dos Sub-18 masculinos
 * e dos M60 em diante. Os jovens Sub-12, Sub-14 e Sub-16 têm cada um o seu percurso
 * (até 2024/25 chamavam-se Benjamins, Infantis e Iniciados).
 * Um escalão que não se reconhece fica sem percurso (sem geral), para nunca misturar percursos.
 */
export type Course = 'long' | 'short' | 'sub16' | 'sub14' | 'sub12'

export function courseOf(escalao: string, gender: 'M' | 'F'): Course | null {
  const e = escalao.trim().toLowerCase()
  if (e.startsWith('sub-12') || e.startsWith('benjamim')) return 'sub12'
  if (e.startsWith('sub-14') || e.startsWith('infantis')) return 'sub14'
  if (e.startsWith('sub-16') || e.startsWith('iniciados')) return 'sub16'
  const adult = /^(seniores|sub-18|sub-20|sub-23)/.test(e) || /^[mf]\d{2}$/.test(e)
  if (!adult) return null
  if (gender === 'F' || e.startsWith('f')) return 'short'
  if (e.startsWith('sub-18')) return 'short'
  const vet = /^m(\d{2})$/.exec(e)
  if (vet) return Number(vet[1]) >= 60 ? 'short' : 'long'
  return 'long' // Seniores, Sub-20, Sub-23
}

/** "13:31", "1:02:33", "01:13:07" → segundos; null se não for um tempo. */
export function parseRaceTime(t: string | undefined | null): number | null {
  if (!t) return null
  const parts = t.trim().split(':')
  if (parts.length < 2 || parts.length > 3 || parts.some((p) => !/^\d{1,2}$/.test(p))) return null
  const n = parts.map(Number)
  const s = n.length === 3 ? n[0] * 3600 + n[1] * 60 + n[2] : n[0] * 60 + n[1]
  return s > 0 ? s : null
}

const toKm = (num: string, unit: string) => {
  const v = Number(num.replace(',', '.'))
  if (!Number.isFinite(v) || v <= 0) return null
  return unit.toLowerCase() === 'm' ? v / 1000 : v
}

/**
 * Distância de cada percurso a partir dos textos da prova:
 * distances ["6,2 km às 09:30", "3,3 km às 10:20"] (maior = longo) e
 * children ["Sub-16: 2400 m", "Sub-14: 1200 m", "Sub-12: 650 m"].
 */
export function courseDistances(distances?: string[] | null, children?: string[] | null): Partial<Record<Course, number>> {
  const out: Partial<Record<Course, number>> = {}
  const adult = (distances ?? [])
    .map((d) => /(\d+(?:[.,]\d+)?)\s*(km|m)\b/i.exec(d))
    .map((m) => (m ? toKm(m[1], m[2]) : null))
    .filter((v): v is number => v !== null)
    .sort((a, b) => b - a)
  if (adult.length >= 2) {
    out.long = adult[0]
    out.short = adult[adult.length - 1]
  }
  for (const c of children ?? []) {
    const m = /sub-?(\d{2})\D*?(\d+(?:[.,]\d+)?)\s*(km|m)\b/i.exec(c)
    if (!m) continue
    const km = toKm(m[2], m[3])
    if (km && ['12', '14', '16'].includes(m[1])) out[`sub${m[1]}` as Course] = km
  }
  return out
}

/** 4:12 por km; null sem tempo, sem distância ou com média impossível (tempo mal registado no site). */
export function formatPace(seconds: number | null, km: number | undefined): string | null {
  if (!seconds || !km) return null
  const per = Math.round(seconds / km)
  if (per > 15 * 60) return null
  return `${Math.floor(per / 60)}:${String(per % 60).padStart(2, '0')}`
}

export interface CourseInfo {
  /** Lugar entre todos os que fizeram o mesmo percurso (empates partilham o lugar). */
  overall: number | null
  /** Quantos terminaram esse percurso com tempo. */
  overallOf: number
  km: number | null
  pace: string | null
}

/** Calcula geral e média/km de cada atleta da prova; a chave é o próprio objeto do atleta. */
export function courseInfo<T extends { escalao: string; gender: 'M' | 'F'; time?: string }>(
  athletes: T[],
  distances: Partial<Record<Course, number>>
): Map<T, CourseInfo> {
  const byCourse = new Map<Course, Array<{ a: T; s: number }>>()
  const out = new Map<T, CourseInfo>()
  for (const a of athletes) {
    const c = courseOf(a.escalao, a.gender)
    const s = parseRaceTime(a.time)
    const km = c ? distances[c] ?? null : null
    out.set(a, { overall: null, overallOf: 0, km, pace: formatPace(s, km ?? undefined) })
    if (s === null || c === null) continue
    const list = byCourse.get(c)
    if (list) list.push({ a, s })
    else byCourse.set(c, [{ a, s }])
  }
  for (const list of byCourse.values()) {
    list.sort((x, y) => x.s - y.s)
    let pos = 0
    list.forEach((r, i) => {
      if (i === 0 || r.s !== list[i - 1].s) pos = i + 1
      const info = out.get(r.a)!
      info.overall = pos
      info.overallOf = list.length
    })
  }
  return out
}

/** "6,2 km" */
export const formatKm = (km: number) => `${String(Math.round(km * 10) / 10).replace('.', ',')} km`
