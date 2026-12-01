import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { croquiDistances, isPlaceholderDistances, parseCroquiStarts } from '../../supabase/functions/trofeu-sync/parse'

// Texto extraído (unpdf) dos croquis oficiais das etapas 1 e 2 de 2026/27
const etapa1 = readFileSync(new URL('../fixtures/croqui-etapa1.txt', import.meta.url), 'utf8')
const etapa2 = readFileSync(new URL('../fixtures/croqui-etapa2.txt', import.meta.url), 'utf8')

describe('distâncias do croqui', () => {
  it('Corrida da Padroeira: uma partida por bloco', () => {
    expect(croquiDistances(parseCroquiStarts(etapa2))).toEqual({
      distances: ['6,2 km às 09:30', '3,2 km às 10:30'],
      children: ['Sub-16: 2030 m', 'Sub-14: 1000 m', 'Sub-12: 450 m'],
    })
  })

  it('Bairro Irene: duas partidas no mesmo bloco (Sub-16 e Sub-14)', () => {
    const starts = parseCroquiStarts(etapa1)
    expect(starts.find((s) => s.time === '10:50')).toMatchObject({ meters: 2400, escaloes: 'SUB16 M/F' })
    expect(starts.find((s) => s.time === '11:10')).toMatchObject({ meters: 1200, escaloes: 'SUB14 M/F' })
    expect(croquiDistances(starts)).toEqual({
      distances: ['6,2 km às 09:30', '3,3 km às 10:20'],
      children: ['Sub-16: 2400 m', 'Sub-14: 1200 m', 'Sub-12: 650 m'],
    })
  })

  it('aceita texto com quebras de linha e ignora "Partida: Rua ..."', () => {
    const t = 'Partida: 09h30\nEscalões: SENIORES M, M35.\nPercurso 8000 m – Partida: Rua A – Rua B (Meta).'
    expect(croquiDistances(parseCroquiStarts(t))).toEqual({ distances: ['8 km às 09:30'], children: [] })
    expect(parseCroquiStarts('sem partidas')).toEqual([])
  })

  it('reconhece distâncias ainda por definir', () => {
    expect(isPlaceholderDistances(['Corrida Principal (3–9 km)'])).toBe(true)
    expect(isPlaceholderDistances(['A confirmar (croqui ainda não publicado)'])).toBe(true)
    expect(isPlaceholderDistances([])).toBe(true)
    expect(isPlaceholderDistances(['6,2 km às 09:30'])).toBe(false)
    expect(isPlaceholderDistances(['Légua (aprox. 5 km)'])).toBe(false)
  })
})
