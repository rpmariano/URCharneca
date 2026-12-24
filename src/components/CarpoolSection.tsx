import React, { useEffect, useMemo, useState } from 'react'
import { useApp } from '../context/AppContext'
import { fetchTeamDirectory } from '../services/teamService'
import type { RaceRegistration } from '../types'
import { carpoolRow, type TeamContacts } from '../utils/carpool'
import { CallButton } from './CallButton'
import { PersonAvatar } from './PersonAvatar'
import { SectionTitle } from './ui'

/** Telefones dos adultos da equipa, os mesmos da página Equipa. `null` enquanto não se sabem (a carregar ou sem rede). */
function useTeamContacts(enabled: boolean): TeamContacts | null {
  const { profiles } = useApp()
  const [remote, setRemote] = useState<TeamContacts | null | 'demo'>(null)
  useEffect(() => {
    if (!enabled) return
    let alive = true
    fetchTeamDirectory().then(
      (members) => alive && setRemote(members ? new Map(members.map((m) => [m.id, m])) : 'demo'),
      // Sem a lista ficam os nomes, sem botão para ligar
      () => alive && setRemote(null)
    )
    return () => {
      alive = false
    }
  }, [enabled])
  const local = useMemo<TeamContacts>(() => new Map(profiles.map((p) => [p.id, { name: p.name, phone: p.is_minor_account ? null : p.phone }])), [profiles])
  return remote === 'demo' ? local : remote
}

/** Boleias entre colegas: quem dá e quem precisa, com o botão para ligar e combinar (até ao dia da prova). */
export const CarpoolSection: React.FC<{ offers: RaceRegistration[]; needs: RaceRegistration[]; isPast: boolean }> = ({ offers, needs, isPast }) => {
  const { currentUser } = useApp()
  const any = offers.length + needs.length > 0
  const contacts = useTeamContacts(any && !isPast)
  if (!any) return null
  const group = (title: string, regs: RaceRegistration[]) =>
    regs.length > 0 && (
      <div>
        <h3 className="pb-1.5 t-body t-strong text-[var(--text-1)]">{title}</h3>
        <ul className="rule-list m-0 p-0 list-none">
          {regs.map((r) => {
            const row = carpoolRow(r, currentUser.id, isPast ? null : contacts)
            return (
              <li key={r.id} className="flex items-center gap-3 min-h-14 py-2">
                <PersonAvatar id={r.dependent_id || r.athlete_id} name={r.athlete_name} child={r.is_dependent} />
                <span className="min-w-0 flex-1">
                  <span className="block t-body t-strong text-[var(--text-1)] break-words">{r.athlete_name}</span>
                  {row.detail && <span className="block t-small text-[var(--text-2)]">{row.detail}</span>}
                </span>
                {row.call && <CallButton name={row.call.name} phone={row.call.phone} />}
              </li>
            )
          })}
        </ul>
      </div>
    )
  return (
    <section className="py-6 space-y-4">
      <SectionTitle title="Boleias entre colegas" />
      {group('Dão boleia', offers)}
      {group('Precisam de boleia', needs)}
    </section>
  )
}
