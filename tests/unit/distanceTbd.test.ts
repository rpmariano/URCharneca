import { describe, expect, it } from 'vitest'
import { isDistanceTbd } from '../../src/utils/display'

describe('isDistanceTbd', () => {
  it('reconhece distâncias ainda por confirmar', () => {
    expect(isDistanceTbd(['A confirmar (croqui ainda não publicado)'])).toBe(true)
    expect(isDistanceTbd(['Por confirmar'])).toBe(true)
  })
  it('não confunde distâncias reais nem listas vazias', () => {
    expect(isDistanceTbd(['6,2 km às 09:30', '3,2 km às 10:30'])).toBe(false)
    expect(isDistanceTbd(['Légua (aprox. 5 km)'])).toBe(false)
    expect(isDistanceTbd([])).toBe(false)
    expect(isDistanceTbd(undefined)).toBe(false)
  })
})
