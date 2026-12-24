import React, { useEffect, useMemo, useState } from 'react'
import { Phone } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { AppHeader } from '../components/AppHeader'
import { PhotoSheet } from '../components/PhotoZoom'
import { Avatar, EmptyState, Segmented } from '../components/ui'
import { fetchTeamDirectory } from '../services/teamService'
import { seasonOf, todayISO } from '../utils/dates'
import { extraNickname, matchesMember, memberDorsal, telHref, type TeamMember } from '../utils/teamDirectory'
import { plural } from '../utils/formatters'

type Load = { status: 'loading' } | { status: 'error' } | { status: 'demo' } | { status: 'ready'; members: TeamMember[] }

/**
 * Equipa (/equipa): todos os elementos da equipa, com telefone e dorsal do Troféu, para qualquer atleta.
 * Pesquisa por nome, alcunha, escalão ou dorsal. As crianças aparecem sem telefone, com os responsáveis.
 */
export const TeamPage: React.FC = () => {
  const { profiles, youthAthletes } = useApp()
  const season = seasonOf(todayISO())
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<'adult' | 'child'>('adult')
  const [remote, setRemote] = useState<Load>({ status: 'loading' })
  const [zoom, setZoom] = useState<{ member: TeamMember; caption: string } | null>(null)

  useEffect(() => {
    let alive = true
    fetchTeamDirectory().then(
      (members) => alive && setRemote(members ? { status: 'ready', members } : { status: 'demo' }),
      () => alive && setRemote({ status: 'error' })
    )
    return () => {
      alive = false
    }
  }, [])

  // Modo de demonstração (sem servidor): os dados locais
  const local = useMemo<TeamMember[]>(
    () => [
      ...profiles.filter((p) => !p.inactive).map((p) => ({
        kind: 'adult' as const,
        id: p.id,
        name: p.name,
        nickname: p.nickname,
        escalao: p.escalao,
        phone: p.is_minor_account ? null : p.phone || null,
        dorsal_trofeu: p.dorsal_trofeu,
        dorsais_trofeu: p.dorsais_trofeu,
        photo_url: p.photo_url,
      })),
      ...youthAthletes.filter((y) => !y.inactive).map((y) => ({
        kind: 'child' as const,
        id: y.id,
        name: y.name,
        escalao: y.escalao,
        dorsal_trofeu: y.dorsal_trofeu,
        dorsais_trofeu: y.dorsais_trofeu,
        photo_url: y.photo_url,
        guardians: y.associated_adult_ids.map((id) => profiles.find((p) => p.id === id)?.name).filter((n): n is string => Boolean(n)),
      })),
    ],
    [profiles, youthAthletes]
  )
  // Com servidor, só a lista da função: os perfis locais de um atleta são apenas o dele
  const all = remote.status === 'ready' ? remote.members : remote.status === 'demo' ? local : []
  const adults = all.filter((m) => m.kind === 'adult')
  const children = all.filter((m) => m.kind === 'child')
  const list = (group === 'adult' ? adults : children)
    .filter((m) => matchesMember(m, query, season))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt'))

  return (
    <div className="page-read px-5 pb-28 space-y-5">
      <AppHeader title="Equipa" className="-mx-5">
        <div className="px-5 pt-1 pb-5">
          <label className="flex flex-col gap-1.5 min-w-0">
            <span className="t-small t-strong text-[var(--hdr-fg)]">Pesquisar</span>
            <input
              type="search"
              inputMode="search"
              data-search
              className="w-full h-12 px-3.5 border-2 border-[#ffffff] bg-[#ffffff] t-body placeholder:text-[#4d5a70]"
              style={{ color: '#0d1726', outlineColor: '#ffffff' }}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nome, escalão ou dorsal"
            />
          </label>
        </div>
      </AppHeader>

      {/* Atletas / Crianças: botões retos por baixo do bloco azul, como os outros submenus */}
      <div className="-mx-5 !mt-0 px-5 py-3 border-b border-[var(--rule)]">
        <Segmented
          label="Grupo"
          value={group}
          onChange={setGroup}
          options={[
            { value: 'adult', label: `Atletas (${adults.length})` },
            { value: 'child', label: `Crianças (${children.length})` },
          ]}
        />
      </div>

      {remote.status === 'loading' ? (
        <p className="t-small text-[var(--text-2)]" role="status">
          A carregar a equipa…
        </p>
      ) : remote.status === 'error' ? (
        <EmptyState title="Não foi possível carregar a equipa" text="Verifica a ligação à internet e volta a abrir esta página." />
      ) : list.length === 0 ? (
        <EmptyState
          title="Ninguém encontrado"
          text={query.trim() ? `Nenhum resultado para "${query.trim()}".` : 'Ainda não há ninguém neste grupo.'}
          action={query.trim() ? 'Limpar pesquisa' : undefined}
          onAction={() => setQuery('')}
        />
      ) : (
        <>
          <p className="t-small text-[var(--text-2)]" role="status">
            {list.length} {plural(list.length, 'pessoa', 'pessoas')}
            {query.trim() ? ` para "${query.trim()}"` : ''}
          </p>
          <ul className="rule-list m-0 p-0 list-none">
            {list.map((m) => {
              const dorsal = memberDorsal(m, season)
              const detail = [m.escalao, dorsal ? `Dorsal ${dorsal}` : ''].filter(Boolean).join(' · ')
              return (
                <li key={`${m.kind}-${m.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-center py-3">
                  {/* Foto e nome: tocar abre a foto em grande (se houver) */}
                  <ZoomTarget
                    photo={m.photo_url || undefined}
                    onOpen={() => setZoom({ member: m, caption: detail })}
                  >
                    <Avatar name={m.name} photo={m.photo_url || undefined} child={m.kind === 'child'} size={44} />
                    <span className="block min-w-0">
                      <span className="block t-body t-strong text-[var(--text-1)] break-words">
                        {m.name}
                        {extraNickname(m) && <span className="font-normal text-[var(--text-2)]"> ({extraNickname(m)})</span>}
                      </span>
                      {/* Escalão e dorsal em linhas próprias: com o botão do telefone ao lado, uma linha só cortava o dorsal */}
                      {m.escalao && <span className="block t-small text-[var(--text-2)] truncate">{m.escalao}</span>}
                      {dorsal && <span className="block t-small t-strong text-[var(--text-1)] t-num">Dorsal {dorsal}</span>}
                      {m.kind === 'child' && (
                        <span className="block t-small text-[var(--text-2)]">
                          {m.guardians && m.guardians.length > 0 ? `Responsáveis: ${m.guardians.join(' e ')}` : 'Sem responsável associado'}
                        </span>
                      )}
                    </span>
                  </ZoomTarget>
                  {m.phone ? (
                    <a
                      href={telHref(m.phone)}
                      className="min-h-11 min-w-11 px-2.5 sm:px-3 inline-flex items-center justify-center gap-1.5 border-2 border-[var(--text-1)] t-small t-strong text-[var(--text-1)] whitespace-nowrap pressable"
                      aria-label={`Ligar a ${m.name}, ${m.phone}`}
                    >
                      <Phone className="w-5 h-5 sm:w-4 sm:h-4" aria-hidden="true" />
                      {/* No telemóvel só o ícone: o número tirava espaço ao nome e aparece ao tocar */}
                      <span className="t-num hidden sm:inline">{m.phone}</span>
                    </a>
                  ) : (
                    <span className="t-small text-[var(--text-3)] hidden sm:inline">{m.kind === 'child' ? '' : 'Sem telefone'}</span>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
      {zoom?.member.photo_url && (
        <PhotoSheet name={zoom.member.name} photo={zoom.member.photo_url} caption={zoom.caption || undefined} onClose={() => setZoom(null)} />
      )}
    </div>
  )
}

/** Avatar + nome: com foto é um botão que a abre em grande; sem foto é só texto. */
const ZoomTarget: React.FC<{ photo?: string; onOpen: () => void; children: React.ReactNode }> = ({ photo, onOpen, children }) =>
  photo ? (
    // Sem aria-label: o leitor de ecrã lê o nome, o escalão e o dorsal, mais o aviso "ver foto"
    <button type="button" onClick={onOpen} className="row-link min-w-0 grid grid-cols-[44px_minmax(0,1fr)] gap-3 items-center text-left cursor-zoom-in">
      {children}
      <span className="sr-only"> (ver foto em grande)</span>
    </button>
  ) : (
    <div className="min-w-0 grid grid-cols-[44px_minmax(0,1fr)] gap-3 items-center">{children}</div>
  )
