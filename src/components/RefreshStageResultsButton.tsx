import React from 'react'
import { RefreshCw } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { Button } from './ui'

/**
 * Volta a recolher as classificações do site oficial do Troféu (incluída no "Atualizar" da
 * página do Troféu). Quem o mostra decide a visibilidade com `canRefreshStageResults`.
 * `docsRaceId`: procura também os documentos dessa prova (no dia, um croqui de última hora ainda conta).
 * `onDone` corre depois da recolha, para quem precisa de voltar a ler a classificação.
 */
export const RefreshStageResultsButton: React.FC<{ onDone?: () => void; block?: boolean; docsRaceId?: string }> = ({ onDone, block, docsRaceId }) => {
  const { isSyncingTrofeu, isSyncingTrofeuResults, syncTrofeuResults, checkRaceDocumentsNow } = useApp()
  const busy = isSyncingTrofeuResults || (Boolean(docsRaceId) && isSyncingTrofeu)
  const refresh = async () => {
    try {
      if (docsRaceId) await checkRaceDocumentsNow(docsRaceId)
    } finally {
      await syncTrofeuResults()
      onDone?.()
    }
  }
  return (
    <Button size="sm" variant="secondary" block={block} disabled={busy} aria-busy={busy} aria-label={busy ? undefined : docsRaceId ? 'Atualizar a classificação e os documentos' : 'Atualizar a classificação'} onClick={() => void refresh()}>
      <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
      {busy ? 'A atualizar…' : 'Atualizar'}
    </Button>
  )
}
