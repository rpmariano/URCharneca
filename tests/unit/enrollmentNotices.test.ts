import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Regressão: confirmar inscrições criava um comunicado "Inscrições efetuadas" que toda a equipa via.
// Só o atleta inscrito (e quem o inscreveu / responsáveis) recebe o alerta, que vem do servidor.
const ctx = readFileSync(new URL('../../src/context/AppContext.tsx', import.meta.url), 'utf8')

describe('confirmação de inscrições', () => {
  it('não cria comunicados para a equipa', () => {
    expect(ctx).not.toContain('Inscrições efetuadas')
  })
})
