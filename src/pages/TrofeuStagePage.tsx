import React, { useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { AppHeader, HeaderButton } from '../components/AppHeader'
import { StageResultsPanel } from '../components/TrofeuFullResults'
import { EmptyState } from '../components/ui'
import { RefreshStageResultsButton } from '../components/RefreshStageResultsButton'
import { isSupabaseConfigured } from '../lib/supabaseClient'
import { canRefreshStageResults } from '../utils/stageResultsState'
import { useDesktopShell } from '../layout/useDesktopShell'
import { formatShortDate } from '../utils/formatters'
import { seasonOf, todayISO } from '../utils/dates'
import { raceTitleParts, tidyText } from '../utils/display'

/** Classificação de uma etapa do Troféu (`/trofeu/etapa/:n?epoca=2026/2027`): a nossa equipa, clubes e geral. */
export const TrofeuStagePage: React.FC = () => {
  const { n } = useParams()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const isDesktop = useDesktopShell()
  const { trofeuSeasons, races, isAuthenticated } = useApp()
  const seasonId = params.get('epoca') || trofeuSeasons.find((s) => s.status === 'open')?.season || '2026/2027'
  const season = trofeuSeasons.find((s) => s.season === seasonId)
  const stageNo = Number(n)
  const stage = `P${stageNo}`
  const race = races.find((r) => r.category === 'trofeu_cascais' && r.trophy_stage_number === stageNo && seasonOf(r.date) === seasonId)
  const calendar = season?.stages.find((s) => s.stage_number === stageNo)
  const title = race ? raceTitleParts(race).name : calendar?.title || `Etapa ${stageNo}`
  const when = race ? `${formatShortDate(race.date)} · ${tidyText(race.location)}` : calendar ? `${formatShortDate(calendar.date)} · ${calendar.location}` : ''
  // Atualizar à mão (qualquer membro): a classificação completa é lida uma vez; depois da recolha volta a montar-se e relê-a
  const [reloadNonce, setReloadNonce] = useState(0)
  const canRefresh = canRefreshStageResults({
    member: isAuthenticated,
    supabase: isSupabaseConfigured,
    seasonStatus: season?.status,
    raceDate: race?.date ?? calendar?.date,
    today: todayISO(),
  })
  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) navigate(-1)
    else navigate('/trofeu', { replace: true })
  }

  return (
    <div className="page-read px-5 pb-28 space-y-5" style={{ '--read-max': '1200px' } as React.CSSProperties}>
      <AppHeader
        className="-mx-5"
        title={`Etapa ${stageNo}`}
        emblem={false}
        leading={
          <HeaderButton label="Voltar" onClick={goBack}>
            <ChevronLeft className="w-5 h-5" strokeWidth={2.5} aria-hidden="true" />
          </HeaderButton>
        }
      />
      {!season || !Number.isFinite(stageNo) || stageNo <= 0 ? (
        <EmptyState title="Etapa não encontrada" text="O link pode estar incompleto." action="Abrir o Troféu" onAction={() => navigate('/trofeu', { replace: true })} />
      ) : (
        <>
          <section className="space-y-1">
            <h2 className="t-title text-[var(--text-1)]">{title}</h2>
            <p className="t-body text-[var(--text-2)]">
              {when}
              {when ? ' · ' : ''}Época {season.season}
            </p>
            {(race || canRefresh) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {race && (
                  <button type="button" className="inline-flex items-center gap-1.5 min-h-11 t-small t-strong text-[var(--link)] underline underline-offset-4 cursor-pointer" onClick={() => navigate(`/prova/${race.id}`)}>
                    Ver a prova <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
                {canRefresh && <RefreshStageResultsButton onDone={() => setReloadNonce((n) => n + 1)} />}
              </div>
            )}
          </section>
          <StageResultsPanel key={`${season.season}|${stage}|${reloadNonce}`} season={season} stage={stage} isDesktop={isDesktop} />
        </>
      )}
    </div>
  )
}
