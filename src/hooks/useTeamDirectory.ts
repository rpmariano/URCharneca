import { useEffect, useMemo, useState } from 'react'
import { useApp } from '../context/AppContext'
import { fetchTeamDirectory } from '../services/teamService'
import type { TeamMember } from '../utils/teamDirectory'

export type TeamDirectory = { status: 'loading' | 'error'; members: null } | { status: 'ready'; members: TeamMember[] }

type Remote = { status: 'loading' | 'error' | 'demo' } | { status: 'ready'; members: TeamMember[] }

/** Pedir a lista, esperar pela rede ou não fazer nada: com a lista já carregada, não se volta a pedir (e a perder). */
export const directoryStep = (enabled: boolean, status: Remote['status']): 'load' | 'wait' | 'idle' =>
  !enabled || status === 'ready' || status === 'demo' ? 'idle' : status === 'error' ? 'wait' : 'load'

/** A lista da equipa (página Equipa, boleias). Sem rede fica em erro e volta a tentar quando a ligação regressa. */
export function useTeamDirectory(enabled = true): TeamDirectory {
  const { profiles, youthAthletes } = useApp()
  const [remote, setRemote] = useState<Remote>({ status: 'loading' })
  const step = directoryStep(enabled, remote.status)

  useEffect(() => {
    if (step === 'idle') return
    let alive = true
    const load = () =>
      fetchTeamDirectory().then(
        (members) => alive && setRemote(members ? { status: 'ready', members } : { status: 'demo' }),
        () => alive && setRemote({ status: 'error' })
      )
    if (step === 'wait') window.addEventListener('online', load)
    else void load()
    return () => {
      alive = false
      window.removeEventListener('online', load)
    }
  }, [step])

  // Modo de demonstração (sem servidor): os dados locais. Com servidor, só a lista da função: os perfis locais de um
  // atleta são apenas o dele
  return useMemo<TeamDirectory>(() => {
    if (remote.status === 'ready') return remote
    if (remote.status !== 'demo') return { status: remote.status, members: null }
    return {
      status: 'ready',
      members: [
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
    }
  }, [remote, profiles, youthAthletes])
}
