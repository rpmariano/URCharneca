import { describe, expect, it } from 'vitest'
import { dorsalsBySeason } from '../../src/utils/trofeuDorsals'

describe('dorsais do Troféu na ficha do atleta', () => {
  it('uma linha por época, da mais recente, com a época abreviada', () => {
    expect(dorsalsBySeason({ '2024/2025': '225', '2026/2027': '1078', '2025/2026': '967' })).toEqual([
      { season: '2026/27', dorsal: '#1078' },
      { season: '2025/26', dorsal: '#967' },
      { season: '2024/25', dorsal: '#225' },
    ])
  })
  it('sem dorsais não mostra nada', () => {
    expect(dorsalsBySeason(undefined)).toEqual([])
    expect(dorsalsBySeason({ '2026/2027': '' })).toEqual([])
  })
})
