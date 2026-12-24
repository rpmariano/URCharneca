import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { Race, RaceRegistration } from '../../src/types'
import { noticeText } from '../../supabase/functions/send-push/rules'
import { isPlaceholderDistances } from '../../supabase/functions/trofeu-sync/parse'
import { raceCreatedText } from '../../src/utils/changeNotice'
import { distancesFromInput, distancesToInput, isDistanceTbd } from '../../src/utils/display'
import { registeredDistance } from '../../src/utils/escalaoStart'
import { dayPlan } from '../../src/utils/nextForMe'
import { formTransport } from '../../src/utils/transport'

vi.mock('../../src/context/AppContext', () => ({
  useApp: () => ({
    isAdminView: true,
    currentUser: { id: 'eu', name: 'Rita Exemplo', escalao: 'Seniores' },
    profiles: [],
    createRace: vi.fn(),
    updateRace: vi.fn(),
    registerForRace: vi.fn(),
    showToast: vi.fn(),
  }),
}))
vi.mock('../../src/components/Sheet', () => ({ Sheet: ({ children }: { children: unknown }) => children }))

const race = (over: Partial<Race> = {}) =>
  ({
    id: 'p',
    title: 'Prova',
    date: '2027-01-10',
    start_time: '09:30',
    van_available: true,
    van_departure_time: '08:00',
    van_departure_location: 'Sociedade U.R. Charneca',
    meeting_time: '08:30',
    meeting_point: 'Parque da Abóboda',
    croqui_starts: [
      { time: '09:30', meters: 6200, escaloes: ['Seniores Masculinos'] },
      { time: '10:20', meters: 3300, escaloes: ['Seniores Femininos'] },
      { time: '11:00', meters: 650, escaloes: ['Benjamins Masculinos'] },
    ],
    ...over,
  }) as unknown as Race
const mine = (over: Partial<RaceRegistration> = {}) =>
  ({ id: 'r1', race_id: 'p', athlete_id: 'eu', athlete_name: 'Rita Exemplo', is_dependent: false, distance: '3,3 km às 10:20', escalao: 'Seniores', transport_mode: 'van_roundtrip', status: 'interested', ...over }) as RaceRegistration
const son = (over: Partial<RaceRegistration> = {}) =>
  mine({ id: 'r2', athlete_name: 'Tomás Exemplo', is_dependent: true, dependent_id: 'filho', distance: '650 m às 11:00', escalao: 'Benjamins', ...over })
const who = { userId: 'eu', genderOf: (r: RaceRegistration) => (r.is_dependent ? ('M' as const) : ('F' as const)), waiting: () => false }

describe('Explorar: a que horas sair de casa', () => {
  it('mostra a carrinha, a minha partida e a da criança, por ordem', () => {
    expect(dayPlan(race(), [mine(), son()], who).rows).toEqual([
      { time: '08:00', text: 'Saída da carrinha, Sociedade U.R. Charneca' },
      { time: '10:20', text: 'A tua partida' },
      { time: '11:00', text: 'Partida do Tomás' },
    ])
  })
  it('só a criança está inscrita: o adulto vê a partida dela', () => {
    expect(dayPlan(race(), [son()], who).rows.map((r) => r.text)).toContain('Partida do Tomás')
  })
  it('quem vai por si vê o encontro e não a carrinha', () => {
    expect(dayPlan(race(), [mine({ transport_mode: 'own_transport' })], who).rows).toEqual([
      { time: '08:30', text: 'Encontro da equipa, Parque da Abóboda' },
      { time: '10:20', text: 'A tua partida' },
    ])
  })
  it('em lista de espera não promete lugar na carrinha', () => {
    expect(dayPlan(race(), [mine()], { ...who, waiting: () => true }).rows[0].text).toBe('Saída da carrinha, se houver lugar, Sociedade U.R. Charneca')
  })
  it('quem pediu carrinha vê o encontro se ainda não tem lugar ou se a carrinha não tem hora', () => {
    const meeting = { time: '08:30', text: 'Encontro da equipa, Parque da Abóboda' }
    expect(dayPlan(race(), [mine()], who).rows).not.toContainEqual(meeting)
    expect(dayPlan(race(), [mine()], { ...who, waiting: () => true }).rows).toContainEqual(meeting)
    expect(dayPlan(race({ van_departure_time: undefined }), [mine()], who).rows).toContainEqual(meeting)
    expect(dayPlan(race({ van_available: false }), [mine()], who).rows.map((r) => r.time)).toEqual(['08:30', '10:20'])
  })
  it('sem horas marcadas não inventa nenhuma; com o croqui em dúvida mostra as duas', () => {
    expect(dayPlan(race({ van_departure_time: undefined, meeting_time: undefined, croqui_starts: undefined }), [mine()], who)).toEqual({ rows: [], doubts: [] })
    const plan = dayPlan(race({ start_time: '10:00' }), [mine(), son()], who)
    expect(plan.rows.map((r) => r.time)).toEqual(['08:00'])
    expect(plan.doubts).toHaveLength(2)
    expect(plan.doubts[1]).toMatch(/^Partida do Tomás: .*11:00/)
  })
})

describe('prova nova sem dados inventados', () => {
  it('a distância vazia fica por confirmar, nunca 10 km', () => {
    expect(distancesFromInput('')).toEqual(['Por confirmar'])
    expect(isDistanceTbd(distancesFromInput(' , '))).toBe(true)
    expect(distancesFromInput('10 km, 5,5 km')).toEqual(['10 km', '5,5 km'])
  })
  it('editar uma prova por confirmar mostra o campo vazio e guarda o texto que já tinha', () => {
    const before = ['A confirmar (croqui ainda não publicado)']
    expect(distancesToInput(before)).toBe('')
    expect(distancesFromInput('', before)).toEqual(before)
    expect(distancesFromInput('', ['10 km'])).toEqual(['Por confirmar'])
    expect(distancesToInput(['10 km', '5 km'])).toBe('10 km, 5 km')
  })
  it('quem se inscreveu antes de haver distância passa a ver a da prova', () => {
    const reg = { distance: 'Por confirmar', is_dependent: false, escalao: 'Seniores' }
    expect(registeredDistance({ distances: ['Por confirmar'] }, reg)).toBe('Por confirmar')
    expect(registeredDistance({ distances: ['10 km'] }, reg)).toBe('10 km')
    expect(registeredDistance({ distances: ['10 km', '5 km'] }, reg)).toBe('Por confirmar')
    expect(registeredDistance({ distances: ['10 km'] }, { ...reg, distance: '5 km' })).toBe('5 km')
  })
  it('uma criança nunca vê a distância de outro escalão', () => {
    const kid = (escalao: string) => ({ distance: 'Por confirmar', is_dependent: true, escalao })
    // Um só algarismo também é escalão
    expect(registeredDistance({ distances: ['10 km'], children_distances: ['Sub-8: 200 m'] }, kid('Benjamins B (Sub-12)'))).toBe('Por confirmar')
    for (const only of ['Sub-12: 650 m', 'Sub 12: 650 m']) {
      const race = { distances: ['10 km'], children_distances: [only] }
      expect(registeredDistance(race, kid('Sub-16'))).toBe('Por confirmar')
      expect(registeredDistance(race, kid('Sub-12'))).toBe(only)
      // Ficha sem escalão: não se sabe se é desta idade
      expect(registeredDistance(race, kid(''))).toBe('Por confirmar')
    }
  })
  it('a sincronização do Troféu reconhece a distância que a app deixa por confirmar', () => {
    expect(isPlaceholderDistances(distancesFromInput(''))).toBe(true)
    expect(isPlaceholderDistances(['10 km'])).toBe(false)
  })
  it('o formulário abre com a data, a hora e a distância em branco, e pede a data e a hora', async () => {
    const { CreateRaceModal } = await import('../../src/components/CreateRaceModal')
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(CreateRaceModal, { onClose: () => {} })))
    const inputs = html.match(/<input[^>]*>/g) ?? []
    const date = inputs.find((i) => i.includes('type="date"'))
    const time = inputs.find((i) => i.includes('type="time"'))
    expect(date).toMatch(/required/)
    expect(date).toContain('value=""')
    expect(time).toMatch(/required/)
    expect(time).toContain('value=""')
    expect(html).not.toContain('value="10 km"')
  })
  it('ao publicar diz que a equipa foi avisada', () => {
    expect(raceCreatedText({ title: 'Corrida do Tejo', category: 'equipa' })).toBe('Prova "Corrida do Tejo" publicada. A equipa foi avisada.')
    expect(raceCreatedText({ title: 'Corrida do Tejo', category: 'individual' })).toBe('Prova "Corrida do Tejo" sugerida à equipa.')
  })
})

describe('mensagem só depois de gravar', () => {
  it('criar uma prova avisa a equipa e quem a criou depois de o servidor a aceitar', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync('src/context/AppContext.tsx', 'utf8').replace(/\r\n/g, '\n')
    const body = src.slice(src.indexOf('const createRace ='), src.indexOf('const announceChange ='))
    expect(body).toMatch(/persistThen\(/)
    expect(body.indexOf('persistThen(')).toBeLessThan(body.indexOf('pushNotification('))
    expect(body.indexOf('pushNotification(')).toBeLessThan(body.indexOf('onSaved?.(newRace)'))
    expect(body).not.toMatch(/showToast\(/)
  })
})

describe('transporte da criança', () => {
  it('acompanha o do adulto enquanto ninguém o mudar', () => {
    expect(formTransport(undefined, undefined, 'carpool_need', true)).toBe('carpool_need')
    expect(formTransport('own_transport', undefined, 'carpool_need', true)).toBe('own_transport')
  })
  it('uma inscrição já feita mantém o transporte dela; quem dá boleia leva a criança no carro', () => {
    expect(formTransport(undefined, 'van_roundtrip', 'carpool_need', true)).toBe('van_roundtrip')
    expect(formTransport(undefined, undefined, 'carpool_offer', true)).toBe('own_transport')
    expect(formTransport(undefined, undefined, 'carpool_offer')).toBe('carpool_offer')
  })
})

describe('introdução', () => {
  it('não diz aos pais que criam o perfil da criança: isso é do administrador', async () => {
    const { readFileSync } = await import('node:fs')
    const src = readFileSync('src/components/Intro.tsx', 'utf8')
    expect(src).not.toMatch(/Cria o perfil de cada criança|adicionar criança/)
    expect(src).toContain('O administrador cria o perfil da criança')
    expect(src).toContain('associa-la a ti')
  })
})

describe('alerta no telemóvel', () => {
  it('a data lê-se como na app', () => {
    expect(noticeText('2026-12-25 às 18:00 — Quinta da Marinha, Cascais.')).toBe('Sex, 25 Dez às 18:00. Quinta da Marinha, Cascais.')
    expect(noticeText('2026-12-25 às 18:00:00 — Parque')).toBe('Sex, 25 Dez às 18:00. Parque')
    expect(noticeText('2026-12-13 — Sede. Já não se realiza.')).toBe('Dom, 13 Dez. Sede. Já não se realiza.')
  })
  it('texto escrito à mão: as listas e as datas que não são da app ficam como estão', () => {
    expect(noticeText('Levar:\n— água\n— dorsal')).toBe('Levar:\n— água\n— dorsal')
    expect(noticeText('Levar:\n  — água')).toBe('Levar:\n  — água')
    expect(noticeText('2026-12-25 às 18:00-19:30, no Parque')).toBe('2026-12-25 às 18:00-19:30, no Parque')
    expect(noticeText('2026-12-25-27 estágio')).toBe('2026-12-25-27 estágio')
    expect(noticeText('Jantar — sede — 20h')).toBe('Jantar, sede, 20h')
    expect(noticeText('2026-12-25 às 18:00')).toBe('Sex, 25 Dez às 18:00.')
  })
  it('o resto do texto não muda, e uma data impossível fica como está', () => {
    expect(noticeText('Já te podes inscrever em "Corrida" (Qui, 7 Jan, Oeiras).')).toBe('Já te podes inscrever em "Corrida" (Qui, 7 Jan, Oeiras).')
    expect(noticeText('2026-02-31 às 18:00 — Sede')).toBe('2026-02-31 às 18:00, Sede')
    expect(noticeText(null)).toBe('')
  })
})

describe('editar uma prova', () => {
  it('quem já tinha hora não a pode apagar; uma prova antiga sem hora guarda-se na mesma', async () => {
    const { CreateRaceModal } = await import('../../src/components/CreateRaceModal')
    const timeInput = (start_time: string) => {
      const edited = { ...race(), title: 'X', location: 'Y', distances: ['10 km'], category: 'equipa', start_time } as Race
      const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(CreateRaceModal, { race: edited, onClose: () => {} })))
      return html.match(/<input[^>]*type="time"[^>]*>/)?.[0] ?? ''
    }
    expect(timeInput('09:30')).toMatch(/required/)
    expect(timeInput('')).not.toMatch(/required/)
  })
})
