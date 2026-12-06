import React, { useEffect, useState } from 'react'
import { useApp } from '../context/AppContext'
import { fetchPushCoverage } from '../services/supabaseSyncService'
import { pushCoverage } from '../utils/pushCoverage'
import { SectionTitle } from './ui'

/** Painel do Gerir: quantas pessoas com conta têm alertas no telemóvel, e quem falta (para as lembrar). */
export const PushCoverageSection: React.FC = () => {
  const { profiles, youthAthletes } = useApp()
  const [ids, setIds] = useState<string[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    void fetchPushCoverage().then((res) => {
      if (!alive) return
      if (res.ok) setIds(res.data)
      else setFailed(true)
    })
    return () => {
      alive = false
    }
  }, [])

  const people = [...profiles, ...youthAthletes.filter((y) => y.can_self_manage)]
  const cov = ids ? pushCoverage(people, ids) : null

  return (
    <section className="space-y-3 min-w-0" aria-label="Alertas no telemóvel">
      <SectionTitle title="Alertas no telemóvel" />
      <div className="rule-top pt-3 space-y-2">
        {failed ? (
          <p className="t-small text-[var(--text-2)]">Não foi possível saber quem tem alertas. Tenta mais tarde.</p>
        ) : !cov ? (
          <p className="t-small text-[var(--text-3)]" role="status">A contar…</p>
        ) : cov.total === 0 ? (
          <p className="t-small text-[var(--text-2)]">Ainda ninguém entrou na app.</p>
        ) : (
          <>
            <p className="t-body text-[var(--text-1)]">
              <span className="t-strong t-num">{cov.withAlerts}</span> de <span className="t-num">{cov.total}</span>{' '}
              {cov.total === 1 ? 'pessoa com conta tem' : 'pessoas com conta têm'} os alertas ligados.
            </p>
            {cov.missing.length > 0 && (
              <details className="t-small">
                <summary className="cursor-pointer t-strong text-[var(--text-1)] min-h-11 flex items-center">
                  Sem alertas ({cov.missing.length})
                </summary>
                <p className="text-[var(--text-3)] pb-2">
                  A app lembra cada pessoa no máximo 3 vezes. Depois disso, só um pedido teu as faz ligar.
                </p>
                <ul className="space-y-1 text-[var(--text-2)]">
                  {cov.missing.map((p) => (
                    <li key={p.id}>{p.name}</li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
      </div>
    </section>
  )
}
