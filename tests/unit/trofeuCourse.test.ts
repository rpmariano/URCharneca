import { describe, expect, it } from 'vitest'
import { courseDistances, courseInfo, courseOf, formatPace, parseRaceTime } from '../../src/utils/trofeuCourse'

describe('percursos do Troféu: geral e média/km', () => {
  it('percurso de cada escalão', () => {
    expect(courseOf('Seniores (M)', 'M')).toBe('long')
    expect(courseOf('Sub-20 (M)', 'M')).toBe('long')
    expect(courseOf('M55', 'M')).toBe('long')
    expect(courseOf('M60', 'M')).toBe('short')
    expect(courseOf('Sub-18 (M)', 'M')).toBe('short')
    expect(courseOf('F35', 'F')).toBe('short')
    expect(courseOf('Seniores (F)', 'F')).toBe('short')
    expect(courseOf('Sub-16 (F)', 'F')).toBe('sub16')
    expect(courseOf('Sub-12 (M)', 'M')).toBe('sub12')
    // nomes antigos dos jovens (até 2024/25)
    expect(courseOf('Benjamim (M)', 'M')).toBe('sub12')
    expect(courseOf('Infantis (F)', 'F')).toBe('sub14')
    expect(courseOf('Iniciados (M)', 'M')).toBe('sub16')
    // escalão desconhecido: sem percurso
    expect(courseOf('Veteranos', 'M')).toBeNull()
  })

  it('tempos em vários formatos', () => {
    expect(parseRaceTime('13:31')).toBe(811)
    expect(parseRaceTime('1:02:33')).toBe(3753)
    expect(parseRaceTime('01:13:07')).toBe(4387)
    expect(parseRaceTime('')).toBeNull()
    expect(parseRaceTime('DNF')).toBeNull()
  })

  it('distâncias a partir dos textos da prova', () => {
    expect(courseDistances(['6,2 km às 09:30', '3,3 km às 10:20'], ['Sub-16: 2400 m', 'Sub-14: 1200 m', 'Sub-12: 650 m'])).toEqual({
      long: 6.2,
      short: 3.3,
      sub16: 2.4,
      sub14: 1.2,
      sub12: 0.65,
    })
    // uma só distância não diz qual é qual: sem média
    expect(courseDistances(['5 km'], null)).toEqual({})
  })

  it('média por km', () => {
    expect(formatPace(811, 3.3)).toBe('4:06')
    expect(formatPace(null, 3.3)).toBeNull()
    expect(formatPace(811, undefined)).toBeNull()
    // tempo mal registado (ex.: 4:22:53 em 3,3 km) não dá média
    expect(formatPace(15773, 3.3)).toBeNull()
  })

  it('geral por percurso, com todos os clubes, e empates', () => {
    const a = { escalao: 'F35', gender: 'F' as const, time: '13:31' }
    const b = { escalao: 'Seniores (F)', gender: 'F' as const, time: '12:58' }
    const c = { escalao: 'M60', gender: 'M' as const, time: '13:31' }
    const d = { escalao: 'M40', gender: 'M' as const, time: '21:01' }
    const e = { escalao: 'F40', gender: 'F' as const, time: '' }
    const kid = { escalao: 'Benjamim (M)', gender: 'M' as const, time: '1:25' }
    const info = courseInfo([a, b, c, d, e, kid], { long: 6.2, short: 3.3 })
    expect(info.get(kid)).toMatchObject({ overall: 1, overallOf: 1 })
    expect(info.get(b)).toMatchObject({ overall: 1, overallOf: 3 })
    expect(info.get(a)).toMatchObject({ overall: 2, overallOf: 3, pace: '4:06' })
    expect(info.get(c)).toMatchObject({ overall: 2, overallOf: 3 })
    expect(info.get(d)).toMatchObject({ overall: 1, overallOf: 1, km: 6.2, pace: '3:23' })
    expect(info.get(e)).toMatchObject({ overall: null, pace: null })
  })
})
