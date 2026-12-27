import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { croquiDistances, distancesFromStarts, parseCroquiStarts, parseRegulationStarts } from '../../supabase/functions/trofeu-sync/parse'
import { registeredDistance } from '../../src/utils/escalaoStart'

// Texto extraído (unpdf) dos regulamentos oficiais das etapas 1, 2 e 3 de 2026/27
const read = (name: string) => readFileSync(new URL(`../fixtures/${name}.txt`, import.meta.url), 'utf8')
const naza = parseRegulationStarts(read('regulamento-etapa3'))
const nazaRace = (() => {
  const d = croquiDistances(naza)
  return { distances: d.distances, children_distances: d.children, croqui_starts: naza }
})()

describe('distâncias do regulamento', () => {
  it('Corta-Mato do NAZA: hora, metros e escalões de cada partida, sem a corrida aberta de 100 m', () => {
    expect(naza).toEqual([
      { time: '09:30', meters: 4100, escaloes: 'SUB 23 M, SENIORES M, M35, M40' },
      { time: '10:10', meters: 3300, escaloes: 'SUB 20 M, M45, M50, M55' },
      { time: '10:40', meters: 3300, escaloes: 'SUB 23 F, SENIORES F, F35, F40, F45, M60, M65' },
      { time: '11:00', meters: 2780, escaloes: 'SUB 18 M/F, SUB 20 F, F50, F55, F60, F65, F70, M70, M75, M80' },
      { time: '11:20', meters: 1940, escaloes: 'SUB 16 F/M' },
      { time: '11:40', meters: 1160, escaloes: 'SUB 14 F/M' },
      { time: '11:50', meters: 570, escaloes: 'SUB 12 F/M' },
    ])
    expect(nazaRace.children_distances).toEqual(['Sub-16: 1940 m', 'Sub-14: 1160 m', 'Sub-12: 570 m'])
  })
  it('Bairro Irene: dá as mesmas distâncias que o croqui da mesma prova', () => {
    expect(croquiDistances(parseRegulationStarts(read('regulamento-etapa1')))).toEqual(croquiDistances(parseCroquiStarts(read('croqui-etapa1'))))
  })
  it('regulamento sem horário não inventa nada', () => {
    expect(parseRegulationStarts(read('regulamento-etapa2'))).toEqual([])
  })
  it('tudo ou nada: uma partida que não se percebe anula a leitura', () => {
    expect(parseRegulationStarts('09:30 - 6,2 km - Sénior M, M35 10:20 - 3.300 m - Senior F')).toHaveLength(2)
    expect(parseRegulationStarts('09:30 - 6200m - Sénior M 10:20 - 3300m - Todas as mulheres')).toEqual([])
    expect(parseRegulationStarts('09:30 - 6200m - Sénior M, Elite 10:20 - 3300m - Senior F')).toEqual([])
    expect(parseRegulationStarts('09:30 - 6200m - M35 10:20 - 3300m - M35')).toEqual([])
  })
  it('distingue as distâncias automáticas das corrigidas à mão', () => {
    expect(distancesFromStarts(nazaRace.distances, naza)).toBe(true)
    expect(distancesFromStarts(['5 km'], naza)).toBe(false)
    expect(distancesFromStarts(nazaRace.distances, null)).toBe(false)
  })
})

describe('cada inscrito passa a ver a distância do seu escalão', () => {
  const of = (escalao: string, is_dependent = false) => registeredDistance(nazaRace, { distance: 'A confirmar (croqui ainda não publicado)', is_dependent, escalao })
  it('adultos e crianças', () => {
    expect(of('Veteranos M40')).toBe('4,1 km às 09:30')
    expect(of('Veteranos M45')).toBe('3,3 km às 10:10')
    expect(of('Veteranos F40')).toBe('3,3 km às 10:40')
    expect(of('Benjamins B (Sub-12)', true)).toBe('Sub-12: 570 m')
    expect(of('Juvenis (Sub-18)', true)).toBe('2,8 km às 11:00')
  })
  it('sem certeza, continua por confirmar', () => {
    // M60 e M70 correm em partidas diferentes; Sub-20 sem se saber o sexo também
    for (const e of ['Veteranos M60+', 'Juniores (Sub-20)', '']) expect(of(e)).toContain('A confirmar')
    expect(of('Benjamins A (Sub-10)', true)).toContain('A confirmar')
  })
})
