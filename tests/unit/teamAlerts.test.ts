import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ADMIN_ONLY_NOTICE_TYPES, isAdminOnlyNotice } from '../../src/utils/noticeGroups'
import { ADMIN_ONLY_NOTICE_TYPES as SERVER_TYPES, isAdminOnlyNotice as serverIsAdminOnly } from '../../supabase/functions/send-push/rules'

describe('alertas da equipa', () => {
  it('o aviso de atletas novos detetados é só para administradores (lista e alerta)', () => {
    expect(isAdminOnlyNotice('athlete_detected')).toBe(true)
    expect(serverIsAdminOnly('athlete_detected')).toBe(true)
    for (const t of ['general', 'race_open', 'bibs_ready', 'new_document', 'individual_share', undefined]) {
      expect(isAdminOnlyNotice(t)).toBe(false)
      expect(serverIsAdminOnly(t)).toBe(false)
    }
    expect([...ADMIN_ONLY_NOTICE_TYPES]).toEqual([...SERVER_TYPES])
  })

  it('a send-push limita os avisos internos aos administradores', () => {
    const src = readFileSync('supabase/functions/send-push/index.ts', 'utf8')
    expect(src).toMatch(/isAdminOnlyNotice\(n\.type\)/)
  })

  it('treinos, eventos e reuniões novos avisam a equipa por omissão', () => {
    const src = readFileSync('src/components/CreateEventModal.tsx', 'utf8')
    expect(src).toContain('useState(!editing)')
    expect(src).not.toContain("type !== 'training')")
  })
})
