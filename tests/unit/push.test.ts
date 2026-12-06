import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// O supabaseClient lê import.meta.env; aqui não é preciso (modo node, sem rede)
vi.mock('../../src/lib/supabaseClient', () => ({ isSupabaseConfigured: false, supabase: {} }))

import { isPromptSnoozed, pushState, snoozePrompt } from '../../src/lib/push'
import { commsPushed } from '../../supabase/functions/send-push/rules'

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
})

describe('quais comunicados geram alerta', () => {
  it('comunicados escritos para a equipa', () => {
    expect(commsPushed('general', null)).toBe(true)
    expect(commsPushed('deadline', 'race-1')).toBe(true)
    expect(commsPushed('transport', 'race-1')).toBe(true)
    expect(commsPushed(null, null)).toBe(true)
  })
  it('não repete o alerta da prova nova', () => {
    expect(commsPushed('race_open', 'race-1')).toBe(false)
    expect(commsPushed('individual_share', 'race-1')).toBe(false)
    expect(commsPushed('race_open', null)).toBe(true)
  })
  it('dorsais e avisos automáticos do Troféu não vão para toda a equipa', () => {
    expect(commsPushed('bibs_ready', 'race-1')).toBe(false)
    expect(commsPushed('athlete_detected', null)).toBe(false)
    expect(commsPushed('trofeu_sync', null)).toBe(false)
    expect(commsPushed('new_document', 'race-1')).toBe(false)
  })
})
