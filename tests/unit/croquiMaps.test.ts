import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { croquiDistancePatch, croquiDistances, extractPdfJpegs } from '../../supabase/functions/trofeu-sync/parse'
import { croquiSchedule, unmatchedMaps } from '../../src/utils/croquiSchedule'

const enc = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))
const jpeg = (n: number) => '\xff\xd8\xff\xe0' + 'x'.repeat(n) + '\xff\xd9'

function pdf(parts: string[]): Uint8Array {
  return enc('%PDF-1.7\n' + parts.join('\n') + '\n%%EOF')
}
const img = (obj: number, w: number, h: number, data: string, length: string) =>
  `${obj} 0 obj\n<<\n/Type /XObject\n/Subtype /Image\n/Width ${w}\n/Height ${h}\n/Filter /DCTDecode\n/Length ${length}\n>>\nstream\n${data}\nendstream\nendobj`

describe('mapas do croqui (JPEG dentro do PDF)', () => {
  it('tira os mapas grandes pela ordem do ficheiro e ignora logótipos', () => {
    const a = jpeg(50)
    const b = jpeg(80)
    const out = extractPdfJpegs(
      pdf([img(5, 905, 871, a, String(a.length)), img(6, 40, 40, jpeg(10), '16'), img(7, 865, 623, b, '9 0 R'), '9 0 obj\n86\nendobj'])
    )
    expect(out.map((j) => `${j.width}x${j.height}`)).toEqual(['905x871', '865x623'])
    expect(out[0].bytes.length).toBe(a.length)
    expect([out[0].bytes[0], out[0].bytes[1]]).toEqual([0xff, 0xd8])
    expect([...out[1].bytes.slice(-2)]).toEqual([0xff, 0xd9])
  })

  it('sem imagens devolve lista vazia', () => {
    expect(extractPdfJpegs(pdf(['1 0 obj\n<< /Type /Catalog >>\nendobj']))).toEqual([])
  })
})

describe('mapa de cada partida nos horários', () => {
  const starts = [
    { time: '09:30', meters: 6200, escaloes: 'SENIORES M' },
    { time: '10:30', meters: 3220, escaloes: 'SENIORES F' },
    { time: '11:00', meters: 2030, escaloes: 'SUB 16 M/F' },
  ]
  const maps = [
    { url: 'a.jpg', times: ['09:30', '10:30'] },
    { url: 'b.jpg', times: ['11:00'] },
    { url: 'c.jpg', times: [] },
  ]
  it('liga cada hora ao mapa da mesma página', () => {
    expect(croquiSchedule(starts, maps).map((r) => r.map)).toEqual(['a.jpg', 'a.jpg', 'b.jpg'])
  })
  it('os mapas sem hora ficam à parte', () => {
    expect(unmatchedMaps(starts, maps).map((m) => m.url)).toEqual(['c.jpg'])
  })
})

describe('trofeu-sync: o croqui não estraga distâncias corrigidas à mão', () => {
  it('só reescreve as distâncias com um croqui novo ou por definir; horários e mapas lêem-se uma vez', () => {
    const src = readFileSync('supabase/functions/trofeu-sync/index.ts', 'utf8')
    expect(src).toContain('const rewriteDistances = freshCroqui || isPlaceholderDistances(race.distances)')
    expect(src).toMatch(/if \(rewriteDistances \|\| distancesFromStarts\(race\.distances, race\.croqui_starts\)\) \{\s*Object\.assign\(patch, croquiDistancePatch\(dist\)\)/)
    expect(src).toContain('const noMaps = race.course_maps == null')
  })
  it('um croqui só com partidas de adultos não mexe nas distâncias das crianças (nem grava null, que a coluna não aceita)', () => {
    const adults = croquiDistancePatch(croquiDistances([{ time: '09:30', meters: 6200, escaloes: 'SENIORES M, M40' }]))
    expect(adults).toEqual({ distances: ['6,2 km às 09:30'] })
    const race = { distances: ['Por confirmar'], children_distances: ['Sub-12: 600 m', 'Sub-14: 1200 m'] }
    expect({ ...race, ...adults }).toEqual({ distances: ['6,2 km às 09:30'], children_distances: ['Sub-12: 600 m', 'Sub-14: 1200 m'] })
  })
  it('um croqui com partidas jovens grava as distâncias delas', () => {
    const starts = [{ time: '09:30', meters: 6200, escaloes: 'SENIORES M' }, { time: '10:30', meters: 650, escaloes: 'SUB12 M/F' }]
    expect(croquiDistancePatch(croquiDistances(starts))).toEqual({ distances: ['6,2 km às 09:30'], children_distances: ['Sub-12: 650 m'] })
  })
})
