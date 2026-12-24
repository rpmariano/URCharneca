import React, { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { REG_STATUS_LABELS, type RaceRegistration } from '../types'
import { croquiTimesHold, startOfRegistration } from '../utils/escalaoStart'
import { computeVanAllocation, formatDayMonth, formatShortDate } from '../utils/formatters'
import { raceDisplayTitle, tidyText } from '../utils/display'
import { vanWait } from '../utils/transport'
import { dayPlan, type NextItem } from '../utils/nextForMe'
import { RsvpButtons, countdownLabel } from './ActivityItems'
import { Button, DateBlock, HeroTag } from './ui'

const titleOf = (i: NextItem) => (i.kind === 'race' ? raceDisplayTitle(i.race) : tidyText(i.event.title))
const placeOf = (i: NextItem) => tidyText(i.kind === 'race' ? i.race.location : i.event.location)

/** Estado das minhas inscrições na prova: "Inscrito", ou com o nome quando é de uma criança a cargo. Diz também se espera lugar na carrinha. */
const regLabels = (i: Extract<NextItem, { kind: 'race' }>, userId: string, all: RaceRegistration[]) => {
  const van = computeVanAllocation(i.race, all.filter((r) => r.race_id === i.id))
  return i.regs.flatMap((r) => {
    const child = r.is_dependent && r.dependent_id !== userId ? `${r.athlete_name.split(' ')[0]}: ` : ''
    const wait = vanWait(van, r.id)
    return [`${child}${REG_STATUS_LABELS[r.status].label}`, ...(wait > 0 ? [`${child || 'Carrinha: '}${wait}.º em espera${child ? ' na carrinha' : ''}`] : [])]
  })
}

/**
 * "A seguir para ti": o primeiro bloco do Explorar. Mostra o próximo treino, evento ou prova da pessoa (com a
 * resposta ou o estado à mão) e, por baixo, a próxima atividade do outro tipo.
 */
export const NextForMe: React.FC<{ first: NextItem; then?: NextItem; desktop: boolean; onOpenRace: (id: string) => void }> = ({
  first,
  then,
  desktop,
  onOpenRace,
}) => {
  const { currentUser, registrations, youthAthletes } = useApp()
  const navigate = useNavigate()
  const open = (i: NextItem) => (i.kind === 'race' ? onOpenRace(i.id) : navigate(`/evento/${i.id}`))
  const countdown = countdownLabel(first.date)
  const text = desktop ? 'text-[17px]' : 'text-[15px]'

  // A hora da prova é a da primeira partida: com o croqui, usa-se também a da própria pessoa
  const startFor = (i: NextItem) => {
    const own = i.kind === 'race' ? i.regs.find((r) => !r.is_dependent || r.dependent_id === currentUser.id) : undefined
    return i.kind === 'race' && own ? startOfRegistration(i.race.croqui_starts, own, currentUser.gender)?.time : undefined
  }
  // Croqui e hora da prova não batem certo: mostram-se as duas, para ninguém chegar depois da partida
  const inDoubt = (i: NextItem) => i.kind === 'race' && !croquiTimesHold(i.race)
  const thenStart = then && startFor(then)
  const thenTime = then && (thenStart && inDoubt(then) ? `${then.time.slice(0, 5)} (croqui: ${thenStart})` : (thenStart ?? then.time.slice(0, 5)))

  // O que decide a que horas se sai de casa: carrinha, encontro e partida de cada um, incluindo as crianças a cargo
  const plan = useMemo(() => {
    if (first.kind !== 'race') return undefined
    const van = computeVanAllocation(first.race, registrations.filter((r) => r.race_id === first.id))
    return dayPlan(first.race, first.regs, {
      userId: currentUser.id,
      genderOf: (r) => (r.is_dependent && r.dependent_id !== currentUser.id ? youthAthletes.find((c) => c.id === r.dependent_id)?.gender : currentUser.gender),
      waiting: (r) => vanWait(van, r.id) > 0,
    })
  }, [first, registrations, youthAthletes, currentUser.id, currentUser.gender])

  return (
    <section aria-labelledby="next-for-me-h" className={`block-blue on-blue ${desktop ? 'px-10 pt-7 pb-8 mt-6 mx-0' : 'px-5 pt-4 pb-5'}`}>
      <h2 id="next-for-me-h" className="t-heading text-[var(--hdr-fg)] pb-3">
        A seguir para ti
      </h2>
      <div className={`flex items-stretch ${desktop ? 'gap-7' : 'gap-4'}`}>
        <DateBlock date={first.date} size={desktop ? 'xl' : 'hero'} />
        <div className={`min-w-0 flex flex-col justify-center ${desktop ? 'gap-3' : 'gap-1.5'}`}>
          <h3 className={`t-title text-[var(--hdr-fg)] break-words ${desktop ? '!text-[44px] !leading-none' : '!text-[26px] !font-extrabold'}`}>{titleOf(first)}</h3>
          <p className={`${text} leading-[1.4] text-[var(--hdr-fg)]`}>
            <strong>
              {countdown || formatShortDate(first.date).split(',')[0]}, {first.time.slice(0, 5)}
            </strong>
            . {placeOf(first)}
          </p>
          {first.kind === 'race' && (
            <span className="flex flex-wrap gap-1.5">
              {regLabels(first, currentUser.id, registrations).map((l, n) => (
                <HeroTag key={`${n}-${l}`}>{l}</HeroTag>
              ))}
            </span>
          )}
        </div>
      </div>
      {plan && plan.rows.length > 0 && (
        <ul aria-label="Horas a saber" className={`list-none p-0 m-0 ${desktop ? 'mt-6 max-w-[640px]' : 'mt-4'} ${text} leading-[1.35] text-[var(--hdr-fg)]`}>
          {plan.rows.map((r) => (
            <li key={`${r.time}-${r.text}`} className="flex gap-3 py-1.5 border-t border-[#ffffff]/30">
              <span className="shrink-0 w-[3.2em] t-num font-bold">{r.time}</span>
              <span className="min-w-0 break-words">{r.text}</span>
            </li>
          ))}
        </ul>
      )}
      {plan?.doubts.map((d) => (
        <p key={d} className={`mt-3 ${text} font-bold text-[var(--hdr-fg)]`}>
          {d}
        </p>
      ))}
      <div className={desktop ? 'mt-6 max-w-[420px] space-y-2' : 'mt-4 space-y-2'}>
        {first.kind === 'race' ? (
          <Button variant="inverse" size="lg" block onClick={() => open(first)}>
            Ver a prova
          </Button>
        ) : (
          <>
            <RsvpButtons event={first.event} fill />
            {/* Ligação, e não botão branco: confundia-se com a resposta escolhida, que também é branca */}
            <button
              type="button"
              onClick={() => open(first)}
              className={`min-h-11 inline-flex items-center gap-1 font-bold ${text} text-[var(--hdr-fg)] underline underline-offset-4 cursor-pointer`}
            >
              {first.event.type === 'training' ? 'Ver o treino' : 'Ver o evento'}
              <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>
          </>
        )}
      </div>
      {then && (
        <button
          type="button"
          onClick={() => open(then)}
          className={`w-full mt-3 pt-3 border-t border-[#ffffff]/30 min-h-11 flex items-center gap-3 text-left cursor-pointer ${text} text-[var(--hdr-fg)] hover:underline underline-offset-4`}
        >
          <span className="flex-1 min-w-0">
            <span className="block font-bold">
              Depois, {Number(formatDayMonth(then.date).day)} {formatDayMonth(then.date).month.toLowerCase()} às {thenTime}: {titleOf(then)}
            </span>
            {then.kind === 'race' && <span className="block">{regLabels(then, currentUser.id, registrations).join(' · ')}</span>}
          </span>
          <ChevronRight className="w-5 h-5 shrink-0" aria-hidden="true" />
        </button>
      )}
      {/* Este treino ou evento não se repete nas secções de baixo: a resposta dá-se aqui */}
      {then?.kind === 'event' && (
        <div className={desktop ? 'mt-3 max-w-[420px]' : 'mt-2'}>
          <RsvpButtons event={then.event} fill />
        </div>
      )}
    </section>
  )
}
