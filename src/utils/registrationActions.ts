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

/** Pergunta antes de fazer, com a consequência; `null` se a ação não avisa ninguém (dorsais entregues). */
export function bulkConfirmText(action: RegistrationAction, n: number, where: string, pinned = false, races = 1): { title: string; details: string[]; confirmLabel: string } | null {
  const one = n === 1
  if (action === 'confirm') {
    return {
      title: `Confirmar ${n} ${one ? 'inscrição' : 'inscrições'}?`,
      details: [where, one ? 'O atleta recebe um alerta a dizer que está inscrito.' : 'Cada atleta recebe um alerta a dizer que está inscrito.'],
      confirmLabel: `Confirmar ${n}`,
    }
  }
  if (action === 'bib_at_club') {
    return {
      title: `Marcar ${n} ${one ? 'dorsal' : 'dorsais'} como no clube?`,
      details: [
        where,
        `${races > 1 ? `São publicados ${races} comunicados, um por prova,` : `É publicado um comunicado${pinned ? ' fixado' : ''}`} a toda a equipa e ${one ? 'o atleta recebe' : 'cada atleta recebe'} um alerta para levantar o dorsal.`,
      ],
      confirmLabel: `Marcar ${n}`,
    }
  }
  return null
}

/** O que dizer depois de feito, com o número das que mudaram mesmo. */
export function actionDoneText(action: RegistrationAction, n: number): string {
  if (action === 'confirm') return `${n} ${n === 1 ? 'inscrição confirmada' : 'inscrições confirmadas'}.`
  if (action === 'bib_at_club') return `${n} ${n === 1 ? 'dorsal marcado' : 'dorsais marcados'} como no clube.`
  return `${n} ${n === 1 ? 'dorsal marcado como entregue' : 'dorsais marcados como entregues'}.`
}

/** Só os campos que a ação muda. */
export function actionPatch(action: RegistrationAction, pickupBy: string): Partial<RaceRegistration> {
  if (action === 'confirm') return { status: 'enrolled_by_admin' }
  if (action === 'bib_at_club') return { bib_status: 'at_club', bib_pickup_by: pickupBy }
  return { bib_status: 'delivered' }
}

/** Quem, nesta janela, ainda não tem inscrição: "Ainda sem inscrição: tu e Tomás." Vazio se estão todos inscritos. */
export function unregisteredText(self: boolean, children: readonly string[]): string {
  const names = [...(self ? ['tu'] : []), ...children.map((n) => n.split(' ')[0])]
  if (names.length === 0) return ''
  return `Ainda sem inscrição: ${names.length > 1 ? `${names.slice(0, -1).join(', ')} e ${names[names.length - 1]}` : names[0]}.`
}
