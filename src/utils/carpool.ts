import type { RaceRegistration } from '../types'

/** Nome e telefone de cada adulto da equipa, por id da ficha. */
export type TeamContacts = ReadonlyMap<string, { name: string; phone?: string | null }>

/**
 * Uma linha das boleias: a nota por baixo do nome e a quem ligar. Por uma criança atende o adulto que a inscreveu.
 * Sem botão para a própria pessoa, nem quando não há telefone na ficha. `contacts` a `null`: ainda não se sabem.
 */
export function carpoolRow(
  reg: Pick<RaceRegistration, 'athlete_id' | 'dependent_id' | 'is_dependent' | 'transport_mode' | 'carpool_seats'>,
  userId: string,
  contacts: TeamContacts | null
): { detail: string; call?: { name: string; phone: string } } {
  const seats = reg.transport_mode === 'carpool_offer' ? reg.carpool_seats : undefined
  const offer = seats ? `Leva até ${seats} ${seats === 1 ? 'pessoa' : 'pessoas'}` : ''
  const note = (text: string) => [offer, text].filter(Boolean).join('. ')
  if (reg.athlete_id === userId || reg.dependent_id === userId) return { detail: offer }
  const contact = contacts?.get(reg.athlete_id)
  if (!contact) return { detail: offer }
  const phone = contact.phone?.trim()
  // Um jovem com conta própria inscreve-se a si mesmo: não tem outro nome a mostrar
  const adult = reg.is_dependent && reg.dependent_id !== reg.athlete_id ? contact.name : ''
  if (!phone) return { detail: note(adult ? `A cargo de ${adult}, sem telefone na ficha` : 'Sem telefone na ficha') }
  return { detail: note(adult ? `Fala com ${adult}` : ''), call: { name: contact.name, phone } }
}
