import { describe, expect, it } from 'vitest'
import { relinkEventNotices, unlinkEventNotices } from '../../src/utils/eventNoticeLinks'
import type { AppNotification } from '../../src/types'

const notice = (id: string, related_event_id?: string): AppNotification => ({
  id,
  title: 't',
  message: 'm',
  type: 'general',
  related_event_id,
  created_by_name: 'Admin',
  created_at: '2026-12-11T10:00:00Z',
  read_by: [],
})

describe('ligação dos comunicados ao evento', () => {
  it('apagar o evento tira a ligação só aos comunicados dele', () => {
    const out = unlinkEventNotices([notice('a', 'e1'), notice('b', 'e2'), notice('c')], 'e1')
    expect(out.map((n) => n.related_event_id)).toEqual([undefined, 'e2', undefined])
  })

  it('se apagar falhar, a ligação volta sem desfazer o que mudou entretanto', () => {
    const before = [notice('a', 'e1'), notice('b', 'e2')]
    const linked = before.filter((n) => n.related_event_id === 'e1').map((n) => n.id)
    let list = unlinkEventNotices(before, 'e1')
    list = list.map((n) => (n.id === 'a' ? { ...n, read_by: ['u1'] } : n)) // lido entretanto
    const back = relinkEventNotices(list, 'e1', linked)
    expect(back.find((n) => n.id === 'a')).toMatchObject({ related_event_id: 'e1', read_by: ['u1'] })
    expect(back.find((n) => n.id === 'b')?.related_event_id).toBe('e2')
  })

  it('comunicado removido entretanto não volta', () => {
    expect(relinkEventNotices([notice('b')], 'e1', ['a'])).toEqual([notice('b')])
  })
})
