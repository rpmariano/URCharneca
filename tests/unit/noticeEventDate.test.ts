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

describe('noticeRelatedEvent (botão para abrir o treino ou evento)', () => {
  const events = [
    { id: 'e1', title: 'Treino Longo de Domingo', date: '2026-12-13', time: '09:00' },
    { id: 'e2', title: 'Treino Longo de Domingo', date: '2026-12-20', time: '09:00' },
    { id: 'e3', title: 'Jantar de Natal', date: '2026-12-19', time: '20:00' },
  ]
  it('pela ligação gravada', async () => {
    const { noticeRelatedEvent } = await import('../../src/utils/noticeEventDate')
    expect(noticeRelatedEvent({ title: 'x', message: '', related_event_id: 'e3' }, events)?.id).toBe('e3')
  })
  it('comunicado antigo sem ligação: pelo título e pela data', async () => {
    const { noticeRelatedEvent } = await import('../../src/utils/noticeEventDate')
    const n = { title: 'Novo treino: Treino Longo de Domingo', message: '2026-12-20 às 09:00 — Quinta da Marinha.' }
    expect(noticeRelatedEvent(n, events)?.id).toBe('e2')
    expect(noticeRelatedEvent({ title: 'Evento: Jantar de Natal', message: '2026-12-19 às 20:00 — Sede.' }, events)?.id).toBe('e3')
  })
  it('sem correspondência: nenhum botão', async () => {
    const { noticeRelatedEvent } = await import('../../src/utils/noticeEventDate')
    expect(noticeRelatedEvent({ title: 'Aviso geral', message: '2026-12-13 às 09:00' }, events)).toBeUndefined()
    expect(noticeRelatedEvent({ title: 'Novo treino: Outro', message: '2026-12-13 às 09:00' }, events)).toBeUndefined()
  })
  it('data do evento ligado tem prioridade', async () => {
    const { noticeEventDate } = await import('../../src/utils/noticeEventDate')
    expect(noticeEventDate({ message: '', related_event_id: 'e3' }, [], events)).toEqual({ date: '2026-12-19', time: '20:00' })
  })
})

describe('isNoticeEventPast (comunicados de eventos passados saem do Explorar)', () => {
  it('treino de 3.ª feira 15/12 às 18:00: ainda não passou às 17:59, passou às 18:01', async () => {
    const { isNoticeEventPast } = await import('../../src/utils/noticeEventDate')
    const ev = { date: '2026-12-15', time: '18:00' }
    expect(isNoticeEventPast(ev, new Date(2026, 11, 15, 17, 59))).toBe(false)
    expect(isNoticeEventPast(ev, new Date(2026, 11, 15, 18, 1))).toBe(true)
  })
  it('sem hora conta o dia todo; sem data de evento nunca passa', async () => {
    const { isNoticeEventPast } = await import('../../src/utils/noticeEventDate')
    expect(isNoticeEventPast({ date: '2026-12-15' }, new Date(2026, 11, 15, 22, 0))).toBe(false)
    expect(isNoticeEventPast({ date: '2026-12-15' }, new Date(2026, 11, 16, 0, 1))).toBe(true)
    expect(isNoticeEventPast(undefined, new Date(2030, 0, 1))).toBe(false)
  })
})
