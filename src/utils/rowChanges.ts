export type DbRow = Record<string, unknown>

export interface RowChanges {
  /** Linhas que ainda não existiam */
  inserts: DbRow[]
  /** Só as colunas que mudaram em cada linha existente */
  patches: Array<{ key: string; patch: DbRow }>
}

/** A base de dados devolve os objetos com as chaves noutra ordem: a mesma viatura não pode contar como alterada. */
function same(a: unknown, b: unknown): boolean {
  const sorted = (_k: string, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([x], [y]) => (x < y ? -1 : 1))) : v
  return JSON.stringify(a, sorted) === JSON.stringify(b, sorted)
}

/**
 * O que é preciso gravar para passar de `before` (o que está na base de dados) a `after`.
 * Gravar a linha inteira repunha os valores antigos em todas as outras colunas: telefones, horas, contas ligadas.
 * `updated_at` muda sempre, por isso não conta como diferença, mas acompanha uma alteração verdadeira.
 */
export function rowChanges(before: DbRow[], after: DbRow[], key: string): RowChanges {
  const old = new Map(before.map((r) => [String(r[key]), r]))
  const out: RowChanges = { inserts: [], patches: [] }
  for (const row of after) {
    const prev = old.get(String(row[key]))
    if (!prev) {
      out.inserts.push(row)
      continue
    }
    const patch: DbRow = {}
    for (const c of Object.keys(row)) {
      if (c !== key && c !== 'updated_at' && !same(row[c], prev[c])) patch[c] = row[c]
    }
    if (Object.keys(patch).length === 0) continue
    if ('updated_at' in row) patch.updated_at = row.updated_at
    out.patches.push({ key: String(row[key]), patch })
  }
  return out
}

/**
 * Aplica à versão atual só o que foi mudado num formulário aberto com `opened`: enquanto ele esteve aberto, a app pode
 * ter recebido documentos ou presenças novas, que não são para desfazer.
 */
export function rebaseEdit<T extends object>(opened: T, edited: T, current: T): T {
  const out = { ...current }
  for (const k of new Set([...Object.keys(opened), ...Object.keys(edited)]) as Set<keyof T>) {
    if (!same(edited[k], opened[k])) out[k] = edited[k]
  }
  return out
}

/** Colunas do dorsal numa ficha. A época em curso também usa `dorsal_trofeu`; sem nenhum dorsal, volta a pedir revisão. */
export function dorsalPatch(row: DbRow | undefined, season: string, dorsal: string): DbRow {
  const map = { ...((row?.dorsais_trofeu as Record<string, string> | null) ?? {}) }
  if (dorsal) map[season] = dorsal
  else delete map[season]
  return {
    dorsais_trofeu: map,
    ...(season === '2026/2027' ? { dorsal_trofeu: dorsal || null } : {}),
    needs_admin_review: !dorsal && Object.keys(map).length === 0,
  }
}

/** Dorsal de uma pessoa na classificação guardada de uma época; null quando não há nada a mudar. */
export function withDorsal(standings: unknown, personId: string, dorsal: string): DbRow[] | null {
  if (!Array.isArray(standings)) return null
  let changed = false
  const next = (standings as DbRow[]).map((st) => {
    if (st.matched_profile_id !== personId || (st.dorsal ?? '') === dorsal) return st
    changed = true
    const { dorsal: _old, ...rest } = st
    return dorsal ? { ...rest, dorsal } : rest
  })
  return changed ? next : null
}
