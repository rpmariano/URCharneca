import { describe, expect, it } from 'vitest'
import {
  aggregateAthletes,
  applyGeneralToStage,
  buildOfficialGeneral,
  buildStageAthletes,
  buildStageClubs,
  computeGeneralClubStandings,
  findGeneralPageId,
  generalClubPoints,
  matchStageToGeneral,
  parseGeneralPage,
  type ClassificationRow,
  type ClubRow,
  type GeneralPage,
  type GeneralRow,
} from '../../supabase/functions/trofeu-sync/parse'

// Fixtures SINTÉTICAS (nomes fictícios) com a estrutura de /Trofeu/<id> e de /Classificacao/<id>.

interface GenFx {
  pos: string
  name: string
  year: string
  club: string
  p1: string
  p2: string
  total: string
}

function generalPage(title: string, blocks: { header: string; rows: GenFx[] }[]): string {
  const body = blocks
    .map(
      (b, i) => `
    <h5 id="MainContent_RepeaterClassificacao_nome_escalao_${i}" class="according-header text-center">${b.header}</h5>
    <input type="hidden" name="__VIEWSTATE" value="AAAA&lt;table&gt;" />
    <table class="table" id="MainContent_RepeaterClassificacao_listaEcra_${i}_GridView_Resultados_${i}">
      <thead><tr><th scope="col">Pos</th><th scope="col">Nome</th><th scope="col">Ano</th><th scope="col">Equipa</th><th scope="col">P1</th><th scope="col">P2</th><th scope="col">Total</th></tr></thead>
      <tbody>${b.rows
        .map((r) => `<tr><td>${r.pos}</td><td>${r.name}</td><td>${r.year}</td><td>${r.club}</td><td>${r.p1}</td><td>${r.p2}</td><td>${r.total}</td></tr>`)
        .join('')}</tbody>
    </table>`,
    )
    .join('\n')
  return `<html><head><title>${title}</title></head><body>${body}</body></html>`
}

const URC_NAME = 'UNI&#195;O RECREATIVA DA CHARNECA'

describe('findGeneralPageId', () => {
  it('usa o primeiro link /Trofeu/<id> (a época em curso)', () => {
    const home = '<a href="/Classificacao/1">x</a><a class="nav" href="/Trofeu/26">Geral</a><a href="/Trofeu/5">2025</a>'
    expect(findGeneralPageId(home)).toBe(26)
  })
  it('null quando o menu não tem a geral', () => {
    expect(findGeneralPageId('<a href="/Competicoes/9">x</a>')).toBeNull()
  })
})

describe('parseGeneralPage', () => {
  const html = generalPage('34&#186; TROF&#201;U DE ATLETISMO DE CASCAIS 2026/2027', [
    {
      header: 'Sub-12 (Masculino)',
      rows: [
        { pos: '1', name: 'Jo&#227;o Exemplo', year: '2016', club: URC_NAME, p1: '15', p2: '15', total: '30' },
        { pos: '2', name: 'Rui Teste', year: '2017', club: 'OS GALGOS', p1: '&nbsp;', p2: '13', total: '13' },
        { pos: '2', name: 'Tom&#225;s Igual', year: '2016', club: 'INDIVIDUAL', p1: '13', p2: '&nbsp;', total: '13' },
        { pos: '&nbsp;', name: 'Vasco Empate', year: '2016', club: 'OS GALGOS', p1: '13', p2: '&nbsp;', total: '&nbsp;' },
      ],
    },
    {
      header: 'M35 (Masculino)',
      rows: [{ pos: '1', name: 'Carlos Veterano', year: '1990', club: URC_NAME, p1: '11', p2: '9', total: '20' }],
    },
  ])
  const page = parseGeneralPage(html)

  it('época do título e provas com coluna', () => {
    expect(page.season).toBe('2026/2027')
    expect(page.stageCodes).toEqual(['P1', 'P2'])
  })
  it('lê uma linha por atleta, com escalão no formato da app e entidades descodificadas', () => {
    expect(page.rows).toHaveLength(5)
    expect(page.rows[0]).toEqual({
      pos: 1, name: 'João Exemplo', birthYear: 2016, club: 'UNIÃO RECREATIVA DA CHARNECA',
      escalao: 'Sub-12 (M)', gender: 'M', pts: { P1: 15, P2: 15 }, total: 30,
    })
    expect(page.rows[4]).toMatchObject({ escalao: 'M35', gender: 'M', pts: { P1: 11, P2: 9 } })
  })
  it('célula vazia = sem pontos nessa prova; lugar vazio = empate com o anterior; total em falta = soma', () => {
    expect(page.rows[1].pts).toEqual({ P2: 13 })
    expect(page.rows[3]).toMatchObject({ pos: 2, total: 13, pts: { P1: 13 } })
  })
  it('título de outro formato: época desconhecida', () => {
    expect(parseGeneralPage('<html></html>')).toEqual({ season: null, stageCodes: [], rows: [] })
  })
})

// ---------------------------------------------------------------------------

const URC_SIGLA = 'U R CHARNECA'
const URC_FULL = 'UNIÃO RECREATIVA DA CHARNECA'

function row(pos: number, name: string, club: string, points: number, escalao = 'Sub-12 (M)'): ClassificationRow {
  return { pos, dorsal: String(100 + pos), name, club, escalaoBase: escalao.replace(/ \(.\)$/, ''), gender: 'M', escalao, points }
}

function gen(pos: number, name: string, club: string, pts: Record<string, number>, escalao = 'Sub-12 (M)'): GeneralRow {
  const total = Object.values(pts).reduce((a, b) => a + b, 0)
  return { pos, name, birthYear: 2016, club, escalao, gender: 'M', pts, total }
}

const stageClubs: ClubRow[] = [
  { pos: 1, sigla: 'FORA', name: 'CLUBE DE FORA', athletes: 1, points: 15 },
  { pos: 2, sigla: URC_SIGLA, name: URC_FULL, athletes: 2, points: 23 },
  { pos: 3, sigla: 'GALGOS', name: 'OS GALGOS', athletes: 2, points: 20 },
]

describe('matchStageToGeneral (regra acordada: escalão, nome, primeiro+último, clube)', () => {
  // Prova P2, Sub-12 (M): o 1.º é de fora de Cascais e não conta para a geral.
  const stage: ClassificationRow[] = [
    row(1, 'ANTONIO DE FORA', 'FORA', 15),
    row(2, 'BRUNO MIGUEL PEREIRA SILVA', URC_SIGLA, 13), // geral: "Bruno Silva"
    row(3, 'CARLOS TESTE', 'GALGOS', 11), // dois "Carlos Teste": desempata o clube
    row(4, 'CARLOS TESTE', URC_SIGLA, 10),
    row(5, 'DUARTE NOVO', 'GALGOS', 9),
  ]
  const general: GeneralRow[] = [
    gen(1, 'Bruno Silva', URC_FULL, { P2: 15 }),
    gen(2, 'Carlos Teste', 'OS GALGOS', { P2: 13 }),
    gen(3, 'Carlos Teste', URC_FULL, { P2: 11 }),
    gen(1, 'Duarte Novo', 'OS GALGOS', { P2: 15 }, 'Sub-14 (M)'), // outro escalão: não pode ligar
    gen(4, 'Eduardo Ausente', 'OS GALGOS', { P1: 15 }), // sem pontos nesta prova: ignorado
  ]
  const { matches, unmatched } = matchStageToGeneral('P2', stage, stageClubs, general)

  it('liga por primeiro e último nome e desempata pelo clube', () => {
    expect(matches.get(stage[1])?.general.name).toBe('Bruno Silva')
    expect(matches.get(stage[2])?.general.club).toBe('OS GALGOS')
    expect(matches.get(stage[3])?.general.club).toBe(URC_FULL)
  })
  it('lugar só entre os que contam para a geral (o de fora sai e os outros sobem)', () => {
    expect([1, 2, 3].map((i) => matches.get(stage[i])?.cascaisPos)).toEqual([1, 2, 3])
    expect([1, 2, 3].map((i) => matches.get(stage[i])?.points)).toEqual([15, 13, 11])
    expect(matches.has(stage[0])).toBe(false)
  })
  it('escalão diferente não liga: fica sem correspondência', () => {
    expect(matches.has(stage[4])).toBe(false)
    expect(unmatched.map((g) => g.name)).toEqual(['Duarte Novo'])
  })
  it('duas pessoas da geral para a mesma linha da prova: nenhuma fica ligada', () => {
    const s = [row(1, 'ANA MARIA ROSA', URC_SIGLA, 15)]
    const g = [gen(1, 'Ana Rosa', URC_FULL, { P1: 15 }), gen(2, 'Ana Sofia Rosa', URC_FULL, { P1: 13 })]
    const r = matchStageToGeneral('P1', s, stageClubs, g)
    expect(r.matches.size).toBe(0)
    expect(r.unmatched).toHaveLength(2)
  })
  it('mesmo nome no mesmo clube, sem forma de desempatar: não liga', () => {
    const s = [row(1, 'RUI COSTA', URC_SIGLA, 15), row(2, 'RUI COSTA', URC_SIGLA, 13)]
    const r = matchStageToGeneral('P1', s, stageClubs, [gen(1, 'Rui Costa', URC_FULL, { P1: 15 })])
    expect(r.matches.size).toBe(0)
    expect(r.unmatched).toHaveLength(1)
  })

  it('applyGeneralToStage: lugar e pontos da geral, os da prova guardados à parte', () => {
    const applied = applyGeneralToStage(stage, matches)
    expect(applied[1]).toMatchObject({ pos: 1, points: 15, stagePos: 2, stagePoints: 13, generalPos: 1 })
    expect(applied[0]).toBe(stage[0]) // sem correspondência: linha intacta
    const agg = aggregateAthletes([{ code: 'P2', rows: applied }])
    const bruno = agg.find((a) => a.name === 'BRUNO MIGUEL PEREIRA SILVA')!
    expect(bruno.results.P2).toMatchObject({ pos: 1, points: 15, stage_pos: 2, stage_points: 13 })
    expect(bruno.generalPos).toBe(1)
    expect(bruno.total).toBe(15)
  })

  it('lugar da geral só quando todas as provas do atleta estão na geral (senão não bate com o total)', () => {
    const applied = applyGeneralToStage(stage, matches)
    const p3 = [row(1, 'BRUNO MIGUEL PEREIRA SILVA', URC_SIGLA, 15)] // prova nova, ainda fora da geral
    const agg = aggregateAthletes([{ code: 'P2', rows: applied }, { code: 'P3', rows: p3 }])
    const bruno = agg.find((a) => a.name === 'BRUNO MIGUEL PEREIRA SILVA')!
    expect(bruno.total).toBe(30)
    expect(bruno.generalPos).toBeUndefined()
  })

  it('buildStageAthletes guarda o lugar e os pontos da geral ao lado dos da prova', () => {
    const out = buildStageAthletes(stage, matches)
    const bruno = out.find((a) => a.name === 'Bruno Miguel Pereira Silva')!
    expect(bruno).toMatchObject({ pos: 2, points: 13, gen_pos: 1, gen_points: 15, urc: true })
    const fora = out.find((a) => a.name === 'Antonio de Fora')!
    expect(fora.gen_points).toBeUndefined()
    expect(buildStageAthletes(stage).every((a) => a.gen_points === undefined)).toBe(true)
  })

  it('buildStageClubs com os pontos da geral por clube (os de fora ficam sem valor)', () => {
    const clubs = buildStageClubs(stageClubs, generalClubPoints(general, 'P2'))
    expect(clubs.map((c) => [c.sigla, c.points, c.gen_points])).toEqual([
      ['FORA', 15, undefined],
      [URC_SIGLA, 23, 26],
      ['GALGOS', 20, 28],
    ])
  })
})

describe('computeGeneralClubStandings (o total do clube é o da geral oficial)', () => {
  // Regressão: a app somava a coletiva de cada prova (461) quando a geral oficial dá 513.
  const page: GeneralPage = {
    season: '2026/2027',
    stageCodes: ['P1', 'P2'],
    rows: [
      gen(1, 'Ana Um', URC_FULL, { P1: 15, P2: 15 }),
      gen(2, 'Beto Dois', URC_FULL, { P1: 13 }),
      gen(1, 'Caio Tres', 'OS GALGOS', { P1: 15, P2: 13 }, 'M35'),
      gen(2, 'Davi Quatro', 'OS GALGOS', { P2: 10 }, 'M35'),
      gen(3, 'Eva Solo', 'INDIVIDUAL', { P1: 11, P2: 11 }, 'M35'),
    ],
  }
  const prova = [
    { code: 'P1', rows: [{ pos: 1, sigla: 'FORA', name: 'CLUBE DE FORA', athletes: 3, points: 40 }, { pos: 2, sigla: URC_SIGLA, name: URC_FULL, athletes: 2, points: 24 }, { pos: 3, sigla: 'GALGOS', name: 'OS GALGOS', athletes: 1, points: 13 }] },
    { code: 'P2', rows: [{ pos: 1, sigla: 'GALGOS', name: 'OS GALGOS', athletes: 2, points: 20 }, { pos: 2, sigla: URC_SIGLA, name: URC_FULL, athletes: 1, points: 13 }] },
    { code: 'P3', rows: [{ pos: 1, sigla: URC_SIGLA, name: URC_FULL, athletes: 1, points: 7 }, { pos: 2, sigla: 'NOVO', name: 'CLUBE NOVO', athletes: 1, points: 5 }] },
  ]
  const clubs = computeGeneralClubStandings(page, prova, '2026/2027')
  const urc = clubs.find((c) => c.is_urc)!

  it('soma os pontos da geral por equipa; nas provas que a geral ainda não tem, conta a coletiva', () => {
    expect(urc.points_per_stage).toEqual({ P1: 28, P2: 15, P3: 7 })
    expect(urc.total).toBe(50)
  })
  it('guarda a versão da prova para mostrar a diferença', () => {
    expect(urc.points_per_stage_prova).toEqual({ P1: 24, P2: 13, P3: 7 })
    expect(urc.total_prova).toBe(44)
  })
  it('clubes de fora de Cascais e individuais não entram, nem nas provas que a geral ainda não tem; empates partilham o lugar', () => {
    expect(clubs.map((c) => [c.pos, c.team, c.total])).toEqual([
      [1, URC_FULL, 50],
      [2, 'OS GALGOS', 38],
    ])
    // Sem geral nenhuma (época a começar): ficam todos os clubes da coletiva
    const semGeral = computeGeneralClubStandings({ season: 'x', stageCodes: [], rows: [] }, prova, 'x')
    expect(semGeral.map((c) => c.team)).toContain('CLUBE NOVO')
    const tie = computeGeneralClubStandings(
      { season: 'x', stageCodes: ['P1'], rows: [gen(1, 'A A', 'B CLUBE', { P1: 5 }), gen(1, 'C C', 'A CLUBE', { P1: 5 }), gen(1, 'D D', 'C CLUBE', { P1: 5 }), gen(2, 'E E', 'D CLUBE', { P1: 1 })] },
      [],
      'x',
    )
    expect(tie.map((c) => c.pos)).toEqual([1, 1, 1, 4])
  })
})

describe('buildOfficialGeneral', () => {
  it('pontos da geral, com os da prova só onde são diferentes', () => {
    const g = [gen(1, 'Bruno Silva', URC_FULL, { P1: 15, P2: 15 }), gen(2, 'Rui Igual', 'OS GALGOS', { P1: 13 })]
    const p1 = [row(1, 'BRUNO SILVA', URC_SIGLA, 15), row(2, 'RUI IGUAL', 'GALGOS', 13)]
    const p2 = [row(1, 'FORA', 'FORA', 15), row(2, 'BRUNO SILVA', URC_SIGLA, 13)]
    const out = buildOfficialGeneral(g, {
      P1: matchStageToGeneral('P1', p1, stageClubs, g).matches,
      P2: matchStageToGeneral('P2', p2, stageClubs, g).matches,
    })
    expect(out[0]).toMatchObject({ name: 'Bruno Silva', total: 30, stages: 2, urc: true, pts: { P1: 15, P2: 15 }, pts_prova: { P2: 13 } })
    expect(out[1].pts_prova).toBeUndefined()
  })
})
