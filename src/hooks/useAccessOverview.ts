import { useEffect, useState } from 'react'
import { useApp } from '../context/AppContext'
import { isSupabaseConfigured } from '../lib/supabaseClient'
import { fetchAccessOverview, fetchPushCoverage } from '../services/supabaseSyncService'

export interface AccessOverview {
  lastAccess: Record<string, string | null>
  alerts: ReadonlySet<string>
  /** true enquanto carrega; os dados ficam vazios até chegar a resposta. */
  loading: boolean
  failed: boolean
}

/** Último acesso e alertas de cada pessoa (Gerir → Atletas). Só o admin tem acesso a estes dados. */
export function useAccessOverview(): AccessOverview {
  const { currentUser } = useApp()
  const [state, setState] = useState<AccessOverview>({ lastAccess: {}, alerts: new Set(), loading: true, failed: false })

  useEffect(() => {
    let alive = true
    void Promise.all([fetchAccessOverview(), fetchPushCoverage()]).then(([acc, push]) => {
      if (!alive) return
      const lastAccess = acc.ok ? { ...acc.data } : {}
      // Em demonstração não há contas: quem está a usar a app entrou agora.
      if (!isSupabaseConfigured) lastAccess[currentUser.id] = new Date().toISOString()
      setState({ lastAccess, alerts: new Set(push.ok ? push.data : []), loading: false, failed: !acc.ok || !push.ok })
    })
    return () => {
      alive = false
    }
  }, [currentUser.id])

  return state
}
