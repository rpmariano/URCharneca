import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Globe, FileText, Search, X } from 'lucide-react'
import type {
  TrofeuPublicGeneralAthlete,
  TrofeuPublicStageAthlete,
  TrofeuPublicStageClub,
  TrofeuSeasonData,
  TrofeuStageResults,
} from '../types'
import { fetchGeneralStandings, fetchStageResults } from '../services/trofeuResultsService'
import { isSupabaseConfigured } from '../lib/supabaseClient'
import { plural } from '../utils/formatters'
import { clubName, raceTime } from '../utils/display'
import { StageHeader } from './TrofeuStandings'

const count = (n: number, one: string, many: string) => `${n} ${plural(n, one, many)}`
import { EmptyState, Segmented, inputClass } from './ui'
import { RankBadge, StandingsTable } from './StandingsTable'
import type { StandingsColumn, StandingsGroup } from './StandingsTable'
import { escalaoRank } from './TrofeuStandings'
import { officialFirst, otherValue, stageClubsView, stageClubsWithGeneral, type StageClubView } from '../utils/trofeuGeneral'

/** Atleta numa prova; na vista Equipa, `pos`/`points` são os da geral e `provaPos`/`provaPoints` os da prova. */
type TeamRow = TrofeuPublicStageAthlete & { provaPos?: number; provaPoints?: number; noOfficial?: boolean; src?: TrofeuPublicStageAthlete }
import { useApp } from '../context/AppContext'
import { courseDistances, courseInfo, formatKm, type CourseInfo } from '../utils/trofeuCourse'
import { bibForName, buildBibIndex, matchesAthlete, searchStage, type BibIndex } from '../utils/stageSearch'

const stageNumber = (code: string) => Number(code.replace(/\D/g, '')) || 0

type Load<T> = { status: 'loading' } | { status: 'ready'; data: T | null } | { status: 'error' }

/** Lê dados a pedido (com cache na sessão) e volta a ler quando a chave muda. */
function useRemote<T>(key: string, load: () => Promise<T | null>): Load<T> {
  const [state, setState] = useState<{ key: string; value: Load<T> }>({ key, value: { status: 'loading' } })
  useEffect(() => {
    let alive = true
    load().then(
      (data) => alive && setState({ key, value: { status: 'ready', data } }),
      () => alive && setState({ key, value: { status: 'error' } })
    )
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return state.key === key ? state.value : { status: 'loading' }
}

/** Ordena por escalão (ordem do regulamento) e agrupa; dentro do grupo por lugar. */
function groupByEscalao<T extends { escalao: string; pos: number; name: string }>(rows: T[]): StandingsGroup<T>[] {
  const map = new Map<string, T[]>()
  for (const r of rows) {
    const list = map.get(r.escalao)
    if (list) list.push(r)
    else map.set(r.escalao, [r])
  }
  return [...map.entries()]
    .sort((a, b) => escalaoRank(a[0]) - escalaoRank(b[0]) || a[0].localeCompare(b[0], 'pt'))
    .map(([escalao, list]) => ({
      id: escalao,
      label: escalao,
      meta: count(list.length, 'atleta', 'atletas'),
      rows: [...list].sort((a, b) => a.pos - b.pos || a.name.localeCompare(b.name, 'pt')),
    }))
}

const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()

/** Filtros da classificação completa: escalão e pesquisa por nome ou clube. */
const Filters: React.FC<{
  escaloes: string[]
  escalao: string
  onEscalao: (v: string) => void
  query: string
  onQuery: (v: string) => void
}> = ({ escaloes, escalao, onEscalao, query, onQuery }) => (
  <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
    <label className="block">
      <span className="sr-only">Escalão</span>
      <select className={inputClass} value={escalao} onChange={(e) => onEscalao(e.target.value)}>
        <option value="">Todos os escalões</option>
        {escaloes.map((e) => (
          <option key={e} value={e}>
            {e}
          </option>
        ))}
      </select>
    </label>
    <label className="relative block">
      <span className="sr-only">Procurar atleta ou clube</span>
      <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-2)]" aria-hidden="true" />
      <input
        type="search"
        className={`${inputClass} !pl-9 !pr-10`}
        placeholder="Atleta, clube ou dorsal"
        value={query}
        onChange={(e) => onQuery(e.target.value)}
      />
      {query && (
        <button
          type="button"
          aria-label="Limpar pesquisa"
          className="absolute right-0 top-0 w-11 h-full flex items-center justify-center cursor-pointer"
          onClick={() => onQuery('')}
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
    </label>
  </div>
)

/**
 * Filtros da classificação completa. Por defeito mostra só o primeiro escalão: com todos os clubes
 * são perto de 800 atletas, pesado de desenhar de uma vez num telemóvel. "Todos os escalões" continua
 * disponível. Uma pesquisa sem escalão escolhido procura em todos (para encontrar um nome sem saber o escalão).
 */
/** Dorsais da época (classificação da época e perfis da app), para pesquisar por número. */
function useSeasonBibs(season: TrofeuSeasonData): BibIndex {
  const { profiles, youthAthletes } = useApp()
  return useMemo(
    () =>
      buildBibIndex([
        ...season.athlete_standings.map((a) => ({ name: a.name, dorsal: a.dorsal })),
        ...[...profiles, ...youthAthletes].map((p) => ({ name: p.name, dorsal: p.dorsais_trofeu?.[season.season] })),
      ]),
    [season, profiles, youthAthletes]
  )
}

function useFiltered<T extends { escalao: string; name: string; club: string }>(rows: T[], bibs?: BibIndex) {
  // null = ainda não escolhido (usa o primeiro escalão); '' = todos os escalões
  const [picked, setPicked] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const escaloes = useMemo(
    () => [...new Set(rows.map((r) => r.escalao))].sort((a, b) => escalaoRank(a) - escalaoRank(b) || a.localeCompare(b, 'pt')),
    [rows]
  )
  const q = normalize(query.trim())
  const escalao = picked ?? (q ? '' : escaloes[0] ?? '')
  const filtered = useMemo(
    () => rows.filter((r) => (!escalao || r.escalao === escalao) && (!q || matchesAthlete(r, query, bibs))),
    [rows, escalao, q, query, bibs]
  )
  return { escalao, setEscalao: (v: string) => setPicked(v), query, setQuery, escaloes, filtered }
}

const NameCell: React.FC<{ name: string; club: string; urc: boolean; showClub?: boolean; bib?: string; extra?: React.ReactNode }> = ({
  name,
  club,
  urc,
  showClub = true,
  bib,
  extra,
}) => {
  // Clube e dorsal na mesma linha ("U.R. Charneca · Dorsal 1077"); sem clube, só o dorsal
  const line = [showClub && club ? clubName(club, urc) : '', bib ? `Dorsal ${bib}` : ''].filter(Boolean).join(' · ')
  return (
    <div className="min-w-0 py-1">
      <div className={`line-clamp-2 break-words ${urc ? 't-strong' : ''}`}>{name}</div>
      {line && <div className="t-small text-[var(--text-2)] truncate">{line}</div>}
      {extra}
    </div>
  )
}

/** Linha curta no telemóvel (onde não cabem mais colunas): "Geral 45.º de 380 · 4:06/km". */
const courseLine = (info: CourseInfo | undefined) => {
  if (!info || (!info.overall && !info.pace)) return null
  const parts = [info.overall ? `Geral ${info.overall}.º de ${info.overallOf}` : null, info.pace ? `${info.pace}/km` : null].filter(Boolean)
  return <div className="t-small text-[var(--text-2)] t-num">{parts.join(' · ')}</div>
}

const Count: React.FC<{ shown: number; total: number }> = ({ shown, total }) => (
  <p className="t-small text-[var(--text-2)]" role="status">
    {shown === total ? count(total, 'atleta', 'atletas') : `${shown} de ${count(total, 'atleta', 'atletas')}`}
  </p>
)

// ---------------------------------------------------------------------------
// Classificação de uma prova: clubes, a nossa equipa e geral
// ---------------------------------------------------------------------------

type StageView = 'clubes' | 'equipa' | 'geral'

export const StageResultsPanel: React.FC<{ season: TrofeuSeasonData; stage: string; isDesktop: boolean }> = ({ season, stage, isDesktop }) => {
  const [view, setView] = useState<StageView>('equipa')
  // Pesquisa na vista Equipa: por defeito vê-se a nossa equipa; ao escrever, atletas e clubes de todas as equipas
  const [teamQuery, setTeamQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const remote = useRemote<TrofeuStageResults>(`${season.season}|${stage}`, () => fetchStageResults(season.season, stage))
  const full = remote.status === 'ready' ? remote.data : null

  // Sem a tabela completa (modo de demonstração, época antiga), usa-se o que a época já tem
  // Clubes: pela geral oficial quando existe, com a coletiva da prova ao lado
  const clubs: StageClubView[] = useMemo(() => {
    if (full?.clubs.length) return stageClubsWithGeneral(full.clubs, season.club_standings, stage)
    const fromSeason: TrofeuPublicStageClub[] = season.club_standings
      .filter((c) => c.points_per_stage[stage] !== undefined)
      .map((c) => {
        const prova = c.points_per_stage_prova?.[stage]
        return prova !== undefined
          ? { pos: 0, sigla: '', name: c.team, athletes: 0, points: prova, gen_points: c.points_per_stage[stage], urc: c.is_urc }
          : { pos: 0, sigla: '', name: c.team, athletes: 0, points: c.points_per_stage[stage], urc: c.is_urc }
      })
      .sort((a, b) => b.points - a.points)
      .map((c, i) => ({ ...c, pos: i + 1 }))
    return stageClubsView(fromSeason)
  }, [full, season.club_standings, stage])
  const clubsHaveGeneral = clubs.some((c) => c.gen !== undefined)

  // Equipa: lugar e pontos da geral oficial à frente; os da prova em provaPos/provaPoints, para a coluna
  // mostrar a diferença por baixo. `src` é a linha original (o percurso e a média/km indexam-se por ela).
  const team: TeamRow[] = useMemo(() => {
    if (full?.athletes.length) {
      return full.athletes
        .filter((a) => a.urc)
        .map((a) => (a.gen_points !== undefined ? officialFirst(a, true) : a))
    }
    return season.athlete_standings
      .filter((a) => a.stage_results?.[stage] || a.points_per_stage[stage] !== undefined)
      .map((a) => {
        const r = a.stage_results?.[stage]
        return {
          pos: r?.pos ?? 0,
          name: a.name,
          club: a.team,
          escalao: a.escalao,
          gender: a.gender,
          time: r?.time,
          points: r?.points ?? a.points_per_stage[stage],
          urc: true,
          provaPos: r?.stage_pos,
          provaPoints: r?.stage_points,
        }
      })
  }, [full, season.athlete_standings, stage])
  const teamHasGeneral = team.some((a) => a.provaPoints !== undefined)

  // Todos os clubes: também a geral oficial em destaque, quando a prova a tem (os da prova por baixo)
  const all: TeamRow[] = useMemo(() => {
    const rows = full?.athletes ?? []
    const hasGeneral = rows.some((a) => a.gen_points !== undefined)
    return rows.map((a) => officialFirst(a, hasGeneral))
  }, [full])
  const bibs = useSeasonBibs(season)
  const general = useFiltered(all, bibs)
  const { races } = useApp()
  const race = full?.race_id ? races.find((r) => r.id === full.race_id) : undefined
  const distances = useMemo(() => courseDistances(race?.distances, race?.children_distances), [race])
  // Percurso e média/km: indexados pelas linhas originais (`src`)
  const info = useMemo(() => courseInfo(full?.athletes ?? [], distances), [full, distances])
  const knownKm = [distances.long, distances.short].filter((v): v is number => Boolean(v))
  const searchingOthers = teamQuery.trim().length >= 2
  const others = useMemo(() => searchStage(all, full?.clubs ?? [], teamQuery, 2000, bibs), [all, full, teamQuery, bibs])
  const othersSummary = !searchingOthers
    ? ''
    : remote.status === 'loading' && isSupabaseConfigured
    ? 'A procurar…'
    : all.length === 0
    ? ''
    : `${count(others.athletesTotal, 'atleta', 'atletas')}, ${count(others.clubs.length, 'clube', 'clubes')}`
  const urcClub = clubs.find((c) => c.urc)
  const urcProvaPos = full?.clubs.find((c) => c.urc)?.pos

  const athleteColumns = (showClub: boolean): StandingsColumn<TeamRow>[] => [
    {
      id: 'pos',
      header: 'Lugar',
      title: 'Lugar no escalão',
      render: (a) => {
        // Geral oficial à frente e o lugar da prova por baixo (quem não conta para o Troféu: "–" e a prova por baixo)
        const note = otherValue('prova', a.provaPos, a.pos)
        if (!a.pos && !note) return '–'
        return (
          <span className="inline-flex flex-col items-center leading-tight">
            <RankBadge pos={a.pos} highlight={a.urc && showClub} />
            {note && <span className="st-stage-prova t-num whitespace-nowrap">{note}</span>}
          </span>
        )
      },
      className: 'st-col-pos',
    },
    {
      id: 'name',
      header: 'Atleta',
      rowHeader: true,
      render: (a) => (
        <NameCell name={a.name} club={a.club} urc={a.urc && showClub} showClub={showClub} bib={bibForName(bibs, a.name)} extra={isDesktop ? null : courseLine(info.get(a.src ?? a))} />
      ),
    },
    ...(isDesktop
      ? [
          {
            id: 'overall',
            header: 'Geral',
            title: 'Lugar entre todos os que fizeram o mesmo percurso',
            align: 'right' as const,
            render: (a: TeamRow) => {
              const i = info.get(a.src ?? a)
              return i?.overall ? (
                <span className="t-num">
                  {i.overall}.º <span className="text-[var(--text-2)]">de {i.overallOf}</span>
                </span>
              ) : (
                <span className="st-dash">–</span>
              )
            },
          },
        ]
      : []),
    { id: 'time', header: 'Tempo', align: 'right', render: (a) => <span className="t-num">{raceTime(a.time) || '–'}</span> },
    ...(isDesktop
      ? [
          {
            id: 'pace',
            header: 'Média/km',
            align: 'right' as const,
            render: (a: TeamRow) => <span className="t-num">{info.get(a.src ?? a)?.pace ?? '–'}</span>,
          },
        ]
      : []),
    {
      id: 'pts',
      header: 'Pontos',
      align: 'right',
      render: (a) => {
        // Geral oficial à frente e os pontos da prova por baixo, em todas as vistas
        const note = otherValue('prova', a.provaPoints, a.points)
        return (
          <span className="st-stage">
            {a.noOfficial ? <span className="st-dash" aria-label="não conta para o Troféu">–</span> : <span className="st-pts">{a.points}</span>}
            {note && <span className="st-stage-prova t-num">{note}</span>}
          </span>
        )
      },
    },
  ]
  const courseNote =
    knownKm.length === 2
      ? `Lugar: no escalão. Geral: entre todos os clubes que fizeram o mesmo percurso (${knownKm.map(formatKm).join(' ou ')}, ou o dos jovens).`
      : 'Lugar: no escalão. Geral: entre todos os clubes que fizeram o mesmo percurso. Sem as distâncias da prova não há média por km.'

  const clubColumns: StandingsColumn<StageClubView>[] = [
    { id: 'pos', header: 'Lugar', render: (c) => <RankBadge pos={c.pos} highlight={c.urc} />, className: 'st-col-pos' },
    {
      id: 'name',
      header: 'Clube',
      rowHeader: true,
      render: (c) => (
        <div className="min-w-0 py-1">
          <div className={`line-clamp-2 break-words ${c.urc ? 't-strong' : ''}`}>{clubName(c.name, c.urc)}</div>
          {c.athletes > 0 && <div className="t-small text-[var(--text-2)]">{count(c.athletes, 'atleta', 'atletas')}</div>}
        </div>
      ),
    },
    ...(clubsHaveGeneral
      ? [
          {
            id: 'gen',
            header: 'Geral',
            title: 'Pontos da geral oficial do Troféu (só Cascais)',
            align: 'right' as const,
            render: (c: StageClubView) =>
              c.gen !== undefined ? <span className="st-pts">{c.gen}</span> : <span className="st-dash" aria-label="não conta para o Troféu">–</span>,
          },
          {
            id: 'prova',
            header: 'Prova',
            title: 'Pontos na classificação coletiva da prova',
            align: 'right' as const,
            render: (c: StageClubView) =>
              c.prova !== undefined ? <span className="t-num">{c.prova}</span> : <span className="st-dash" aria-label="não aparece na coletiva da prova">–</span>,
          },
        ]
      : [{ id: 'pts', header: 'Pontos', align: 'right' as const, render: (c: StageClubView) => <span className="st-pts">{c.prova}</span> }]),
  ]

  const mode = isDesktop ? 'box' : 'page'
  const loading = remote.status === 'loading' && isSupabaseConfigured

  return (
    <div className="space-y-4">
      <Segmented<StageView>
        label="Classificação da prova"
        value={view}
        onChange={setView}
        options={[
          { value: 'equipa', label: 'Equipa' },
          { value: 'clubes', label: 'Clubes' },
          { value: 'geral', label: 'Geral' },
        ]}
      />
      {remote.status === 'error' && (
        <p className="t-small t-strong text-[var(--danger)]" role="alert">
          Não foi possível ler a classificação completa. Verifica a ligação e tenta outra vez.
        </p>
      )}

      {view === 'equipa' && (
        <label className="relative block">
          <span className="sr-only">Procurar atleta ou clube de qualquer equipa</span>
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-2)]" aria-hidden="true" />
          <input
            ref={searchRef}
            type="text"
            inputMode="search"
            enterKeyHint="search"
            className={`${inputClass} !pl-9 !pr-11`}
            placeholder="Atleta, clube ou dorsal, de qualquer equipa"
            value={teamQuery}
            onChange={(e) => setTeamQuery(e.target.value)}
          />
          {teamQuery && (
            <button
              type="button"
              aria-label="Limpar pesquisa"
              className="absolute right-0 top-0 w-11 h-full flex items-center justify-center cursor-pointer"
              onClick={() => {
                setTeamQuery('')
                searchRef.current?.focus()
              }}
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </label>
      )}

      {view === 'equipa' && (
        <p role="status" aria-live="polite" className="sr-only">
          {othersSummary}
        </p>
      )}

      {view === 'equipa' && searchingOthers && remote.status !== 'error' && (
        <div className="space-y-2">
          {loading ? (
            <p className="t-small text-[var(--text-3)]">A procurar…</p>
          ) : all.length === 0 ? (
            <p className="t-small text-[var(--text-2)]">
              {isSupabaseConfigured
                ? 'Os outros clubes aparecem depois de o administrador atualizar as classificações a partir do site oficial.'
                : 'Indisponível em modo de demonstração.'}
            </p>
          ) : (
            <>
              {others.clubs.map((c) => (
                <p key={c.name} className="t-small text-[var(--text-1)]">
                  <span className="t-strong">{clubName(c.name, c.urc)}</span>: {c.pos}.º lugar com {c.points} pontos
                  {c.athletes > 0 ? `, ${count(c.athletes, 'atleta', 'atletas')}` : ''}.
                </p>
              ))}
              <p className="t-small text-[var(--text-2)]">
                {others.athletesTotal > 0
                  ? `${count(others.athletesTotal, 'atleta encontrado', 'atletas encontrados')}, de todas as equipas.`
                  : others.clubs.length > 0
                  ? 'Nenhum atleta encontrado.'
                  : 'Nenhum atleta ou clube com esse nome nesta prova.'}
              </p>
              {others.athletesTotal > 0 && (
                <StandingsTable
                  caption={`Pesquisa na prova ${stageNumber(stage)}: atletas de todas as equipas, por escalão`}
                  columns={athleteColumns(true)}
                  groups={groupByEscalao(others.athletes)}
                  showGroupHeaders
                  rowKey={(a) => `${a.escalao}|${a.pos}|${a.name}|${a.club}`}
                  rowLabel={(a) => a.name}
                  isHighlighted={(a) => a.urc}
                  mode={mode}
                  loading={loading}
                />
              )}
            </>
          )}
        </div>
      )}

      {view === 'equipa' &&
        !searchingOthers &&
        (team.length === 0 && !loading ? (
          <EmptyState title="Sem atletas da equipa" text="Ainda não há resultados da U.R. Charneca nesta prova." />
        ) : (
          <div className="space-y-2">
            <p className="t-small text-[var(--text-2)]">
              {count(team.length, 'atleta', 'atletas')}
              {urcClub ? `. A equipa ficou em ${urcClub.pos}.º lugar com ${urcClub.gen ?? urcClub.prova} pontos.` : '.'}
              {urcClub?.gen !== undefined && urcClub.prova !== undefined && (urcClub.gen !== urcClub.prova || (urcProvaPos !== undefined && urcProvaPos !== urcClub.pos))
                ? ` Na classificação da prova: ${urcProvaPos ? `${urcProvaPos}.º lugar, ` : ''}${urcClub.prova} pontos.`
                : ''}{' '}
              {teamHasGeneral
                ? 'Lugar no escalão e pontos da geral oficial do Troféu, que só conta equipas e individuais de Cascais; por baixo, os da prova quando são diferentes.'
                : 'O lugar é dentro do escalão.'}
            </p>
            <StandingsTable
              caption={`Atletas da U.R. Charneca na prova ${stageNumber(stage)}, por escalão`}
              columns={athleteColumns(false)}
              groups={groupByEscalao(team)}
              showGroupHeaders
              rowKey={(a) => `${a.escalao}|${a.pos}|${a.name}`}
              rowLabel={(a) => a.name}
              mode={mode}
              loading={loading}
            />
          </div>
        ))}

      {view === 'clubes' &&
        (clubs.length === 0 && !loading ? (
          <EmptyState title="Sem classificação de clubes" text="O site oficial ainda não publicou a classificação coletiva desta prova." />
        ) : (
          <div className="space-y-2">
          {clubsHaveGeneral && (
            <p className="t-small text-[var(--text-2)]">
              Geral: pontos oficiais do Troféu, só com equipas e individuais de Cascais; o lugar e a ordem são os da geral. Prova: classificação
              coletiva publicada da prova. Clubes sem lugar não contam para o Troféu.
            </p>
          )}
          <StandingsTable
            caption={`Classificação por clubes na prova ${stageNumber(stage)}`}
            columns={clubColumns}
            groups={[{ id: 'all', label: 'Clubes', rows: clubs }]}
            rowKey={(c) => c.name}
            rowLabel={(c) => c.name}
            isHighlighted={(c) => c.urc}
            mode={mode}
            loading={loading}
          />
          </div>
        ))}

      {view === 'geral' &&
        (all.length === 0 && !loading ? (
          <EmptyState
            title="Classificação geral por sincronizar"
            text={
              isSupabaseConfigured
                ? 'Aparece depois de o administrador atualizar as classificações a partir do site oficial.'
                : 'Indisponível em modo de demonstração.'
            }
          />
        ) : (
          <div className="space-y-3">
            <Filters
              escaloes={general.escaloes}
              escalao={general.escalao}
              onEscalao={general.setEscalao}
              query={general.query}
              onQuery={general.setQuery}
            />
            <p className="t-small text-[var(--text-2)]">
              {courseNote}
              {all.some((a) => a.provaPoints !== undefined)
                ? ' Lugar no escalão e pontos da geral oficial do Troféu, que só conta equipas e individuais de Cascais (quem não conta aparece com –); por baixo, os da prova quando são diferentes.'
                : ''}
            </p>
            <Count shown={general.filtered.length} total={all.length} />
            <StandingsTable
              caption={`Classificação geral da prova ${stageNumber(stage)}, todos os clubes, por escalão`}
              columns={athleteColumns(true)}
              groups={groupByEscalao(general.filtered)}
              showGroupHeaders
              rowKey={(a) => `${a.escalao}|${a.pos}|${a.name}|${a.club}`}
              rowLabel={(a) => a.name}
              isHighlighted={(a) => a.urc}
              mode={mode}
              loading={loading}
              empty={<p className="t-small text-[var(--text-2)] py-3">Nenhum atleta corresponde à pesquisa.</p>}
            />
          </div>
        ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Classificação geral individual da época, todos os clubes
// ---------------------------------------------------------------------------

export const GeneralStandingsPanel: React.FC<{ season: TrofeuSeasonData; isDesktop: boolean; officialPdf?: string }> = ({
  season,
  isDesktop,
  officialPdf,
}) => {
  const remote = useRemote<TrofeuPublicGeneralAthlete[]>(season.season, () => fetchGeneralStandings(season.season))
  const rows = remote.status === 'ready' ? remote.data ?? [] : []
  const bibs = useSeasonBibs(season)
  const f = useFiltered(rows, bibs)
  const loading = remote.status === 'loading' && isSupabaseConfigured
  const stageCodes = useMemo(() => {
    if (!isDesktop) return []
    const set = new Set<string>()
    for (const r of rows) for (const k of Object.keys(r.pts)) set.add(k)
    return [...set].sort((a, b) => stageNumber(a) - stageNumber(b))
  }, [rows, isDesktop])
  // Provas que a época já tem mas a geral oficial do Troféu ainda não publicou
  const notYetInGeneral = useMemo(() => {
    if (!rows.some((r) => r.pts_prova)) return []
    const inGeneral = new Set<string>()
    for (const r of rows) for (const k of Object.keys(r.pts)) inGeneral.add(k)
    const inSeason = new Set<string>()
    for (const c of season.club_standings) for (const k of Object.keys(c.points_per_stage)) inSeason.add(k)
    return [...inSeason].filter((k) => !inGeneral.has(k)).sort((a, b) => stageNumber(a) - stageNumber(b))
  }, [rows, season.club_standings])

  if (remote.status === 'error') {
    return (
      <p className="t-small t-strong text-[var(--danger)]" role="alert">
        Não foi possível ler a classificação geral. Verifica a ligação e tenta outra vez.
      </p>
    )
  }
  if (rows.length === 0 && !loading && season.status !== 'open' && officialPdf) {
    // Épocas terminadas sem a geral completa na app: a classificação oficial está no PDF do Troféu
    return (
      <div className="space-y-3">
        <p className="t-body text-[var(--text-1)]">
          A app só tem a classificação completa de todos os clubes das épocas sincronizadas. A desta época está no documento oficial.
        </p>
        <a
          href={officialPdf}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 min-h-11 t-body t-strong text-[var(--link)] underline underline-offset-4"
        >
          <FileText className="w-4 h-4" aria-hidden="true" /> Classificação individual oficial {season.season} (PDF)
          <Globe className="w-4 h-4" aria-hidden="true" />
        </a>
      </div>
    )
  }
  if (rows.length === 0 && !loading) {
    return (
      <EmptyState
        title="Classificação geral por sincronizar"
        text={
          isSupabaseConfigured
            ? 'Aparece depois de o administrador atualizar as classificações a partir do site oficial.'
            : 'Indisponível em modo de demonstração.'
        }
      />
    )
  }

  const columns: StandingsColumn<TrofeuPublicGeneralAthlete>[] = [
    { id: 'pos', header: 'Lugar', render: (a) => <RankBadge pos={a.pos} highlight={a.urc} />, className: 'st-col-pos' },
    { id: 'name', header: 'Atleta', rowHeader: true, render: (a) => <NameCell name={a.name} club={a.club} urc={a.urc} bib={bibForName(bibs, a.name)} /> },
    ...stageCodes.map<StandingsColumn<TrofeuPublicGeneralAthlete>>((code) => ({
      id: code,
      header: <StageHeader code={code} />,
      title: `Etapa ${stageNumber(code)}`,
      align: 'right',
      render: (a) => {
        if (a.pts[code] === undefined) return <span className="st-dash" aria-label="sem pontos">–</span>
        const note = otherValue('prova', a.pts_prova?.[code], a.pts[code])
        return (
          <span className="st-stage">
            <span className="t-num">{a.pts[code]}</span>
            {note && <span className="st-stage-prova t-num">{note}</span>}
          </span>
        )
      },
    })),
    { id: 'stages', header: 'Provas', align: 'right', render: (a) => <span className="t-num">{a.stages}</span> },
    { id: 'total', header: 'Pontos', align: 'right', render: (a) => <span className="st-pts">{a.total}</span> },
  ]

  return (
    <div className="space-y-3">
      <p className="t-small text-[var(--text-2)]">
        {rows.some((r) => r.pts_prova)
          ? 'Classificação geral oficial do Troféu: lugar acumulado no escalão, só com equipas e individuais de Cascais. Os da U.R. Charneca aparecem destacados. Por baixo dos pontos de cada prova, os da classificação da prova quando são diferentes.'
          : 'Lugar acumulado no escalão, com atletas de todos os clubes. Os da U.R. Charneca aparecem destacados.'}
        {notYetInGeneral.length > 0 &&
          ` ${notYetInGeneral.length === 1 ? 'A prova' : 'As provas'} ${notYetInGeneral.map(stageNumber).join(', ')} ainda não ${notYetInGeneral.length === 1 ? 'está' : 'estão'} na geral oficial: ${notYetInGeneral.length === 1 ? 'entra' : 'entram'} quando o Troféu a publicar.`}
      </p>
      <Filters escaloes={f.escaloes} escalao={f.escalao} onEscalao={f.setEscalao} query={f.query} onQuery={f.setQuery} />
      <Count shown={f.filtered.length} total={rows.length} />
      <StandingsTable
        caption={`Classificação geral individual, época ${season.season}, todos os clubes, por escalão`}
        columns={columns}
        groups={groupByEscalao(f.filtered)}
        showGroupHeaders
        rowKey={(a) => `${a.escalao}|${a.pos}|${a.name}|${a.club}`}
        rowLabel={(a) => a.name}
        isHighlighted={(a) => a.urc}
        mode={isDesktop ? 'box' : 'page'}
        loading={loading}
        empty={<p className="t-small text-[var(--text-2)] py-3">Nenhum atleta corresponde à pesquisa.</p>}
      />
    </div>
  )
}
