/** Dorsais do Troféu por época, da mais recente para a mais antiga ("2026/2027" passa a "2026/27"). */
export function dorsalsBySeason(dorsais?: Record<string, string>): Array<{ season: string; dorsal: string }> {
  return Object.entries(dorsais || {})
    .filter(([, d]) => Boolean(d))
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([s, d]) => ({ season: s.replace(/^(\d{4})\/\d{2}(\d{2})$/, '$1/$2'), dorsal: `#${d}` }))
}
