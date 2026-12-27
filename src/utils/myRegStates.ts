import { REG_STATUS_LABELS, type RaceRegistration } from '../types'

export interface MyRegState {
  id: string
  /** Nome curto da criança a cargo; vazio quando a inscrição é da própria pessoa. */
  child: string
  label: string
  tone: (typeof REG_STATUS_LABELS)[RaceRegistration['status']]['tone']
}

const words = (name: string) => name.trim().split(/\s+/)

/**
 * O estado de cada inscrição minha numa prova: "Inscrito" para a própria pessoa (sempre primeiro) e "João: Inscrito" para
 * uma criança a cargo. Duas crianças com o mesmo primeiro nome mostram também o apelido.
 */
export function myRegStates(regs: readonly RaceRegistration[], userId: string): MyRegState[] {
  // A inscrição de um menor com conta própria fica gravada como dependente dele: para ele, é a sua
  const isChild = (r: RaceRegistration) => r.is_dependent && r.dependent_id !== userId
  const children = regs.filter(isChild)
  const shortName = (r: RaceRegistration) => {
    const [first, ...rest] = words(r.athlete_name)
    const repeated = children.some((c) => c.dependent_id !== r.dependent_id && words(c.athlete_name)[0] === first)
    return repeated && rest.length > 0 ? `${first} ${rest[rest.length - 1]}` : first
  }
  return [...regs.filter((r) => !isChild(r)), ...children].map((r) => {
    const child = isChild(r) ? shortName(r) : ''
    const { label, tone } = REG_STATUS_LABELS[r.status]
    return { id: r.id, child, label: child ? `${child}: ${label}` : label, tone }
  })
}
