import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { splitList } from '../../src/utils/splitList'
import { croquiDistances, parseCroquiStarts } from '../../supabase/functions/trofeu-sync/parse'
import { tidyEscaloes } from '../../src/utils/croquiSchedule'
import { croquiTimesHold, distanceOptions, startDoubt, startForEscalao, startOfDistance, startOfRegistration, suggestDistance } from '../../src/utils/escalaoStart'

const starts = parseCroquiStarts(readFileSync(new URL('../fixtures/croqui-etapa1.txt', import.meta.url), 'utf8'))
const { distances, children } = croquiDistances(starts)

describe('distância pré-escolhida pelo escalão (croqui real da etapa 1)', () => {
  it('cada escalão fica na sua partida, não na primeira da lista', () => {
    expect(suggestDistance(distances, starts, 'Veteranos M40', 'M')).toBe('6,2 km às 09:30')
    expect(suggestDistance(distances, starts, 'Veteranos F40', 'F')).toBe('3,3 km às 10:20')
    expect(suggestDistance(distances, starts, 'Seniores F', 'F')).toBe('3,3 km às 10:20')
    expect(suggestDistance(distances, starts, 'Veteranos M60+', 'M')).toBe('3,3 km às 10:20')
    expect(suggestDistance(distances, starts, 'Sub-23 M', 'M')).toBe('6,2 km às 09:30')
    expect(suggestDistance(distances, starts, 'Juvenis (Sub-18)', 'M')).toBe('3,3 km às 10:20')
  })
  it('Juniores: a partida depende do género; sem ele não se adivinha', () => {
    expect(suggestDistance(distances, starts, 'Juniores (Sub-20)', 'M')).toBe('6,2 km às 09:30')
    expect(suggestDistance(distances, starts, 'Juniores (Sub-20)', 'F')).toBe('3,3 km às 10:20')
    expect(suggestDistance(distances, starts, 'Juniores (Sub-20)')).toBe('')
  })
  it('crianças: a distância do escalão, com ou sem croqui', () => {
    expect(suggestDistance(children, starts, 'Infantis (Sub-14)', 'M')).toBe('Sub-14: 1200 m')
    expect(suggestDistance(children, null, 'Iniciados (Sub-16)')).toBe('Sub-16: 2400 m')
    expect(suggestDistance(children, starts, 'Benjamins A (Sub-10)')).toBe('')
  })
  it('sem croqui e com várias distâncias obriga a escolher; com uma só, é essa', () => {
    expect(suggestDistance(['10 km', '5 km'], null, 'Seniores M', 'M')).toBe('')
    expect(suggestDistance(['10 km'], null, 'Seniores M', 'M')).toBe('10 km')
    expect(suggestDistance([], null, 'Seniores M', 'M')).toBe('')
  })
  it('um Sub-18 a cargo de um adulto pode escolher a partida dele, que não está nas distâncias das crianças', () => {
    const race = { distances, children_distances: children, croqui_starts: starts }
    const options = distanceOptions(race, true, 'Juvenis (Sub-18)', 'M')
    expect(options).toEqual(['3,3 km às 10:20', ...children])
    expect(suggestDistance(options, starts, 'Juvenis (Sub-18)', 'M')).toBe('3,3 km às 10:20')
    expect(distanceOptions(race, true, 'Infantis (Sub-14)', 'M')).toEqual(children)
    expect(distanceOptions(race, false, 'Seniores M', 'M')).toEqual(distances)
  })
  it('a partida da inscrição é a da distância escolhida; por confirmar, a do escalão', () => {
    expect(startOfRegistration(starts, { distance: '3,3 km às 10:20', escalao: 'Veteranos M40' }, 'M')?.time).toBe('10:20')
    expect(startOfRegistration(starts, { distance: 'A confirmar', escalao: 'Veteranos M40' }, 'M')?.time).toBe('09:30')
  })
  it('uma só distância de outro escalão jovem não se escolhe sozinha', () => {
    expect(suggestDistance(['Sub-12: 650 m'], null, 'Iniciados (Sub-16)', 'M')).toBe('')
    expect(suggestDistance(['Sub-12: 650 m'], null, 'Benjamins B (Sub-12)', 'M')).toBe('Sub-12: 650 m')
    expect(suggestDistance(['A confirmar'], null, 'Iniciados (Sub-16)', 'M')).toBe('A confirmar')
  })
  it('se a hora da prova mudou depois do croqui, a hora por escalão deixa de valer', () => {
    expect(croquiTimesHold({ start_time: '09:30:00', croqui_starts: starts })).toBe(true)
    expect(croquiTimesHold({ start_time: '10:00', croqui_starts: starts })).toBe(false)
    expect(croquiTimesHold({ start_time: '10:00', croqui_starts: null })).toBe(true)
  })
  it('hora por omissão (09:30) com croqui às 09:00: mostra as duas horas, sem dar o croqui por errado', () => {
    expect(croquiTimesHold({ start_time: '09:30', croqui_starts: [{ time: '09:00', meters: 6200, escaloes: 'SENIORES M' }] })).toBe(false)
    const race = { start_time: '09:30:00', croqui_starts: [{ time: '10:20', meters: 3300, escaloes: 'SENIORES F' }, { time: '09:00', meters: 6200, escaloes: 'SENIORES M' }] }
    const text = startDoubt('09:00', race)
    expect(startDoubt('10:20', race)).toBe('às 10:20 pelo horário oficial, que começa às 09:00, mas na app a prova está às 09:30. Confirma a hora com o clube.')
    expect(text).toBe('o horário oficial diz 09:00, mas na app a prova está às 09:30. Confirma a hora com o clube.')
    const next = readFileSync(new URL('../../src/components/NextForMe.tsx', import.meta.url), 'utf8')
    expect(next).not.toMatch(/croquiTimesHold\(i\.race\) \? startOfRegistration/)
  })
  it('sem lookbehind no código: os iPhones antigos abriam a app em branco', () => {
    expect(readFileSync(new URL('../../src/utils/splitList.ts', import.meta.url), 'utf8')).not.toMatch(/\(\?<[!=]/)
  })
  it('croqui sem escalões não rebenta a página da prova', () => {
    expect(tidyEscaloes(null)).toBe('')
  })
  it('editar uma prova não parte as distâncias decimais', () => {
    expect(splitList(distances.join(', '))).toEqual(distances)
    expect(splitList(children.join(', '))).toEqual(children)
    expect(splitList('10 km,5 km; 21,1 km')).toEqual(['10 km', '5 km', '21,1 km'])
    expect(splitList('10 km às 09:30,5 km às 10:00')).toEqual(['10 km às 09:30', '5 km às 10:00'])
  })
  it('hora da partida do escalão e da distância inscrita', () => {
    expect(startForEscalao(starts, 'Veteranos F45', 'F')?.time).toBe('10:20')
    expect(startOfDistance(starts, '6,2 km às 09:30')?.time).toBe('09:30')
    expect(startOfDistance(starts, 'Sub-12: 650 m')?.time).toBe('11:25')
    expect(startOfDistance(starts, 'A confirmar')).toBeUndefined()
  })
})
