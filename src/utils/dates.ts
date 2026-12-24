/** Data de hoje no formato YYYY-MM-DD (hora local). */
export const todayISO = (): string => {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Época do Troféu de uma data: de agosto a julho (ex.: 2026-11-22 → 2026/2027). */
export const seasonOf = (date: string): string => {
  const y = Number(date.slice(0, 4))
  const start = Number(date.slice(5, 7)) >= 8 ? y : y - 1
  return `${start}/${start + 1}`
}

/** Dias entre duas datas (negativo se a primeira já passou). */
export function getDaysFromReference(dateStr: string, refDate = todayISO()): number {
  const [y1, m1, d1] = dateStr.split('-').map(Number)
  const [y2, m2, d2] = refDate.split('-').map(Number)
  const t1 = new Date(y1, m1 - 1, d1).getTime()
  const t2 = new Date(y2, m2 - 1, d2).getTime()
  return Math.round((t1 - t2) / (1000 * 60 * 60 * 24))
}
