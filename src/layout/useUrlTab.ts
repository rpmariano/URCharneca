import { useSearchParams } from 'react-router-dom'

/**
 * Separador guardado no endereço (?separador=valor). Assim, ao voltar de uma página de detalhe
 * (botão "voltar" do telemóvel), a página reabre no separador onde estava e não no primeiro.
 * Trocar de separador substitui a entrada do histórico, como nas categorias de Explorar.
 */
export function useUrlTab<T extends string>(param: string, allowed: readonly T[], fallback: T): [T, (next: T) => void] {
  const [params, setParams] = useSearchParams()
  const raw = params.get(param)
  const value = allowed.includes(raw as T) ? (raw as T) : fallback
  const setValue = (next: T) => {
    const p = new URLSearchParams(params)
    if (next === fallback) p.delete(param)
    else p.set(param, next)
    setParams(p, { replace: true })
  }
  return [value, setValue]
}
