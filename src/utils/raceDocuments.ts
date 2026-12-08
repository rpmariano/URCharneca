import type { RaceDocument, RaceDocumentType } from '../types'

/** Tipos de que só faz sentido mostrar a versão mais recente. */
const SINGLE_TYPES: ReadonlySet<RaceDocumentType> = new Set(['regulamento_prova', 'croqui'])

const TYPE_LABEL: Partial<Record<RaceDocumentType, string>> = {
  regulamento_prova: 'Regulamento da prova',
  croqui: 'Croqui do percurso',
}

/** Títulos genéricos que o site do Troféu põe nos PDFs. */
const GENERIC_TITLES = new Set(['regulamento', 'croqui', 'croquis', 'percurso'])

/**
 * Documentos a mostrar numa prova: do regulamento da prova e do croqui fica só o
 * mais recente (as entradas antigas apontavam para a página da competição) e os
 * títulos genéricos ganham um nome claro. Os outros tipos ficam todos, pela ordem original.
 */
export function visibleRaceDocuments(docs: readonly RaceDocument[] | null | undefined): RaceDocument[] {
  if (!docs?.length) return []
  const latest = new Map<RaceDocumentType, RaceDocument>()
  for (const d of docs) {
    if (!SINGLE_TYPES.has(d.type)) continue
    const cur = latest.get(d.type)
    if (!cur || d.detected_at > cur.detected_at) latest.set(d.type, d)
  }
  return docs
    .filter((d) => !SINGLE_TYPES.has(d.type) || latest.get(d.type) === d)
    .map((d) => {
      const label = TYPE_LABEL[d.type]
      return label && GENERIC_TITLES.has(d.title.trim().toLowerCase()) ? { ...d, title: label } : d
    })
}
