import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// O supabaseClient lê import.meta.env; aqui não é preciso (modo node, sem rede)
vi.mock('../../src/lib/supabaseClient', () => ({ isSupabaseConfigured: false, supabase: {} }))

import { canRemind, isPromptSnoozed, promptCount, pushState, snoozePrompt } from '../../src/lib/push'

function stubBrowser(opts: { ua: string; push: boolean; permission?: NotificationPermission; standalone?: boolean }) {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  })
  vi.stubGlobal('navigator', {
    userAgent: opts.ua,
    maxTouchPoints: 5,
    ...(opts.push ? { serviceWorker: {} } : {}),
  })
  const win: Record<string, unknown> = {
    matchMedia: () => ({ matches: Boolean(opts.standalone) }),
    setTimeout,
  }
  if (opts.push) {
    win.PushManager = function PushManager() {}
    win.Notification = { permission: opts.permission ?? 'default' }
    vi.stubGlobal('Notification', { permission: opts.permission ?? 'default' })
  }
  vi.stubGlobal('window', win)
}

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36'

describe('alertas no telemóvel', () => {
  beforeEach(() => vi.useFakeTimers({ now: new Date('2026-12-06T20:00:00Z') }))
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('no iPhone sem a app instalada pede para adicionar ao ecrã principal', () => {
    stubBrowser({ ua: IPHONE, push: false })
    expect(pushState()).toBe('needs-install')
  })

  it('segue a autorização do sistema quando o browser suporta alertas', () => {
    stubBrowser({ ua: ANDROID, push: true, permission: 'default' })
    expect(pushState()).toBe('default')
    stubBrowser({ ua: ANDROID, push: true, permission: 'granted' })
    expect(pushState()).toBe('granted')
    stubBrowser({ ua: ANDROID, push: true, permission: 'denied' })
    expect(pushState()).toBe('denied')
  })

  it('browser de computador sem suporte não é confundido com iPhone', () => {
    stubBrowser({ ua: 'Mozilla/5.0 (X11; Linux x86_64) Firefox/120.0', push: false })
    expect(pushState()).toBe('unsupported')
  })

  it('"Agora não" adia 3 dias, só para essa pessoa', () => {
    stubBrowser({ ua: ANDROID, push: true })
    expect(isPromptSnoozed('ath-1')).toBe(false)
    snoozePrompt('ath-1')
    expect(isPromptSnoozed('ath-1')).toBe(true)
    expect(isPromptSnoozed('ath-2')).toBe(false)
    vi.setSystemTime(new Date('2026-12-09T20:00:01Z'))
    expect(isPromptSnoozed('ath-1')).toBe(false)
  })

  it('no máximo 3 lembretes por pessoa, de 3 em 3 dias, e depois nunca mais', () => {
    stubBrowser({ ua: ANDROID, push: true })
    for (let i = 1; i <= 3; i++) {
      expect(canRemind('ath-1')).toBe(true)
      snoozePrompt('ath-1')
      expect(promptCount('ath-1')).toBe(i)
      expect(canRemind('ath-1')).toBe(false)
      vi.setSystemTime(new Date(Date.now() + 3 * 24 * 60 * 60 * 1000 + 1000))
    }
    // 3 "Agora não": mesmo passados muitos dias, não volta a lembrar
    vi.setSystemTime(new Date('2027-06-01T00:00:00Z'))
    expect(canRemind('ath-1')).toBe(false)
    expect(canRemind('ath-2')).toBe(true)
  })

  it('o adiamento guardado pela versão anterior conta como 1 lembrete', () => {
    stubBrowser({ ua: ANDROID, push: true })
    localStorage.setItem('urc_push_prompt_until:ath-1', String(Date.now() - 1000))
    expect(promptCount('ath-1')).toBe(1)
    expect(canRemind('ath-1')).toBe(true)
  })
})
