import { describe, expect, it } from 'vitest'
import { canEditRegistrationTracking, parseTrackingUrl, trackingServiceName } from '../../src/utils/tracking'

describe('ligação de acompanhamento em direto', () => {
  it('aceita uma ligação https e tira-a de uma frase partilhada', () => {
    expect(parseTrackingUrl('https://livetrack.garmin.com/session/abc-123/token/XYZ')).toEqual({
      ok: true,
      url: 'https://livetrack.garmin.com/session/abc-123/token/XYZ',
    })
    expect(parseTrackingUrl('Segue a minha corrida em direto: https://strava.app.link/abc123. Até já!')).toEqual({
      ok: true,
      url: 'https://strava.app.link/abc123',
    })
  })

  it('texto vazio apaga a ligação', () => {
    expect(parseTrackingUrl('   ')).toEqual({ ok: true, url: '' })
  })

  it('recusa o que não é https ou não é uma ligação', () => {
    expect(parseTrackingUrl('http://exemplo.pt/x').ok).toBe(false)
    expect(parseTrackingUrl('javascript:alert(1)').ok).toBe(false)
    expect(parseTrackingUrl('data:text/html,<script>').ok).toBe(false)
    expect(parseTrackingUrl('vou a correr').ok).toBe(false)
    expect(parseTrackingUrl('https://localhost').ok).toBe(false)
    expect(parseTrackingUrl('https://exemplo.pt/' + 'a'.repeat(600)).ok).toBe(false)
  })

  it('o resultado cumpre a regra da base de dados (https, sem espaços, até 500)', () => {
    const r = parseTrackingUrl('  ver https://maps.app.goo.gl/AbC?x=1  ')
    expect(r.ok && /^https:\/\/\S+$/.test(r.url) && r.url.length <= 500).toBe(true)
  })

  it('dá nome aos serviços conhecidos e o domínio aos outros', () => {
    expect(trackingServiceName('https://livetrack.garmin.com/session/1')).toBe('Garmin LiveTrack')
    expect(trackingServiceName('https://www.strava.com/beacon/abc')).toBe('Strava')
    expect(trackingServiceName('https://maps.app.goo.gl/AbC')).toBe('Google Maps')
    expect(trackingServiceName('https://outro.exemplo.pt/x')).toBe('outro.exemplo.pt')
  })

  it('normaliza o esquema e recusa credenciais (o que passa cumpre a regra da base de dados)', () => {
    expect(parseTrackingUrl('HTTPS://Exemplo.PT/a')).toEqual({ ok: true, url: 'https://exemplo.pt/a' })
    expect(parseTrackingUrl('https://user:pass@exemplo.pt/a').ok).toBe(false)
    expect(parseTrackingUrl('https://exemplo.pt@evil.pt/a').ok).toBe(false)
    const odd = parseTrackingUrl('https://exemplo.pt/a\u0085b é')
    expect(odd.ok && /^https:\/\/[^\s\u0085]+$/.test(odd.url)).toBe(true)
  })

  it('mantém parênteses que fazem parte da ligação e tira os da frase', () => {
    expect(parseTrackingUrl('https://exemplo.pt/a(b)')).toEqual({ ok: true, url: 'https://exemplo.pt/a(b)' })
    expect(parseTrackingUrl('(ver https://exemplo.pt/a).')).toEqual({ ok: true, url: 'https://exemplo.pt/a' })
  })

  it('não dá o nome Google Maps a domínios parecidos', () => {
    expect(trackingServiceName('https://google.evil.com/x')).toBe('google.evil.com')
    expect(trackingServiceName('https://google.com.evil.pt/x')).toBe('google.com.evil.pt')
    expect(trackingServiceName('https://www.google.pt/maps/x')).toBe('Google Maps')
    expect(trackingServiceName('https://maps.app.goo.gl/AbC')).toBe('Google Maps')
  })

  it('só o administrador e quem fez a inscrição podem alterar a ligação', () => {
    expect(canEditRegistrationTracking({ athlete_id: 'a1' }, 'a1', false)).toBe(true)
    expect(canEditRegistrationTracking({ athlete_id: 'a1' }, 'a2', false)).toBe(false)
    expect(canEditRegistrationTracking({ athlete_id: 'a1' }, 'a2', true)).toBe(true)
    // inscrição de um menor feita pelo responsável a1: o segundo responsável (a2) e o menor (k1) também alteram
    const kidReg = { athlete_id: 'a1', dependent_id: 'k1' }
    expect(canEditRegistrationTracking(kidReg, 'a2', false, ['a1', 'a2'])).toBe(true)
    expect(canEditRegistrationTracking(kidReg, 'k1', false, ['a1', 'a2'])).toBe(true)
    expect(canEditRegistrationTracking(kidReg, 'b1', false, ['a1', 'a2'])).toBe(false)
    // inscrição feita pelo próprio jovem com conta (athlete_id = jovem, sem dependent_id): o responsável altera
    expect(canEditRegistrationTracking({ athlete_id: 'k1', dependent_id: null }, 'a2', false, ['a2'])).toBe(true)
    // inscrição de um adulto: não há jovem, logo a lista de responsáveis vem vazia e a2 não altera
    expect(canEditRegistrationTracking({ athlete_id: 'a1', dependent_id: null }, 'a2', false, [])).toBe(false)
  })
})
