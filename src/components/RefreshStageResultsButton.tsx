import React from 'react'
import { RefreshCw } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { Button } from './ui'

/**
 * Volta a recolher as classificações do site oficial do Troféu (a mesma ação de "Atualizar classificações"
 * na página do Troféu). Quem o mostra decide a visibilidade com `canRefreshStageResults`.
 * `onDone` corre depois da recolha, para quem precisa de voltar a ler a classificação.
 */
export const RefreshStageResultsButton: React.FC<{ onDone?: () => void; block?: boolean }> = ({ onDone, block }) => {
  const { isSyncingTrofeuResults, syncTrofeuResults } = useApp()
  const refresh = async () => {
    await syncTrofeuResults()
    onDone?.()
  }
  return (
    <Button size="sm" variant="secondary" block={block} disabled={isSyncingTrofeuResults} aria-busy={isSyncingTrofeuResults} onClick={() => void refresh()}>
      <RefreshCw className={`w-4 h-4 ${isSyncingTrofeuResults ? 'animate-spin' : ''}`} aria-hidden="true" />
      {isSyncingTrofeuResults ? 'A atualizar…' : 'Atualizar classificação'}
    </Button>
  )
}
