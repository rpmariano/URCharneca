import { normalizeSearch } from './stageSearch'

/** Elemento da equipa como aparece na página Equipa (vem da função `team_directory` ou, em demonstração, dos dados locais). */
export interface TeamMember {
  kind: 'adult' | 'child'
  id: string
  name: string
  nickname?: string | null
  escalao?: string | null
  phone?: string | null
  dorsal_trofeu?: string | null
  dorsais_trofeu?: Record<string, string> | null
  photo_url?: string | null
  /** Crianças: nomes dos responsáveis. */
  guardians?: string[] | null
}

/** Dorsal do Troféu na época indicada (ou o último conhecido). */
export function memberDorsal(m: Pick<TeamMember, 'dorsal_trofeu' | 'dorsais_trofeu'>, season: string): string {
  return (m.dorsais_trofeu?.[season] || m.dorsal_trofeu || '').trim()
}

/** Alcunha a mostrar ao lado do nome; vazia quando só repete uma parte dele ("Ana" em "Ana Ferreira"). */
export function extraNickname(m: Pick<TeamMember, 'name' | 'nickname'>): string {
  const nick = (m.nickname ?? '').trim()
  const words = normalizeSearch(m.name).split(/\s+/)
  return normalizeSearch(nick).split(/\s+/).every((w) => words.includes(w)) ? '' : nick
}

const digitsOf = (s: string) => s.replace(/\D/g, '')

/**
 * Pesquisa por nome, alcunha, escalão ou dorsal. Um número (com ou sem "#") procura no dorsal da época e nos
 * dorsais de épocas anteriores, a começar pelo início (escrever "11" encontra o 1129).
 */
export function matchesMember(m: TeamMember, query: string, season: string): boolean {
  const q = query.trim()
  if (!q) return true
  const qDigits = q.replace(/^#/, '')
  if (/^\d+$/.test(qDigits)) {
    const dorsals = [memberDorsal(m, season), ...Object.values(m.dorsais_trofeu ?? {})].map(digitsOf).filter(Boolean)
    return dorsals.some((d) => d.startsWith(qDigits))
  }
  const nq = normalizeSearch(q)
  return [m.name, m.nickname ?? '', m.escalao ?? ''].some((v) => normalizeSearch(v).includes(nq))
}

/** Número de telefone para ligações (`tel:`): só dígitos e o "+" inicial. */
export function telHref(phone: string): string {
  const t = phone.trim()
  return `tel:${t.startsWith('+') ? '+' : ''}${digitsOf(t)}`
}
