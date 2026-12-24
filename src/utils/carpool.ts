import type { RaceRegistration } from '../types'
import type { TeamMember } from './teamDirectory'

/**
 * Uma linha das boleias: a nota por baixo do nome e a quem ligar. Por uma criança atende o adulto que a inscreveu; por
 * um jovem com conta própria (a lista não dá o telefone dele), um dos responsáveis. Sem botão para a própria pessoa,
 * nem quando não há telefone na ficha. `members` a `null`: a lista da equipa ainda não chegou.
 */
export function carpoolRow(
  reg: Pick<RaceRegistration, 'athlete_id' | 'dependent_id' | 'is_dependent' | 'transport_mode' | 'carpool_seats'>,
  userId: string,
  members: readonly TeamMember[] | null
): { detail: string; call?: { name: string; phone: string } } {
  const seats = reg.transport_mode === 'carpool_offer' ? reg.carpool_seats : undefined
  const offer = seats ? `Leva até ${seats} ${seats === 1 ? 'pessoa' : 'pessoas'}` : ''
  const note = (text: string) => [offer, text].filter(Boolean).join('. ')
  if (!members || reg.athlete_id === userId || reg.dependent_id === userId) return { detail: offer }

  const person = members.find((m) => m.id === reg.athlete_id)
  // Os responsáveis vêm só pelo nome: com dois adultos de nome igual, não se arrisca a ligar ao errado
  const guardians = person?.kind === 'child' ? (person.guardians ?? []) : []
  const byName = guardians.map((name) => members.filter((m) => m.kind === 'adult' && m.name === name)).flatMap((found) => (found.length === 1 ? found : []))
  if (byName.some((m) => m.id === userId)) return { detail: offer }

  const contact = person?.kind === 'child' ? (byName.find((m) => m.phone?.trim()) ?? byName[0]) : person
  const adult = contact?.name ?? guardians[0]
  if (!adult) return { detail: note('Sem contacto na lista da equipa') }
  const other = person?.kind === 'child' || (reg.is_dependent && reg.dependent_id !== reg.athlete_id)
  // Só se sabe o nome (repetido na equipa ou fora da lista): não se diz que falta o telefone
  if (!contact) return { detail: note(`A cargo de ${adult}`) }
  const phone = contact.phone?.trim()
  if (!phone) return { detail: note(other ? `A cargo de ${adult}, sem telefone na ficha` : 'Sem telefone na ficha') }
  return { detail: note(other ? `Fala com ${adult}` : ''), call: { name: adult, phone } }
}
