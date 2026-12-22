import { useEffect, useState } from 'react'

/** A hora atual, atualizada a cada minuto e ao voltar à app: o que depende da hora sai do ecrã sem recarregar. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const tick = () => document.visibilityState === 'visible' && setNow(new Date())
    const id = window.setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return now
}
