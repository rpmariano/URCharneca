import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { runTrofeuSync } from '../../src/services/trofeuSyncService'
import type { TrofeuAthleteStanding, TrofeuSeasonData } from '../../src/types'

const standing = (name: string, season: string, birth_year = 1980): TrofeuAthleteStanding => ({
  id: `${season}-${name}`,
  season,
  season_status: 'closed',
  escalao: 'M40',
  gender: 'M',
  pos: 1,
  name,
  birth_year,
  team: 'U.R. Charneca',
  points_per_stage: {},
  total: 10,
  is_urc: true,
}) as TrofeuAthleteStanding

const season = (id: string, athletes: TrofeuAthleteStanding[]): TrofeuSeasonData => ({
  season: id,
  edition_number: 1,
  status: 'closed',
  regulation_url: '',
  stages: [],
  club_standings: [],
  athlete_standings: athletes,
  last_synced_at: '',
})

const run = (seasons: TrofeuSeasonData[], profiles = [] as never[]) =>
  runTrofeuSync({
    currentRaces: [],
    currentProfiles: profiles,
    currentYouthAthletes: [],
    currentSeasons: seasons,
    trigger: 'manual',
    today: '2026-12-08',
    actorName: 'Teste',
  } as never)

describe('Troféu: atletas de épocas antigas ficam inativos e sem comunicado', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-08T12:00:00Z'))
  })
  afterEach(() => vi.useRealTimers())

  it('cria inativo quem só aparece numa época passada e ativo quem está na época em curso', async () => {
    const out = await run([season('2024/2025', [standing('Ana Antiga', '2024/2025')]), season('2026/2027', [standing('Rui Atual', '2026/2027')])])
    const old = out.profiles.find((p) => p.name === 'Ana Antiga')
    const cur = out.profiles.find((p) => p.name === 'Rui Atual')
    expect(old?.inactive).toBe(true)
    expect(old?.needs_admin_review).toBe(false)
    expect(cur?.inactive).toBe(false)
  })

  it('não publica o comunicado "novos atletas detetados"', async () => {
    const out = await run([season('2024/2025', [standing('Ana Antiga', '2024/2025')])])
    expect(out.newNotifications.some((n) => n.type === 'athlete_detected')).toBe(false)
  })

  it('reativa um inativo que volta a aparecer na época em curso', async () => {
    const first = await run([season('2024/2025', [standing('Ana Antiga', '2024/2025')])])
    const again = await run([season('2026/2027', [standing('Ana Antiga', '2026/2027')])], first.profiles as never[])
    expect(again.profiles.find((p) => p.name === 'Ana Antiga')?.inactive).toBe(false)
  })
})
