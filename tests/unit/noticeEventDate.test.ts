import { describe, expect, it } from 'vitest'
import { formatNoticeEvent, noticeEventDate, withoutLeadingDate } from '../../src/utils/noticeEventDate'

describe('noticeEventDate', () => {
  it('comunicado de treino publicado a 11/12 para dia 13: devolve a data do treino', () => {
    const n = { message: '2026-12-13 às 09:00 — Quinta da Marinha, Cascais.' }
    expect(noticeEventDate(n, [])).toEqual({ date: '2026-12-13', time: '09:00' })
  })

  it('prova associada tem prioridade', () => {
    const n = { message: 'Inscrições abertas', related_race_id: 'r1' }
    expect(noticeEventDate(n, [{ id: 'r1', date: '2027-01-10', start_time: '09:30:00' }])).toEqual({ date: '2027-01-10', time: '09:30' })
  })

  it('sem data no início nem prova: undefined', () => {
    expect(noticeEventDate({ message: 'Treino cancelado por causa da chuva' }, [])).toBeUndefined()
    expect(noticeEventDate({ message: '2026-02-31 às 09:00' }, [])).toBeUndefined()
  })
})

describe('mensagem sem a data repetida', () => {
  it('formata a data e tira-a do início da mensagem', () => {
    expect(formatNoticeEvent({ date: '2026-12-13', time: '09:00' })).toBe('Dom, 13 Dez às 09:00')
    expect(withoutLeadingDate('2026-12-13 às 09:00 — Quinta da Marinha, Cascais.')).toBe('Quinta da Marinha, Cascais.')
    expect(withoutLeadingDate('Sem data aqui')).toBe('Sem data aqui')
  })

  it('não apanha números colados nem horas incompletas', () => {
    expect(noticeEventDate({ message: '2026-12-130 X' }, [])).toBeUndefined()
    expect(noticeEventDate({ message: '2026-12-13 às 09:00:00 — X' }, [])).toEqual({ date: '2026-12-13', time: '09:00' })
    expect(withoutLeadingDate('2026-12-13 às 09:00:00 — X')).toBe('X')
    expect(withoutLeadingDate('2026-12-13 às  — Quinta.')).toBe('Quinta.')
  })
})
