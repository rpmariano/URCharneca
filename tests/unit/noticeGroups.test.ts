import { describe, expect, it } from 'vitest'
import { dayGroupLabel, groupNoticesByDate, visibleNotices } from '../../src/utils/noticeGroups'

const TODAY = '2026-12-07'

describe('dayGroupLabel', () => {
  it('hoje, ontem e últimos 7 dias', () => {
    expect(dayGroupLabel('2026-12-07', TODAY)).toBe('Publicados hoje')
    expect(dayGroupLabel('2026-12-06', TODAY)).toBe('Publicados ontem')
    expect(dayGroupLabel('2026-12-01', TODAY)).toBe('Publicados nos últimos 7 dias')
  })
  it('mais antigos agrupam por mês; o ano só aparece se não for o atual', () => {
    expect(dayGroupLabel('2026-11-20', TODAY)).toBe('Publicados em novembro')
    expect(dayGroupLabel('2026-12-02', '2026-12-31')).toBe('Publicados em dezembro')
    expect(dayGroupLabel('2025-12-20', TODAY)).toBe('Publicados em dezembro de 2025')
  })
})

describe('groupNoticesByDate', () => {
  it('fixados no topo e os restantes por data, mais recentes primeiro', () => {
    const n = (id: string, day: string, pinned = false) => ({ id, created_at: `${day}T12:00:00`, pinned })
    const groups = groupNoticesByDate(
      [n('a', '2026-11-10'), n('b', '2026-12-07'), n('c', '2026-12-06'), n('d', '2026-10-01', true), n('e', '2026-12-07'), n('f', '2026-11-25')],
      TODAY
    )
    expect(groups.map((g) => [g.label, g.items.map((i) => i.id)])).toEqual([
      ['Fixados', ['d']],
      ['Publicados hoje', ['b', 'e']],
      ['Publicados ontem', ['c']],
      ['Publicados em novembro', ['f', 'a']],
    ])
  })
  it('lista vazia não tem grupos', () => {
    expect(groupNoticesByDate([], TODAY)).toEqual([])
  })
})

describe('visibleNotices', () => {
  const notices = [
    { id: 'a', read_by: [] as string[] },
    { id: 'b', read_by: ['u1'] },
    { id: 'c', read_by: ['u1'] },
  ]
  it('Todos mostra tudo', () => {
    expect(visibleNotices(notices, 'all', 'u1').map((n) => n.id)).toEqual(['a', 'b', 'c'])
  })
  it('Por ler esconde os lidos', () => {
    expect(visibleNotices(notices, 'unread', 'u1').map((n) => n.id)).toEqual(['a'])
  })
  it('Por ler mantém o comunicado que acabou de ser aberto (marcado como lido)', () => {
    expect(visibleNotices(notices, 'unread', 'u1', new Set(['b'])).map((n) => n.id)).toEqual(['a', 'b'])
  })
})
