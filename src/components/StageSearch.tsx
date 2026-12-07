import React, { useMemo, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import type { Race, TrofeuStageResults } from '../types'
import { fetchStageResults } from '../services/trofeuResultsService'
import { isSupabaseConfigured } from '../lib/supabaseClient'
import { clubName, raceTime } from '../utils/display'
import { courseDistances, courseInfo } from '../utils/trofeuCourse'
import { searchStage } from '../utils/stageSearch'
import { inputClass } from './ui'

type Load = { status: 'idle' } | { status: 'loading' } | { status: 'ready'; data: TrofeuStageResults | null } | { status: 'error' }

/**
 * Pesquisa de atletas e clubes de todas as equipas numa prova do Troféu (página da prova).
 * A classificação completa só se lê quando se começa a escrever: a vista por defeito é a da nossa equipa.
 */
export const StageSearch: React.FC<{ season: string; stage: string; race: Race }> = ({ season, stage, race }) => {
  const [query, setQuery] = useState('')
  const [load, setLoad] = useState<Load>({ status: 'idle' })
  const inputRef = useRef<HTMLInputElement>(null)

  const ensureLoaded = () => {
    if (load.status !== 'idle' && load.status !== 'error') return
    setLoad({ status: 'loading' })
    fetchStageResults(season, stage).then(
      (data) => setLoad({ status: 'ready', data }),
      () => setLoad({ status: 'error' })
    )
  }

  const data = load.status === 'ready' ? load.data : null
  const info = useMemo(
    () => courseInfo(data?.athletes ?? [], courseDistances(race.distances, race.children_distances)),
    [data, race.distances, race.children_distances]
  )
  const result = useMemo(() => searchStage(data?.athletes ?? [], data?.clubs ?? [], query), [data, query])
  const searching = query.trim().length >= 2
  // Resumo curto para leitores de ecrã (a lista em si não é anunciada a cada tecla)
  const summary = !searching
    ? ''
    : load.status === 'loading'
    ? 'A procurar…'
    : load.status === 'error'
    ? 'Não foi possível ler a classificação.'
    : !data
    ? ''
    : `${result.athletesTotal} ${result.athletesTotal === 1 ? 'atleta' : 'atletas'}, ${result.clubs.length} ${result.clubs.length === 1 ? 'clube' : 'clubes'}`

  return (
    <div className="space-y-3 pt-2">
      <label className="relative block">
        <span className="sr-only">Procurar atleta ou clube nesta prova</span>
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-2)]" aria-hidden="true" />
        <input
          ref={inputRef}
          type="text"
          inputMode="search"
          enterKeyHint="search"
          className={`${inputClass} !pl-9 !pr-11`}
          placeholder="Procurar atleta ou clube"
          value={query}
          onFocus={ensureLoaded}
          onChange={(e) => {
            setQuery(e.target.value)
            ensureLoaded()
          }}
        />
        {query && (
          <button
            type="button"
            aria-label="Limpar pesquisa"
            className="absolute right-0 top-0 w-11 h-full flex items-center justify-center cursor-pointer"
            onClick={() => {
              setQuery('')
              inputRef.current?.focus()
            }}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        )}
      </label>

      <p role="status" aria-live="polite" className="sr-only">
        {summary}
      </p>
      {searching && (
        <div className="space-y-3">
          {load.status === 'loading' && <p className="t-small text-[var(--text-3)]">A procurar…</p>}
          {load.status === 'error' && (
            <p className="t-small t-strong text-[var(--danger)]">Não foi possível ler a classificação. Verifica a ligação e tenta outra vez.</p>
          )}
          {load.status === 'ready' && !data && (
            <p className="t-small text-[var(--text-2)]">
              {isSupabaseConfigured
                ? 'A classificação completa desta prova ainda não está na app.'
                : 'Indisponível em modo de demonstração.'}
            </p>
          )}
          {data && result.clubs.length === 0 && result.athletes.length === 0 && (
            <p className="t-small text-[var(--text-2)]">Nenhum atleta ou clube com esse nome nesta prova.</p>
          )}

          {result.clubs.length > 0 && (
            <ul className="rule-list m-0 p-0 list-none">
              {result.clubs.map((c) => (
                <li key={c.name} className="grid grid-cols-[48px_minmax(0,1fr)_auto] gap-3 items-center min-h-12 py-2">
                  <span className="num text-[26px] text-[var(--link)]">{c.pos}</span>
                  <span className="min-w-0">
                    <span className="block t-body t-strong text-[var(--text-1)] truncate">{clubName(c.name, c.urc)}</span>
                    <span className="block t-small text-[var(--text-2)]">
                      Clube{c.athletes > 0 ? ` · ${c.athletes} ${c.athletes === 1 ? 'atleta' : 'atletas'}` : ''}
                    </span>
                  </span>
                  <span className="t-small t-strong text-[var(--text-1)] t-num">{c.points} pts</span>
                </li>
              ))}
            </ul>
          )}

          {result.athletes.length > 0 && (
            <ol className="rule-list m-0 p-0 list-none">
              {result.athletes.map((a) => {
                const i = info.get(a)
                const extra = [i?.overall ? `Geral ${i.overall}.º de ${i.overallOf}` : null, i?.pace ? `${i.pace}/km` : null].filter(Boolean)
                return (
                  <li
                    key={`${a.escalao}|${a.pos}|${a.name}|${a.club}`}
                    className="grid grid-cols-[48px_minmax(0,1fr)_auto] gap-3 items-center min-h-12 py-2"
                  >
                    <span className="num text-[26px] text-[var(--link)]">{a.pos || '–'}</span>
                    <span className="min-w-0">
                      <span className={`block t-body text-[var(--text-1)] truncate ${a.urc ? 't-strong' : ''}`}>{a.name}</span>
                      <span className="block t-small text-[var(--text-2)] truncate">
                        {[a.club ? clubName(a.club, a.urc) : null, a.escalao, raceTime(a.time) || null].filter(Boolean).join(' · ')}
                      </span>
                      {extra.length > 0 && <span className="block t-small text-[var(--text-2)] t-num">{extra.join(' · ')}</span>}
                    </span>
                    <span className="t-small t-strong text-[var(--text-1)] t-num">{a.points} pts</span>
                  </li>
                )
              })}
            </ol>
          )}
          {result.athletesTotal > result.athletes.length && (
            <p className="t-small text-[var(--text-2)]">
              Mostram-se {result.athletes.length} de {result.athletesTotal} atletas. Escreve mais letras para afinar.
            </p>
          )}
        </div>
      )}
    </div>
  )
}
