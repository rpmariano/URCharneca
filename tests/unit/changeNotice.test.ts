import { describe, expect, it } from 'vitest'
import { cancelNotice, eventChangeNotice, raceChangeNotice } from '../../src/utils/changeNotice'
import { formatNoticeEvent, isNoticeEventPast, noticeEventDate, withoutLeadingDate } from '../../src/utils/noticeEventDate'

const today = new Date(2026, 11, 22, 20, 0)
const e = { title: 'Treino longo', date: '2026-12-27', time: '09:00', location: 'Quinta da Marinha' }
const r = { title: 'Corta-Mato', date: '2027-01-10', start_time: '09:30', location: 'Abóboda', van_available: true, van_departure_time: '08:15', van_departure_location: 'Sede' }

describe('avisar a equipa de uma alteração', () => {
  it('diz o antes e o depois só do que mudou', () => {
    expect(eventChangeNotice(e, { ...e, time: '10:00' }, today)).toEqual({ title: 'Alteração: Treino longo', message: 'Hora: era 09:00, passa a 10:00.' })
    expect(eventChangeNotice(e, { ...e, date: '2026-12-28', location: 'Guincho' }, today)?.message).toBe(
      'Dia: era Dom, 27 Dez, passa a Seg, 28 Dez. Local: era Quinta da Marinha, passa a Guincho.'
    )
  })
  it('não propõe aviso sem mudar dia, hora ou local (segundos não contam), nem para o que já passou', () => {
    expect(eventChangeNotice(e, { ...e, title: 'Outro nome' }, today)).toBeNull()
    expect(eventChangeNotice({ ...e, time: '09:00:00' }, e, today)).toBeNull()
    expect(eventChangeNotice({ ...e, date: '2026-12-01' }, { ...e, date: '2026-12-02' }, today)).toBeNull()
  })
  it('provas: partida, encontro e saída da carrinha', () => {
    expect(raceChangeNotice(r, { ...r, van_departure_time: '08:00' }, today)?.message).toBe('Saída da carrinha: era 08:15, passa a 08:00.')
    expect(raceChangeNotice(r, { ...r, meeting_time: '09:00' }, today)?.message).toBe('Hora de encontro: era por definir, passa a 09:00.')
    expect(raceChangeNotice(r, { ...r, van_available: false, van_departure_time: undefined }, today)?.message).toBe('Já não há carrinha do clube.')
    expect(raceChangeNotice({ ...r, van_available: false }, r, today)?.message).toBe('Passa a haver carrinha do clube: sai às 08:15, Sede.')
    expect(raceChangeNotice(r, { ...r, start_time: '09:30:00' }, today)).toBeNull()
  })
  it('cancelamento: mostra a data do evento em evidência e sai do Explorar depois de passar', () => {
    const n = cancelNotice(e, today)!
    expect(n.title).toBe('Cancelado: Treino longo')
    const ev = noticeEventDate({ message: n.message }, [])
    expect(formatNoticeEvent(ev!)).toBe('Dom, 27 Dez às 09:00')
    expect(withoutLeadingDate(n.message)).toBe('Quinta da Marinha. Já não se realiza.')
    expect(isNoticeEventPast(ev, new Date(2026, 11, 27, 9, 1))).toBe(true)
    expect(cancelNotice({ ...e, date: '2026-12-01' }, today)).toBeNull()
    // apagar às 20:00 o treino das 08:00 do próprio dia não avisa ninguém
    expect(cancelNotice({ ...e, date: '2026-12-22', time: '08:00' }, today)).toBeNull()
    expect(cancelNotice({ ...e, date: '2026-12-22', time: '21:00' }, today)).not.toBeNull()
  })
})
