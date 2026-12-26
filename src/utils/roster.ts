import type { Race, RaceRegistration } from '../types'
import { BIB_STATUS_LABELS } from '../types'
import { isDistanceTbd } from './display'
import { registeredDistance } from './escalaoStart'

export interface RosterGroup {
  title: string
  /** O que falta saber deste grupo, por baixo do título. */
  note?: string
  regs: RaceRegistration[]
}

const TBD_NOTE = 'Distância por confirmar'

/**
 * Inscritos separados por distância. Enquanto não se sabe, o texto provisório de adultos e crianças é diferente ("A
 * confirmar (croqui ainda não publicado)", "A confirmar") e não diz quem é quem: separam-se por "Adultos" e "Crianças".
 */
export function rosterGroups(race: Race, regs: readonly RaceRegistration[]): RosterGroup[] {
  const known = new Map<string, RaceRegistration[]>()
  const adults: RaceRegistration[] = []
  const children: RaceRegistration[] = []
  for (const r of regs) {
    const distance = registeredDistance(race, r)
    // "10 km (a confirmar)" já diz qual é a prova da pessoa: só o texto sem números é provisório
    if (!distance.trim() || (isDistanceTbd([distance]) && !/\d/.test(distance))) (r.is_dependent ? children : adults).push(r)
    else known.set(distance, [...(known.get(distance) ?? []), r])
  }
  const groups: RosterGroup[] = [...known].map(([title, list]) => ({ title, regs: list }))
  // Sem crianças inscritas, "Adultos" não distingue nada: basta dizer o que falta
  if (!regs.some((r) => r.is_dependent)) return adults.length > 0 ? [...groups, { title: TBD_NOTE, regs: adults }] : groups
  if (adults.length > 0) groups.push({ title: 'Adultos', note: TBD_NOTE, regs: adults })
  if (children.length > 0) groups.push({ title: 'Crianças', note: TBD_NOTE, regs: children })
  return groups
}

/** O dorsal numa frase: "dorsal 1129 entregue". O estado (no clube, entregue) só interessa ao administrador. */
export function bibText(reg: Pick<RaceRegistration, 'bib_number' | 'bib_status'>, admin: boolean): string {
  const state = admin && reg.bib_status !== 'pending' ? BIB_STATUS_LABELS[reg.bib_status].short.toLowerCase() : ''
  return reg.bib_number || state ? ['dorsal', reg.bib_number, state].filter(Boolean).join(' ') : ''
}
