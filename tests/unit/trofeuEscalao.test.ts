import { describe, expect, it } from 'vitest'
import { appEscalaoFromTrofeu, trofeuYouthEscalao } from '../../src/data/trofeuData'

describe('escalão de atletas do Troféu sem ano de nascimento', () => {
  it('usa o escalão publicado pelo Troféu em vez de Veteranos M60+', () => {
    expect(appEscalaoFromTrofeu('Benjamim (M)', 0, 'M')).toBe('Benjamins B (Sub-12)')
    expect(appEscalaoFromTrofeu('Iniciados (M)', 0, 'M')).toBe('Iniciados (Sub-16)')
    expect(appEscalaoFromTrofeu('M40', 0, 'M')).toBe('Veteranos M40')
    expect(appEscalaoFromTrofeu('M45', 0, 'M')).toBe('Veteranos M45')
  })

  it('com ano de nascimento continua a calcular pelo ano', () => {
    expect(appEscalaoFromTrofeu('Benjamim (M)', 1984, 'M')).toBe('Veteranos M40')
    expect(appEscalaoFromTrofeu('M40', 2017, 'M')).toBe('Benjamins B (Sub-12)')
  })

  it('reconhece escalões jovens pelos nomes antigos', () => {
    expect(trofeuYouthEscalao('Benjamim (M)')).toBe('Benjamins B (Sub-12)')
    expect(trofeuYouthEscalao('Infantil (F)')).toBe('Infantis (Sub-14)')
    expect(trofeuYouthEscalao('M40')).toBeUndefined()
    expect(trofeuYouthEscalao('SUB 12 M/F')).toBe('Benjamins B (Sub-12)')
    expect(trofeuYouthEscalao('Sub 16 (M)')).toBe('Iniciados (Sub-16)')
  })
})
