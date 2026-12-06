import React, { useEffect, useState } from 'react'
import { BellOff, BellRing, Megaphone, Share, Tag as TagIcon, Trophy, X } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useOnboardingItem } from '../utils/onboarding'
import { canRemind, disablePush, enablePush, isSubscribed, promptCount, pushState, snoozePrompt, subscribeThisDevice, type PushState } from '../lib/push'
import { Sheet } from './Sheet'
import { Button, ListRow, SheetHeader } from './ui'

const ALERTS = [
  { icon: Megaphone, text: 'Comunicados novos do clube' },
  { icon: Trophy, text: 'Provas novas e inscrições abertas' },
  { icon: TagIcon, text: 'O teu dorsal (ou o das crianças) pronto no clube' },
]

/**
 * Pede para ativar os alertas no telemóvel: a quem entra pela primeira vez e a quem já tinha sessão.
 * Aparece depois da introdução, só no 1.º lembrete; o 2.º e o 3.º são o aviso no Explorar (PushBanner).
 * Se a autorização já foi dada, renova a subscrição em silêncio (ex.: telemóvel novo ou chaves renovadas).
 */
export const PushPrompt: React.FC = () => {
  const { currentUser, isAuthenticated, showToast } = useApp()
  const { visible: introPending } = useOnboardingItem(`intro-v1:${currentUser.id}`)
  const [state, setState] = useState<PushState>(() => pushState())
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  // Autorização já dada: garante que este dispositivo está guardado para esta pessoa
  useEffect(() => {
    if (!isAuthenticated || !currentUser.id || state !== 'granted') return
    void subscribeThisDevice(currentUser.id).catch(() => undefined)
  }, [isAuthenticated, currentUser.id, state])

  useEffect(() => {
    if (!isAuthenticated || !currentUser.id || introPending) return
    if (state !== 'default' && state !== 'needs-install') return
    if (promptCount(currentUser.id) > 0 || !canRemind(currentUser.id)) return
    // Um momento depois de a app abrir, para não aparecer por cima do carregamento
    const t = window.setTimeout(() => setOpen(true), 1200)
    return () => window.clearTimeout(t)
  }, [isAuthenticated, currentUser.id, introPending, state])

  if (!open) return null

  const later = () => {
    snoozePrompt(currentUser.id)
    setOpen(false)
  }

  const activate = async () => {
    setBusy(true)
    const res = await enablePush(currentUser.id)
    setBusy(false)
    setState(pushState())
    if (!res.success) snoozePrompt(currentUser.id)
    setOpen(false)
    showToast(res.message, res.success ? 'success' : 'warning')
  }

  const install = state === 'needs-install'

  return (
    <Sheet onClose={later} ariaLabel="Alertas no telemóvel">
      <SheetHeader
        title={install ? 'Recebe alertas no iPhone' : 'Ativar alertas no telemóvel'}
        subtitle="Para não perderes nada da equipa"
        onClose={later}
      />
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5">
        <ul className="space-y-3">
          {ALERTS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-center gap-3 t-body">
              <Icon className="w-5 h-5 shrink-0 text-[var(--run)]" strokeWidth={2} aria-hidden="true" />
              {text}
            </li>
          ))}
        </ul>
        {install ? (
          <ol className="space-y-2 t-body text-[var(--text-2)] list-decimal pl-5">
            <li>
              No Safari, toca em <Share className="inline w-4 h-4 align-[-2px]" aria-label="Partilhar" /> (Partilhar).
            </li>
            <li>Escolhe «Adicionar ao ecrã principal».</li>
            <li>Abre a app a partir do ícone e ativa os alertas no Perfil.</li>
          </ol>
        ) : (
          <p className="t-small text-[var(--text-2)]">
            O telemóvel vai pedir autorização. Podes desligar a qualquer momento no Perfil.
          </p>
        )}
      </div>
      <div className="px-5 pb-[calc(16px+env(safe-area-inset-bottom,0px))] pt-3 flex flex-col gap-2 shrink-0">
        {install ? (
          <Button block onClick={later}>
            Percebi
          </Button>
        ) : (
          <>
            <Button block disabled={busy} onClick={() => void activate()}>
              <BellRing className="w-5 h-5" aria-hidden="true" /> {busy ? 'A ativar…' : 'Ativar alertas'}
            </Button>
            <Button block variant="ghost" disabled={busy} onClick={later}>
              Agora não
            </Button>
          </>
        )}
      </div>
    </Sheet>
  )
}

/** Linha do Perfil: estado dos alertas neste dispositivo, com ativar/desligar. */
export const PushSettingRow: React.FC = () => {
  const { currentUser, showToast } = useApp()
  const [state, setState] = useState<PushState>(() => pushState())
  const [subscribed, setSubscribed] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    void isSubscribed().then((v) => alive && setSubscribed(v))
    return () => {
      alive = false
    }
  }, [state])

  const on = state === 'granted' && subscribed
  const description = busy
    ? 'Um momento…'
    : on
      ? 'Ativos neste dispositivo: comunicados, provas, inscrições e dorsais. Toca para desligar.'
      : state === 'denied'
        ? 'Bloqueados no browser: permite as notificações nas definições do site.'
        : state === 'needs-install'
          ? 'No iPhone: adiciona a app ao ecrã principal para os receber.'
          : state === 'unsupported'
            ? 'Este browser não suporta alertas.'
            : 'Desligados. Toca para ativar.'
  const actionable = state === 'granted' || state === 'default'

  const toggle = async () => {
    setBusy(true)
    const res = on ? await disablePush() : await enablePush(currentUser.id)
    setBusy(false)
    setState(pushState())
    setSubscribed(await isSubscribed())
    showToast(res.message, res.success ? 'success' : 'warning')
  }

  return (
    <ListRow
      icon={on ? BellRing : BellOff}
      title="Alertas no telemóvel"
      description={description}
      onClick={actionable && !busy ? () => void toggle() : undefined}
    />
  )
}

/**
 * Aviso no topo do Explorar para quem ainda não tem alertas neste telemóvel: 2.º e 3.º lembrete
 * (o 1.º é o ecrã do PushPrompt). Conta para o mesmo limite de 3 e some de vez depois do último "Agora não".
 */
export const PushBanner: React.FC = () => {
  const { currentUser, isAuthenticated, showToast } = useApp()
  const [state, setState] = useState<PushState>(() => pushState())
  const [hidden, setHidden] = useState(false)
  const [busy, setBusy] = useState(false)

  const id = currentUser.id
  if (hidden || !isAuthenticated || !id) return null
  if (state !== 'default' && state !== 'needs-install' && state !== 'denied') return null
  if (promptCount(id) === 0 || !canRemind(id)) return null

  const later = () => {
    snoozePrompt(id)
    setHidden(true)
  }
  const activate = async () => {
    setBusy(true)
    const res = await enablePush(id)
    setBusy(false)
    setState(pushState())
    if (!res.success) snoozePrompt(id)
    setHidden(true)
    showToast(res.message, res.success ? 'success' : 'warning')
  }

  const text =
    state === 'needs-install'
      ? 'No iPhone, adiciona a app ao ecrã principal (Partilhar → Adicionar ao ecrã principal) e ativa os alertas no Perfil.'
      : state === 'denied'
        ? 'Os alertas estão bloqueados neste browser. Permite as notificações nas definições do site.'
        : 'Recebe no telemóvel os comunicados, as provas novas e o aviso do dorsal.'

  return (
    <section aria-label="Alertas no telemóvel" className="mx-5 mt-4 border-2 border-[var(--text-1)] p-3 flex items-start gap-3">
      <BellRing className="w-5 h-5 shrink-0 mt-0.5 text-[var(--run)]" aria-hidden="true" />
      <div className="flex-1 min-w-0 space-y-2">
        <p className="t-small t-strong text-[var(--text-1)]">Os alertas estão desligados neste dispositivo</p>
        <p className="t-small text-[var(--text-2)]">{text}</p>
        {state === 'default' && (
          <Button size="sm" disabled={busy} onClick={() => void activate()}>
            {busy ? 'A ativar…' : 'Ativar alertas'}
          </Button>
        )}
      </div>
      <button
        type="button"
        onClick={later}
        className="shrink-0 w-11 h-11 -m-2 flex items-center justify-center cursor-pointer text-[var(--text-2)]"
        aria-label="Agora não"
      >
        <X className="w-5 h-5" aria-hidden="true" />
      </button>
    </section>
  )
}
