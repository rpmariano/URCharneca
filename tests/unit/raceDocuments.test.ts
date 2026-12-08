import { describe, expect, it } from 'vitest'
import { visibleRaceDocuments } from '../../src/utils/raceDocuments'
import type { RaceDocument } from '../../src/types'

const doc = (p: Partial<RaceDocument>): RaceDocument => ({
  id: p.id ?? Math.random().toString(36),
  title: 'x',
  type: 'comunicado',
  url: 'https://example.test/x',
  detected_at: '2026-11-01T00:00:00Z',
  ...p,
})

describe('visibleRaceDocuments', () => {
  it('Bairro Irene: mostra só o regulamento e o croqui mais recentes', () => {
    const docs = [
      doc({ id: 'g', type: 'regulamento_geral', title: 'Regulamento geral', detected_at: '2026-11-10T00:00:00Z' }),
      doc({ id: 'rp-old', type: 'regulamento_prova', title: 'Regulamento da prova', url: 'https://trofeuatletismocascais.pt/Competicoes/920', detected_at: '2026-11-15T00:00:00Z' }),
      doc({ id: 'cq-old', type: 'croqui', title: 'Croqui', url: 'https://trofeuatletismocascais.pt/Competicoes/920', detected_at: '2026-11-20T00:00:00Z' }),
      doc({ id: 'cl', type: 'classificacao', title: 'Classificação', detected_at: '2026-11-22T00:00:00Z' }),
      doc({ id: 'rp', type: 'regulamento_prova', title: 'Regulamento', url: 'https://x.test/reg.pdf', detected_at: '2026-12-04T00:00:00Z' }),
      doc({ id: 'cq', type: 'croqui', title: 'Croquis', url: 'https://x.test/croqui.pdf', detected_at: '2026-12-04T00:00:00Z' }),
    ]
    const out = visibleRaceDocuments(docs)
    expect(out.map((d) => d.id)).toEqual(['g', 'cl', 'rp', 'cq'])
    expect(out.find((d) => d.id === 'rp')?.title).toBe('Regulamento da prova')
    expect(out.find((d) => d.id === 'cq')?.title).toBe('Croqui do percurso')
  })

  it('mantém todos os comunicados e títulos específicos', () => {
    const docs = [
      doc({ id: 'a', title: 'Alteração de horário' }),
      doc({ id: 'b', title: 'Estacionamento' }),
      doc({ id: 'c', type: 'croqui', title: 'Croqui Sub 12' }),
    ]
    expect(visibleRaceDocuments(docs)).toEqual(docs)
  })

  it('aceita lista vazia ou ausente', () => {
    expect(visibleRaceDocuments(undefined)).toEqual([])
    expect(visibleRaceDocuments([])).toEqual([])
  })
})
