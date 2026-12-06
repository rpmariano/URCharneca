import type { YouthAthlete } from '../types'

/**
 * Regras das crianças a cargo (espelham a RLS de youth_athletes, migração 20261209):
 * só o administrador cria e apaga perfis de crianças; cada adulto associa-se a uma criança
 * existente (até 2 responsáveis) e pode deixar de ser responsável.
 */
export const canCreateChild = (isAdminView: boolean) => isAdminView
export const canDeleteChild = (isAdminView: boolean) => isAdminView

/** Um adulto só pode tirar-se a si próprio; o administrador pode tirar qualquer responsável. */
export const canRemoveGuardian = (
  child: Pick<YouthAthlete, 'associated_adult_ids'>,
  adultId: string,
  actorId: string,
  isAdminView: boolean
) => child.associated_adult_ids.includes(adultId) && (isAdminView || adultId === actorId)

/** O que um adulto vê de uma criança antes de se associar: só nome e escalão. */
export interface LinkableChild {
  id: string
  name: string
  escalao: string
  guardians: number
}

/**
 * Crianças a que o adulto se pode associar (mesma regra que list_linkable_youth no servidor):
 * ainda não está a cargo dele e tem menos de 2 responsáveis. Usado no modo de demonstração e pelo admin.
 */
export function linkableChildren(
  children: Pick<YouthAthlete, 'id' | 'name' | 'escalao' | 'associated_adult_ids'>[],
  adultId: string
): LinkableChild[] {
  return children
    .filter((c) => !c.associated_adult_ids.includes(adultId) && c.associated_adult_ids.length < 2)
    .map((c) => ({ id: c.id, name: c.name, escalao: c.escalao, guardians: c.associated_adult_ids.length }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt'))
}

/** Texto da confirmação de "Deixar de ser responsável". */
export function leaveGuardianshipDetails(
  child: Pick<YouthAthlete, 'name' | 'associated_adult_ids'>,
  adultId: string,
  personName: (id: string) => string | null | undefined
): string[] {
  const others = child.associated_adult_ids
    .filter((id) => id !== adultId)
    .map((id) => personName(id))
    .filter((n): n is string => Boolean(n))
  if (others.length > 0) {
    return [`${child.name} continua a cargo de ${others.join(' e ')}.`, 'Deixas de ver a criança e de a poder inscrever.']
  }
  return [
    `${child.name} fica sem adulto responsável até o administrador associar outro.`,
    'Deixas de ver a criança e de a poder inscrever.',
  ]
}
