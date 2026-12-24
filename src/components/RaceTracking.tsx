import React, { useEffect, useId, useRef, useState } from 'react'
import { Globe, MapPin } from 'lucide-react'
import type { RaceRegistration } from '../types'
import { useApp } from '../context/AppContext'
import { todayISO } from '../utils/dates'
import { canEditRegistrationTracking, canStartTracking, trackingServiceName } from '../utils/tracking'
import { Button, SectionTitle, inputClass } from './ui'
import { PersonAvatar } from './PersonAvatar'

const firstNameOf = (name: string) => name.split(' ')[0]

/** Ligação externa partilhada por um atleta: abre sempre noutro separador, sem passar referência. */
const TrackingLink: React.FC<{ url: string; label: string }> = ({ url, label }) => (
  <a
    href={url}
    target="_blank"
    rel="noopener noreferrer"
    aria-label={label}
    className="inline-flex items-center gap-1.5 min-h-11 px-3 t-small t-strong border-2 border-[var(--text-1)] text-[var(--text-1)] hover:bg-[var(--surface-raised)] whitespace-nowrap"
  >
    Abrir <Globe className="w-4 h-4" aria-hidden="true" />
  </a>
)

/**
 * Na minha inscrição: partilhar (ou trocar, ou remover) a ligação para me acompanharem em direto.
 * A ligação vem de uma app de partilha (Strava Beacon, Garmin LiveTrack, Google Maps) e costuma ser
 * criada no dia da prova, por isso não depende do prazo de inscrição.
 */
export const TrackingEditor: React.FC<{ reg: RaceRegistration; isChild: boolean; raceDate: string }> = ({ reg, isChild, raceDate }) => {
  const { setRegistrationTracking, showToast, currentUser, isAdminView, youthAthletes } = useApp()
  const [open, setOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  // Ao abrir, o foco vai para o campo; ao fechar, volta para o bloco (o botão usado deixa de existir)
  const wasOpen = useRef(false)
  useEffect(() => {
    if (open) inputRef.current?.focus()
    else if (wasOpen.current) wrapRef.current?.focus()
    wasOpen.current = open
  }, [open])
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  // Acabou de retirar a ligação: até à véspera não há botão, e o bloco não pode sumir debaixo dos dedos
  const [removed, setRemoved] = useState(false)
  const id = useId()
  const who = firstNameOf(reg.athlete_name)

  const save = (next: string) => {
    const res = setRegistrationTracking(reg.id, next)
    if (!res.success) {
      setError(res.message)
      return
    }
    setError('')
    setOpen(false)
    setValue('')
    setRemoved(!next)
    showToast(res.message, 'success')
    // "Remover" não passa pelo editor aberto: o botão desaparece, por isso o foco vai para o bloco
    window.setTimeout(() => wrapRef.current?.focus(), 0)
  }

  const child = youthAthletes.find((y) => y.id === (reg.dependent_id ?? reg.athlete_id))
  if (!canEditRegistrationTracking(reg, currentUser.id, isAdminView, child?.associated_adult_ids)) {
    // Inscrição de outra pessoa: só se vê a ligação, se existir
    return reg.tracking_url ? (
      <div className="pl-[60px]">
        <TrackingLink url={reg.tracking_url} label={`Abrir a ligação em direto de ${who} (abre noutro separador)`} />
      </div>
    ) : null
  }

  if (open) {
    return (
      <div className="pl-[60px] space-y-2">
        <label htmlFor={`${id}in`} className="block t-small t-strong text-[var(--text-1)]">
          {isChild ? `Ligação para acompanharem ${who} em direto` : 'Ligação para te acompanharem em direto'}
        </label>
        <input
          id={`${id}in`}
          ref={inputRef}
          type="url"
          inputMode="url"
          autoComplete="off"
          className={inputClass}
          placeholder="https://"
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            if (error) setError('')
          }}
          aria-describedby={`${id}hint${error ? ` ${id}err` : ''}`}
          aria-invalid={error ? true : undefined}
        />
        <p id={`${id}hint`} className="t-small text-[var(--text-2)]">
          Cola a ligação do Strava Beacon, do Garmin LiveTrack ou da partilha de localização do Google Maps. Fica visível para a equipa até ao dia da prova.
        </p>
        {error && (
          <p id={`${id}err`} role="alert" className="t-small t-strong text-[var(--danger)]">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => save(value)} disabled={!value.trim()}>
            Guardar ligação
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              setOpen(false)
              setError('')
              setValue('')
            }}
          >
            Cancelar
          </Button>
        </div>
      </div>
    )
  }

  if (reg.tracking_url) {
    return (
      <div ref={wrapRef} tabIndex={-1} role="group" aria-label={`Ligação em direto de ${who}`} className="pl-[60px] space-y-2">
        <p className="t-small text-[var(--text-1)]">
          <span className="t-strong">Em direto:</span> ligação de {trackingServiceName(reg.tracking_url)} partilhada com a equipa.
        </p>
        <div className="flex flex-wrap gap-2">
          <TrackingLink url={reg.tracking_url} label={`Abrir a ligação em direto de ${who} (abre noutro separador)`} />
          <Button
            size="sm"
            variant="secondary"
            aria-label={`Trocar a ligação em direto de ${who}`}
            onClick={() => {
              setValue(reg.tracking_url ?? '')
              setOpen(true)
            }}
          >
            Trocar
          </Button>
          <Button size="sm" variant="ghost" aria-label={`Remover a ligação em direto de ${who}`} onClick={() => save('')}>
            Remover
          </Button>
        </div>
      </div>
    )
  }

  if (!canStartTracking(raceDate, todayISO())) {
    return removed ? (
      <div ref={wrapRef} tabIndex={-1} role="group" aria-label={`Ligação em direto de ${who}`} className="pl-[60px]">
        <p className="t-small text-[var(--text-2)]">Ligação retirada. Podes partilhar outra na véspera da prova.</p>
      </div>
    ) : null
  }

  return (
    <div ref={wrapRef} tabIndex={-1} role="group" aria-label={`Ligação em direto de ${who}`} className="pl-[60px]">
      <Button size="sm" variant="secondary" aria-label={isChild ? `Partilhar ligação em direto de ${who}` : undefined} onClick={() => setOpen(true)}>
        <MapPin className="w-4 h-4" aria-hidden="true" /> Partilhar ligação em direto
      </Button>
    </div>
  )
}

/** Na página da prova: quem partilhou uma ligação para ser acompanhado em direto. */
export const LiveTrackingList: React.FC<{ regs: RaceRegistration[] }> = ({ regs }) => {
  const live = regs.filter((r) => r.tracking_url)
  if (live.length === 0) return null
  return (
    <section className="py-6 space-y-3" aria-labelledby="race-live-h">
      <div id="race-live-h">
        <SectionTitle title="Acompanhar em direto" count={live.length} />
      </div>
      <p className="t-small text-[var(--text-2)]">
        Ligações partilhadas pelos atletas. Abrem na app ou na página do serviço e só mostram a posição enquanto o atleta estiver a partilhar.
      </p>
      <ul className="rule-list m-0 p-0 list-none">
        {live.map((r) => (
          <li key={r.id} className="flex items-center gap-3 min-h-14 py-2">
            <PersonAvatar id={r.dependent_id || r.athlete_id} name={r.athlete_name} child={r.is_dependent} />
            <span className="min-w-0 flex-1">
              <span className="block t-body t-strong text-[var(--text-1)] truncate">{r.athlete_name}</span>
              <span className="block t-small text-[var(--text-2)] truncate">{trackingServiceName(r.tracking_url!)}</span>
            </span>
            <TrackingLink url={r.tracking_url!} label={`Abrir a ligação em direto de ${r.athlete_name} (abre noutro separador)`} />
          </li>
        ))}
      </ul>
    </section>
  )
}
