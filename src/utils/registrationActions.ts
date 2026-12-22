import type { RaceRegistration } from '../types'

/** Ações do admin sobre várias inscrições de uma vez. */
export type RegistrationAction = 'confirm' | 'bib_at_club' | 'bib_delivered'

/** A inscrição ainda precisa desta ação? Uma inscrição cancelada nunca precisa. */
export function needsAction(r: Pick<RaceRegistration, 'status' | 'bib_status'>, action: RegistrationAction): boolean {
  if (r.status === 'cancelled') return false
  if (action === 'confirm') return r.status === 'interested'
  if (action === 'bib_at_club') return r.bib_status === 'pending'
  return r.bib_status !== 'delivered'
}

/** Só os campos que a ação muda. */
export function actionPatch(action: RegistrationAction, pickupBy: string): Partial<RaceRegistration> {
  if (action === 'confirm') return { status: 'enrolled_by_admin' }
  if (action === 'bib_at_club') return { bib_status: 'at_club', bib_pickup_by: pickupBy }
  return { bib_status: 'delivered' }
}
