import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { croquiSchedule, isDocNew, tidyEscaloes } from '../../src/utils/croquiSchedule'
import { parseCroquiStarts } from '../../supabase/functions/trofeu-sync/parse'

const etapa2 = readFileSync(new URL('../fixtures/croqui-etapa2.txt', import.meta.url), 'utf8')

describe('horários por escalão a partir do croqui', () => {
  it('Corrida da Padroeira: uma linha por partida, por hora, com distância e escalões', () => {
    const rows = croquiSchedule(parseCroquiStarts(etapa2))
    expect(rows.length).toBeGreaterThanOrEqual(4)
    expect(rows[0]).toMatchObject({ time: '09:30', distance: '6,2 km' })
    expect(rows.map((r) => r.time)).toEqual([...rows.map((r) => r.time)].sort())
    expect(rows.find((r) => r.distance === '450 m')?.escaloes).toMatch(/Sub-12/)
    expect(rows.find((r) => r.time === '11:00')?.distance).toBe('2030 m')
    expect(rows.find((r) => r.time === '10:30')?.distance).toBe('3,2 km')
  })

  it('escalões legíveis', () => {
    expect(tidyEscaloes('SUB 20 M, SUB  23 M, SENIORES M, M35')).toBe('Sub-20 M, Sub-23 M, Seniores M, M35')
  })

  it('sem partidas não há horário', () => {
    expect(croquiSchedule(undefined)).toEqual([])
  })
})

describe('etiqueta Novo nos documentos', () => {
  const doc = { is_new: true, detected_at: '2026-12-03T11:53:52Z' }
  it('aparece nos 5 dias depois de encontrado e desaparece ao 5.º', () => {
    expect(isDocNew(doc, '2026-12-03')).toBe(true)
    expect(isDocNew(doc, '2026-12-07')).toBe(true)
    expect(isDocNew(doc, '2026-12-08')).toBe(false)
    expect(isDocNew({ ...doc, is_new: false }, '2026-12-04')).toBe(false)
  })
})
