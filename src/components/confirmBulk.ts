import { bulkConfirmText, type RegistrationAction } from '../utils/registrationActions'
import { confirmAction } from './ConfirmHost'

/** Pergunta antes de uma ação em lote que avisa pessoas. Sem ninguém a mudar, ou sem avisos, segue logo. */
export const confirmBulk = (action: RegistrationAction, count: number, where: string, pinned = false, races = 1): Promise<boolean> => {
  const text = count > 0 ? bulkConfirmText(action, count, where, pinned, races) : null
  return text ? confirmAction({ ...text, tone: 'primary' }) : Promise.resolve(true)
}
