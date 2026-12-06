// Regras puras da send-push (sem dependências): testadas em Vitest (tests/unit/push.test.ts).

/**
 * Só os comunicados escritos para a equipa geram alerta. Os automáticos ficam de fora:
 * - prova nova (race_open / individual_share com prova): a prova já tem o seu alerta;
 * - dorsais no clube (bibs_ready): cada atleta recebe o seu, e o comunicado tem nomes de outras pessoas;
 * - avisos do Troféu para administradores (athlete_detected, trofeu_sync, new_document).
 */
export function commsPushed(type: string | null | undefined, relatedRaceId: string | null | undefined): boolean {
  if (type === 'race_open' || type === 'individual_share') return !relatedRaceId
  return type === 'general' || type === 'deadline' || type === 'transport' || !type
}
