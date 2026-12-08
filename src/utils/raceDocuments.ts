import type { RaceDocument, RaceDocumentType } from '../types'

/** Tipos em que o site publica um documento por prova e que antes se registavam à mão. */
const SINGLE_TYPES: ReadonlySet<RaceDocumentType> = new Set(['regulamento_prova', 'croqui'])

const TYPE_LABEL: Partial<Record<RaceDocumentType, string>> = {
  regulamento_prova: 'Regulamento da prova',
  croqui: 'Croqui do percurso',
}

/** Títulos genéricos que o site do Troféu põe nos PDFs. */
const GENERIC_TITLES = new Set(['regulamento', 'regulamento da prova', 'croqui', 'croquis', 'croqui do percurso', 'percurso'])

const isGeneric = (d: RaceDocument) => GENERIC_TITLES.has(d.title.trim().toLowerCase())
/** Entradas antigas: apontam para a página da competição, não para o documento. */
const isCompetitionPage = (d: RaceDocument) => /\/Competicoes\/\d+\/?$/i.test(d.url.trim())

/**
 * Documentos a mostrar numa prova. No regulamento da prova e no croqui:
 * - saem as entradas antigas que só apontam para a página da competição, quando já há o documento a sério;
 * - entre títulos genéricos ("Croquis", "Regulamento") fica só o mais recente.
 * Documentos com título próprio (ex.: "Croqui Sub 12", "Adenda ao regulamento") ficam sempre.
 * Os títulos genéricos ganham um nome claro. A ordem original mantém-se.
 */
export function visibleRaceDocuments(docs: readonly RaceDocument[] | null | undefined): RaceDocument[] {
  if (!docs?.length) return []
  const hasRealDoc = new Set<RaceDocumentType>()
  for (const d of docs) if (SINGLE_TYPES.has(d.type) && !isCompetitionPage(d)) hasRealDoc.add(d.type)

  const latestGeneric = new Map<RaceDocumentType, RaceDocument>()
  for (const d of docs) {
    if (!SINGLE_TYPES.has(d.type) || !isGeneric(d)) continue
    if (isCompetitionPage(d) && hasRealDoc.has(d.type)) continue
    const cur = latestGeneric.get(d.type)
    if (!cur || d.detected_at > cur.detected_at) latestGeneric.set(d.type, d)
  }

  return docs
    .filter((d) => {
      if (!SINGLE_TYPES.has(d.type)) return true
      if (isCompetitionPage(d) && hasRealDoc.has(d.type)) return false
      return !isGeneric(d) || latestGeneric.get(d.type) === d
    })
    .map((d) => {
      const label = TYPE_LABEL[d.type]
      return label && isGeneric(d) && d.title !== label ? { ...d, title: label } : d
    })
}
