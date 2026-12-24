import type { Race, RaceRegistration, TransportMode } from '../types'
import { TRANSPORT_LABELS } from '../types'
import { tidyText } from './display'
import { computeVanAllocation, vanRequestTime, type VanAllocationResult } from './formatters'

/** Formas de ir a uma prova. Uma criança não leva carro, por isso não pode dar boleia. */
export function transportOptions(race: Pick<Race, 'van_available'>, child = false): TransportMode[] {
  const base: TransportMode[] = ['own_transport', 'meeting_point', ...(child ? [] : (['carpool_offer'] as const)), 'carpool_need']
  return race.van_available ? ['van_roundtrip', 'van_return_only', ...base] : base
}

/** Transporte com que o formulário abre: a criança cujo adulto dá boleia vai no carro dele. */
export const startingTransport = (mode: TransportMode, child = false): TransportMode => (child && mode === 'carpool_offer' ? 'own_transport' : mode)

/**
 * Transporte marcado no formulário de uma pessoa: o que ela escolheu, o da inscrição que já tem ou, enquanto ninguém
 * mexer, o que se propõe (`proposed`: para uma criança a cargo, o que o adulto acabou de escolher para si).
 */
export const formTransport = (
  picked: TransportMode | undefined,
  existing: TransportMode | undefined,
  proposed: TransportMode,
  child = false
): TransportMode => startingTransport(picked ?? existing ?? proposed, child)

/** Nome da opção; a de uma criança a cargo fala dela, e não de quem preenche. */
export function transportLabel(mode: TransportMode, aboutChild = false): string {
  if (aboutChild && mode === 'own_transport') return 'Vai por meios próprios'
  if (aboutChild && mode === 'carpool_need') return 'Precisa de boleia'
  return TRANSPORT_LABELS[mode].label
}

const HELP: Record<Exclude<TransportMode, 'meeting_point' | 'own_transport'>, string> = {
  van_roundtrip: 'Vais e voltas na carrinha do clube. Os lugares são dados por ordem de inscrição; os restantes ficam em lista de espera.',
  van_return_only: 'Vais por ti e voltas na carrinha do clube (ocupa um lugar).',
  carpool_offer: 'Vais de carro e levas colegas: indica os lugares livres.',
  carpool_need: 'Precisas de boleia de um colega: aparece na lista de quem pede boleia.',
}

const CHILD_HELP: Partial<typeof HELP> = {
  van_roundtrip: 'Vai e volta na carrinha do clube. Os lugares são dados por ordem de inscrição; os restantes ficam em lista de espera.',
  van_return_only: 'Vai contigo e volta na carrinha do clube (ocupa um lugar).',
  carpool_need: 'Precisa de boleia de um colega: aparece na lista de quem pede boleia.',
}

/** Hora e local do encontro, ou o que ainda falta marcar. */
function meetingHelp(race: Pick<Race, 'meeting_point' | 'meeting_time'>, aboutChild: boolean): string {
  const time = race.meeting_time?.slice(0, 5)
  const place = tidyText(race.meeting_point).trim().replace(/\.$/, '')
  if (!time && !place) return 'O encontro ainda não está marcado. A hora e o local aparecem na página da prova.'
  const when = time ? `${aboutChild ? 'Encontra' : 'Encontras'} a equipa às ${time}.` : 'A hora do encontro ainda não está marcada.'
  return `${when} ${place ? `Local: ${place}.` : 'O local ainda não está marcado.'}`
}

/** O que a opção escolhida significa nesta prova. */
export function transportHelp(mode: TransportMode, race: Pick<Race, 'van_available' | 'meeting_point' | 'meeting_time'>, aboutChild = false): string {
  if (mode === 'meeting_point') return meetingHelp(race, aboutChild)
  // Só se fala da carrinha quando há uma
  if (mode === 'own_transport') return race.van_available ? `Tratas tu do transporte: não ${aboutChild ? 'ocupa' : 'ocupas'} lugar na carrinha.` : 'Tratas tu do transporte.'
  return (aboutChild && CHILD_HELP[mode]) || HELP[mode]
}

/** Lugar na lista de espera da carrinha (1 = o próximo a subir); 0 se não está à espera. */
export const vanWait = (van: VanAllocationResult, regId: string): number =>
  van.capacity > 0 ? van.waitlistPassengers.findIndex((r) => r.id === regId) + 1 : 0

/**
 * O que acontece se a inscrição for enviada assim: com lugar (`wait` 0) ou em que lugar da espera fica.
 * `null` se não pede carrinha ou se ainda não há lugares definidos.
 */
export function vanOutlook(race: Race, raceRegs: RaceRegistration[], existing: RaceRegistration | undefined, transport: TransportMode): { wait: number } | null {
  if (!race.van_available || !TRANSPORT_LABELS[transport]?.usesVanSeat) return null
  // Um pedido novo entra atrás de todos os que já existem
  const last = '9999-12-31T23:59:59Z'
  const id = existing?.id ?? 'pedido-novo'
  const mine = {
    ...existing,
    id,
    status: 'interested',
    transport_mode: transport,
    van_requested_at: existing ? vanRequestTime(existing, transport, last) : last,
  } as RaceRegistration
  const van = computeVanAllocation(race, [...raceRegs.filter((r) => r.id !== id), mine])
  return van.capacity > 0 ? { wait: vanWait(van, id) } : null
}

/** O lugar destas inscrições na carrinha, em poucas palavras; vazio se nenhuma a pediu. */
export function myVanText(van: VanAllocationResult, regs: RaceRegistration[]): string {
  if (van.capacity === 0) return ''
  const seated = regs.filter((r) => van.confirmedPassengers.some((p) => p.id === r.id)).length
  const waits = regs.map((r) => vanWait(van, r.id)).filter((w) => w > 0)
  if (seated + waits.length === 0) return ''
  if (waits.length === 0) return seated === 1 ? 'Com lugar na carrinha' : `${seated} lugares na carrinha`
  if (seated === 0 && waits.length === 1) return `Carrinha: ${waits[0]}.º em espera`
  return seated === 0 ? `Carrinha: ${waits.length} em espera` : `${seated} na carrinha, ${waits.length} em espera`
}
