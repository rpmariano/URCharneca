import { describe, expect, it } from 'vitest'
import { validateHistoryCompetitions } from '../../supabase/functions/trofeu-sync/parse'

describe('importação de épocas passadas', () => {
  it('aceita a lista de provas e ordena por etapa', () => {
    expect(
      validateHistoryCompetitions([
        { stage: 2, competition_id: 734, race_id: 'trofeu-hist-734' },
        { stage: 1, competition_id: 727 },
      ]),
    ).toEqual({
      ok: true,
      value: [
        { stage: 1, competition_id: 727 },
        { stage: 2, competition_id: 734, race_id: 'trofeu-hist-734' },
      ],
    })
  })

  it('recusa listas vazias, grandes, incompletas ou com etapas repetidas', () => {
    expect(validateHistoryCompetitions([]).ok).toBe(false)
    expect(validateHistoryCompetitions('x').ok).toBe(false)
    expect(validateHistoryCompetitions(Array.from({ length: 21 }, (_, i) => ({ stage: i + 1, competition_id: 1 }))).ok).toBe(false)
    expect(validateHistoryCompetitions([{ stage: 1 }]).ok).toBe(false)
    expect(validateHistoryCompetitions([{ stage: 0, competition_id: 5 }]).ok).toBe(false)
    expect(validateHistoryCompetitions([{ stage: 1, competition_id: 5 }, { stage: 1, competition_id: 6 }])).toEqual({
      ok: false,
      message: 'Etapa 1 repetida na lista de provas.',
    })
  })
})
