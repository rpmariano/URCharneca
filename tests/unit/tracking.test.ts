import { describe, expect, it } from 'vitest'
import { parseTrackingUrl, trackingServiceName } from '../../src/utils/tracking'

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
})
