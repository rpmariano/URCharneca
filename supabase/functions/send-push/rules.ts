// Regras puras da send-push (sem dependências): testadas em Vitest (tests/unit/push.test.ts).

/** Tipos que só a sincronização do Troféu cria (avisos para administradores). */
const AUTOMATIC_ONLY = new Set(['athlete_detected', 'trofeu_sync', 'new_document'])

/**
 * Todos os comunicados escritos pelo administrador geram alerta, seja qual for o tipo.
 * Os automáticos não (notifications.push = false), porque:
 * - prova nova: a prova já tem o seu alerta;
 * - dorsais no clube: cada atleta recebe o seu, e o comunicado tem nomes de outras pessoas;
 * - inscrições confirmadas, cancelamentos e avisos do Troféu: são para quem gere, não para a equipa toda.
 */
export function commsPushed(push: boolean | null | undefined, type: string | null | undefined): boolean {
  if (push === false) return false
  return !AUTOMATIC_ONLY.has(type ?? '')
}
