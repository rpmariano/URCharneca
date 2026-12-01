import { useEffect } from 'react'
import { flushSync } from 'react-dom'
import { useNavigate } from 'react-router-dom'

/**
 * Abrir uma prova com continuidade: o bloco da data onde se tocou (numa lista ou no destaque)
 * viaja e cresce até ao bloco dourado no topo da página da prova (View Transitions).
 * Sem suporte no navegador, com "reduzir movimento" ou sem bloco de data por perto, navega normalmente.
 */

// Último elemento tocado: os sítios que abrem uma prova não precisam de passar o elemento
let lastPressed: Element | null = null
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => (lastPressed = e.target instanceof Element ? e.target : null), true)
}

const DETAIL_DATE = '.detail-hero [data-vt-date]'
const NAME = 'race-date'

/** Espera (no máximo `ms`) que a página nova desenhe o bloco da data. */
function waitFor(selector: string, ms: number): Promise<void> {
  return new Promise((resolve) => {
    const end = performance.now() + ms
    // setTimeout e não requestAnimationFrame: sem desenho (separador em segundo plano) não há frames
    const tick = () => (document.querySelector(selector) || performance.now() > end ? resolve() : window.setTimeout(tick, 16))
    tick()
  })
}

function sourceDateBlock(): HTMLElement | null {
  const pressed = lastPressed
  lastPressed = null
  if (!pressed) return null
  // Sobe poucos níveis a partir do botão: a data pode estar ao lado dele (destaque, calendário do Troféu).
  // Só serve se houver exatamente uma data nesse bloco, para não puxar a data de outra prova.
  let el: Element | null = pressed.closest('button, a') ?? pressed
  for (let depth = 0; el && depth < 4; depth++, el = el.parentElement) {
    const found = el.querySelectorAll<HTMLElement>('[data-vt-date]')
    if (found.length === 1) return found[0]
    if (found.length > 1) return null
  }
  return null
}

export function useRaceOpener() {
  const navigate = useNavigate()
  // A página da prova carrega à parte: deixá-la pronta evita esperar pelo código no primeiro toque
  useEffect(() => {
    void import('../pages/DetailPages')
  }, [])

  return (id: string, state?: unknown) => {
    const to = `/prova/${id}`
    const opts = state ? { state } : undefined
    const src = sourceDateBlock()
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!src || reduce || typeof document.startViewTransition !== 'function') {
      navigate(to, opts)
      return
    }
    src.style.viewTransitionName = NAME
    let navigated = false
    const go = () => {
      if (navigated) return
      navigated = true
      src.style.viewTransitionName = ''
      flushSync(() => navigate(to, opts))
    }
    const transition = document.startViewTransition(async () => {
      go()
      await waitFor(DETAIL_DATE, 400)
    })
    // Salvaguarda: se o navegador não chegar a correr a transição, o toque não pode ficar sem resposta
    const fallback = window.setTimeout(() => {
      if (navigated) return
      transition.skipTransition()
      go()
    }, 300)
    void transition.finished.finally(() => {
      window.clearTimeout(fallback)
      src.style.viewTransitionName = ''
    })
  }
}
