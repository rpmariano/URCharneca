import { isSupabaseConfigured, supabase } from './supabaseClient'

/**
 * Alertas no telemóvel (Web Push).
 * O servidor (Edge Function send-push) envia: comunicados novos, provas novas com inscrições abertas
 * e o dorsal pronto no clube. Aqui só se pede autorização e se guarda a subscrição deste dispositivo.
 */
export type PushState = 'unsupported' | 'needs-install' | 'default' | 'granted' | 'denied'

export interface PushResult {
  success: boolean
  message: string
}

export function isIos(): boolean {
  const ua = navigator.userAgent
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1)
}

export function isStandalone(): boolean {
  return window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

export function pushState(): PushState {
  if (typeof window === 'undefined') return 'unsupported'
  const hasApi = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  // No iPhone, os alertas só existem na app instalada no ecrã principal (iOS 16.4 ou mais recente)
  if (!hasApi) return isIos() && !isStandalone() ? 'needs-install' : 'unsupported'
  return Notification.permission === 'granted' ? 'granted' : Notification.permission === 'denied' ? 'denied' : 'default'
}

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = (value + '='.repeat((4 - (value.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(padded)
  const out = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
  return out
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false
  const x = new Uint8Array(a)
  return x.length === b.length && x.every((v, i) => v === b[i])
}

async function serviceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  const timeout = new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 8000))
  return Promise.race([navigator.serviceWorker.ready, timeout])
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await serviceWorker()
  return reg ? reg.pushManager.getSubscription() : null
}

/** Este dispositivo já recebe alertas? */
export async function isSubscribed(): Promise<boolean> {
  if (pushState() !== 'granted') return false
  return Boolean(await currentSubscription())
}

/** Guarda (ou renova) a subscrição deste dispositivo. Só depois de o utilizador ter autorizado. */
export async function subscribeThisDevice(profileId: string): Promise<PushResult> {
  if (!isSupabaseConfigured) return { success: true, message: 'Modo de demonstração: os alertas não são enviados.' }
  const reg = await serviceWorker()
  if (!reg) return { success: false, message: 'O serviço de alertas ainda não está pronto. Tenta daqui a pouco.' }
  const { data: publicKey, error } = await supabase.rpc('get_push_public_key')
  if (error || !publicKey) return { success: false, message: 'Os alertas ainda não estão disponíveis. Tenta mais tarde.' }
  const key = base64UrlToBytes(String(publicKey))

  let sub = await reg.pushManager.getSubscription()
  // Subscrição feita com outra chave (ex.: chaves renovadas no servidor): refaz
  if (sub && !sameKey(sub.options.applicationServerKey, key)) {
    await sub.unsubscribe().catch(() => undefined)
    sub = null
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })

  const json = sub.toJSON()
  const { error: saveError } = await supabase.rpc('save_push_subscription', {
    p_profile_id: profileId,
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys?.p256dh ?? '',
    p_auth: json.keys?.auth ?? '',
  })
  if (saveError) return { success: false, message: 'Não foi possível guardar os alertas. Tenta outra vez.' }
  return { success: true, message: 'Alertas ativos neste dispositivo.' }
}

/** Pede autorização ao sistema (tem de vir de um toque do utilizador) e subscreve. */
export async function enablePush(profileId: string): Promise<PushResult> {
  const state = pushState()
  if (state === 'needs-install') {
    return { success: false, message: 'No iPhone, adiciona primeiro a app ao ecrã principal (Partilhar → Adicionar ao ecrã principal).' }
  }
  if (state === 'unsupported') return { success: false, message: 'Este browser não suporta alertas.' }
  const permission = state === 'granted' ? 'granted' : await Notification.requestPermission()
  if (permission !== 'granted') {
    return { success: false, message: 'Os alertas ficaram bloqueados. Podes ativá-los nas definições do site no browser.' }
  }
  try {
    return await subscribeThisDevice(profileId)
  } catch {
    return { success: false, message: 'Não foi possível ativar os alertas neste dispositivo.' }
  }
}

/** Desliga os alertas só neste dispositivo. */
export async function disablePush(): Promise<PushResult> {
  try {
    const sub = await currentSubscription()
    if (sub) {
      if (isSupabaseConfigured) await supabase.rpc('delete_push_subscription', { p_endpoint: sub.endpoint })
      await sub.unsubscribe()
    }
    return { success: true, message: 'Alertas desligados neste dispositivo.' }
  } catch {
    return { success: false, message: 'Não foi possível desligar os alertas.' }
  }
}

/**
 * Ao terminar sessão: este telemóvel deixa de receber os alertas desta pessoa (ex.: dispositivo partilhado).
 * Não se cancela a autorização: quem entrar a seguir renova a subscrição sem voltar a ser perguntado.
 */
export async function detachThisDevice(): Promise<void> {
  if (!isSupabaseConfigured || pushState() !== 'granted') return
  const work = (async () => {
    // getRegistration não fica à espera de um service worker que ainda não está pronto
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = reg ? await reg.pushManager.getSubscription() : null
    if (sub) await supabase.rpc('delete_push_subscription', { p_endpoint: sub.endpoint })
  })().catch(() => undefined)
  // Terminar sessão nunca espera mais de 2 s por isto; sem rede, a subscrição muda de dono
  // quando alguém voltar a entrar neste telemóvel
  await Promise.race([work, new Promise((resolve) => window.setTimeout(resolve, 2000))])
}

// Lembretes para ligar os alertas, com limite: no máximo 3 por pessoa e dispositivo,
// com pelo menos 3 dias entre eles. O 1.º é o ecrã inteiro; o 2.º e o 3.º, o aviso no Explorar.
// Depois do 3.º "Agora não", a app deixa de perguntar (fica só a linha do Perfil).
export const PROMPT_LIMIT = 3
const SNOOZE_DAYS = 3
const snoozeKey = (profileId: string) => `urc_push_prompt_until:${profileId}`

interface PromptRecord {
  count: number
  until: number
}

function readRecord(profileId: string): PromptRecord {
  try {
    const raw = localStorage.getItem(snoozeKey(profileId))
    if (!raw) return { count: 0, until: 0 }
    // Formato antigo: só a data até quando estava adiado (conta como 1 lembrete)
    if (/^\d+$/.test(raw)) return { count: 1, until: Number(raw) }
    const r = JSON.parse(raw) as Partial<PromptRecord>
    return { count: Number(r.count) || 0, until: Number(r.until) || 0 }
  } catch {
    return { count: 0, until: 0 }
  }
}

/** Quantas vezes esta pessoa já disse "Agora não" neste dispositivo. */
export function promptCount(profileId: string): number {
  return readRecord(profileId).count
}

/** Ainda se pode lembrar agora? (abaixo do limite e passados 3 dias desde o último) */
export function canRemind(profileId: string): boolean {
  const r = readRecord(profileId)
  return r.count < PROMPT_LIMIT && r.until <= Date.now()
}

export function isPromptSnoozed(profileId: string): boolean {
  return !canRemind(profileId)
}

/** "Agora não": conta um lembrete e adia o próximo 3 dias. */
export function snoozePrompt(profileId: string): void {
  const r = readRecord(profileId)
  try {
    localStorage.setItem(
      snoozeKey(profileId),
      JSON.stringify({ count: r.count + 1, until: Date.now() + SNOOZE_DAYS * 24 * 60 * 60 * 1000 })
    )
  } catch {
    // sem armazenamento: volta a perguntar na próxima abertura
  }
}
