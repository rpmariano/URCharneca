import { registerSW } from 'virtual:pwa-register'

/**
 * Atualização da app sem interromper quem está a trabalhar.
 * Antes recarregava sozinha mal havia versão nova (incluindo ao voltar de outra app), o que fechava
 * janelas abertas a meio (ex.: a ficha de um atleta enquanto se copiava o email noutro sítio).
 * Agora a versão nova fica à espera e só se aplica ao mudar de página, sem nenhuma janela aberta.
 * Se a app for fechada antes, a versão nova entra na próxima vez que abrir.
 */
let apply: ((reloadPage?: boolean) => Promise<void>) | null = null
let pending = false

export function startAppUpdates() {
  apply = registerSW({
    immediate: true,
    onNeedRefresh() {
      pending = true
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return
      const check = () => void registration.update().catch(() => undefined)
      window.setInterval(check, 60 * 60 * 1000)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') check()
      })
    },
  })
}

/** Chamado ao mudar de página: aplica a versão nova se houver e se nada estiver aberto. */
export function applyPendingUpdate() {
  if (!pending || !apply) return
  if (document.querySelector('[aria-modal="true"]')) return
  pending = false
  void apply(true)
}
