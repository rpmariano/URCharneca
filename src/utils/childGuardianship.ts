import type { YouthAthlete } from '../types'

/**
 * Regras das crianças a cargo (espelham a RLS de youth_athletes, migração 20261209):
 * só o administrador cria e apaga perfis de crianças; cada responsável pode deixar de o ser.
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
