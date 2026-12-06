import { describe, expect, it } from 'vitest'
import { noticeUrl, shouldPushRace } from '../../supabase/functions/send-push/rules'

describe('alertas: prova nova e comunicados', () => {
  it('só a prova sugerida por um atleta tem alerta próprio (as do admin já têm o comunicado)', () => {
    expect(shouldPushRace('individual', 'athlete')).toBe(true)
    // jovem com conta própria: não está em profiles
    expect(shouldPushRace('individual', null)).toBe(true)
    expect(shouldPushRace('individual', 'admin')).toBe(false)
    expect(shouldPushRace('equipa', 'admin')).toBe(false)
    expect(shouldPushRace('trofeu_cascais', 'admin')).toBe(false)
  })

  it('o alerta de um comunicado sobre uma prova abre a prova', () => {
    expect(noticeUrl('race-1')).toBe('prova/race-1')
    expect(noticeUrl(null)).toBe('comunicados')
  })
})
