import type { Race } from '../types'

/** De onde vêm os documentos no "Atualizar" do Troféu. */
export type DocsRefresh = { from: 'server' } | { from: 'server'; raceId: string } | { from: 'demo' } | { from: 'none' }

/**
 * Com a base de dados ligada, só a função do servidor: a sincronização local grava fichas e provas inteiras a partir da
 * memória da app, e uma app aberta desde ontem repunha os valores de ontem.
 * O servidor só deixa um atleta procurar documentos de uma prova de cada vez: a próxima etapa.
 */
export function docsRefresh(opts: { admin: boolean; supabase: boolean; races: Pick<Race, 'id' | 'category' | 'date'>[]; today: string }): DocsRefresh {
  if (opts.admin) return opts.supabase ? { from: 'server' } : { from: 'demo' }
  const next = opts.races
    .filter((r) => r.category === 'trofeu_cascais' && r.date >= opts.today)
    .sort((a, b) => a.date.localeCompare(b.date))[0]
  return next ? { from: 'server', raceId: next.id } : { from: 'none' }
}
