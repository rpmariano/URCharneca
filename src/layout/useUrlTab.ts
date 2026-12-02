import { useSearchParams } from 'react-router-dom'

/**
 * Separador guardado no endereço (?separador=valor). Assim, ao voltar de uma página de detalhe
 * (botão "voltar" do telemóvel), a página reabre no separador onde estava e não no primeiro.
 * Trocar de separador substitui a entrada do histórico, como nas categorias de Explorar.
 */
export function useUrlTab<T extends string>(
  param: string,
  allowed: readonly T[],
  fallback: T,
  /** Parâmetros que deixam de fazer sentido ao mudar de separador (ex.: a ficha aberta) */
  clearOnChange: readonly string[] = []
): [T, (next: T) => void] {
  const [params, setParams] = useSearchParams()
  const raw = params.get(param)
  const value = allowed.includes(raw as T) ? (raw as T) : fallback
  const setValue = (next: T) => {
    const p = new URLSearchParams(params)
    if (next !== value) clearOnChange.forEach((k) => p.delete(k))
    if (next === fallback) p.delete(param)
    else p.set(param, next)
    setParams(p, { replace: true })
  }
  return [value, setValue]
}
