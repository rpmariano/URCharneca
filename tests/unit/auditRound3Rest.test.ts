import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import type { Race, RaceRegistration } from '../../src/types'
import { TRANSPORT_LABELS } from '../../src/types'
import { directoryStep } from '../../src/hooks/useTeamDirectory'
import { carpoolRow } from '../../src/utils/carpool'
import { dayPlan } from '../../src/utils/nextForMe'
import type { TeamMember } from '../../src/utils/teamDirectory'
import { startStep } from '../../src/utils/escalaoStart'
import { unregisteredText } from '../../src/utils/registrationActions'
import { canStartTracking } from '../../src/utils/tracking'
import { transportHelp } from '../../src/utils/transport'

const auth = { loginWithEmail: vi.fn(), loginWithGoogle: vi.fn(), signUpWithEmail: vi.fn(), requestPasswordReset: vi.fn(), updatePassword: vi.fn(), recoveryMode: false }
vi.mock('../../src/context/AppContext', () => ({ useApp: () => auth }))

const reg = (over: Partial<RaceRegistration> = {}) =>
  ({ id: 'r', athlete_id: 'ana', athlete_name: 'Ana Pires', is_dependent: false, transport_mode: 'carpool_offer', carpool_seats: 3, ...over }) as RaceRegistration

describe('boleias: ligar a quem dá ou precisa', () => {
  const team: TeamMember[] = [
    { kind: 'adult', id: 'ana', name: 'Ana Pires', phone: ' 912 345 678 ' },
    { kind: 'adult', id: 'rui', name: 'Rui Costa', phone: null },
    { kind: 'child', id: 'jovem', name: 'Leonor Pires', guardians: ['Rui Costa', 'Ana Pires'] },
    { kind: 'child', id: 'jovem2', name: 'Gil Costa', guardians: ['Rui Costa'] },
  ]
  const need = (over: Partial<RaceRegistration>) => reg({ transport_mode: 'carpool_need', carpool_seats: undefined, ...over })
  it('mostra os lugares e a quem ligar', () => {
    expect(carpoolRow(reg(), 'eu', team)).toEqual({ detail: 'Leva até 3 pessoas', call: { name: 'Ana Pires', phone: '912 345 678' } })
    expect(carpoolRow(reg({ carpool_seats: 1 }), 'eu', team).detail).toBe('Leva até 1 pessoa')
  })
  it('por uma criança atende o adulto que a inscreveu', () => {
    const kid = need({ athlete_name: 'Tomás Pires', is_dependent: true, dependent_id: 'filho' })
    expect(carpoolRow(kid, 'eu', team)).toEqual({ detail: 'Fala com Ana Pires', call: { name: 'Ana Pires', phone: '912 345 678' } })
  })
  it('por um jovem com conta própria atende um responsável, o que tiver telefone', () => {
    expect(carpoolRow(need({ athlete_id: 'jovem' }), 'eu', team)).toEqual({ detail: 'Fala com Ana Pires', call: { name: 'Ana Pires', phone: '912 345 678' } })
    expect(carpoolRow(need({ athlete_id: 'jovem2' }), 'eu', team)).toEqual({ detail: 'A cargo de Rui Costa, sem telefone na ficha' })
    // O responsável sou eu, ou há dois adultos com esse nome: sem botão
    expect(carpoolRow(need({ athlete_id: 'jovem' }), 'ana', team)).toEqual({ detail: '' })
    const twins: TeamMember[] = [...team, { kind: 'adult', id: 'ana2', name: 'Ana Pires', phone: '960 000 000' }]
    expect(carpoolRow(need({ athlete_id: 'jovem' }), 'eu', twins).call).toBeUndefined()
  })
  it('responsável só conhecido pelo nome: não diz que lhe falta o telefone', () => {
    const lone: TeamMember[] = [{ kind: 'child', id: 'jovem', name: 'Gil Silva', guardians: ['Zé Silva'] }]
    expect(carpoolRow(need({ athlete_id: 'jovem' }), 'eu', lone)).toEqual({ detail: 'A cargo de Zé Silva' })
  })
  it('a lista da equipa pede-se uma vez; em erro espera pela rede e, já carregada, não se repete', () => {
    expect(directoryStep(true, 'loading')).toBe('load')
    expect(directoryStep(true, 'error')).toBe('wait')
    expect(directoryStep(true, 'ready')).toBe('idle')
    expect(directoryStep(true, 'demo')).toBe('idle')
    expect(directoryStep(false, 'loading')).toBe('idle')
  })
  it('sem botão para mim, sem telefone na ficha, fora da lista ou enquanto a lista não chega', () => {
    expect(carpoolRow(reg(), 'ana', team)).toEqual({ detail: 'Leva até 3 pessoas' })
    expect(carpoolRow(reg({ athlete_id: 'rui' }), 'eu', team)).toEqual({ detail: 'Leva até 3 pessoas. Sem telefone na ficha' })
    expect(carpoolRow(need({ athlete_id: 'saiu' }), 'eu', team)).toEqual({ detail: 'Sem contacto na lista da equipa' })
    expect(carpoolRow(reg(), 'eu', null)).toEqual({ detail: 'Leva até 3 pessoas' })
  })
})

describe('inscrição: o que cada transporte quer dizer nesta prova', () => {
  const race = { van_available: false, meeting_time: '08:30', meeting_point: 'Tenda da U.R. Charneca' }
  it('o ponto de encontro diz a hora e o local, ou o que falta marcar', () => {
    expect(transportHelp('meeting_point', race)).toBe('Encontras a equipa às 08:30. Local: Tenda da U.R. Charneca.')
    expect(transportHelp('meeting_point', race, true)).toBe('Encontra a equipa às 08:30. Local: Tenda da U.R. Charneca.')
    expect(transportHelp('meeting_point', { ...race, meeting_point: undefined })).toBe('Encontras a equipa às 08:30. O local ainda não está marcado.')
    expect(transportHelp('meeting_point', { ...race, meeting_time: undefined })).toBe('A hora do encontro ainda não está marcada. Local: Tenda da U.R. Charneca.')
    expect(transportHelp('meeting_point', { van_available: true })).toMatch(/ainda não está marcado/)
  })
  it('a hora do encontro aparece no Explorar mesmo sem local marcado', () => {
    const r = { ...race, id: 'p', title: 'Prova', date: '2027-01-10', start_time: '21:30', meeting_point: undefined } as unknown as Race
    const who = { userId: 'ana', genderOf: () => 'F' as const, waiting: () => false }
    expect(dayPlan(r, [reg({ transport_mode: 'meeting_point', distance: '10 km', escalao: 'Seniores' })], who).rows).toEqual([{ time: '08:30', text: 'Encontro da equipa' }])
  })
  it('meios próprios só fala da carrinha quando há uma', () => {
    expect(transportHelp('own_transport', race)).not.toMatch(/carrinha/)
    expect(transportHelp('own_transport', { ...race, van_available: true })).toMatch(/não ocupas lugar na carrinha/)
    expect(transportHelp('own_transport', { ...race, van_available: true }, true)).toMatch(/não ocupa lugar na carrinha/)
  })
})

describe('inscrição: a hora da partida só é certa quando se sabe', () => {
  const me = { distance: 'Por confirmar', escalao: 'Seniores' }
  const starts = [{ time: '09:30', meters: 6200, escaloes: 'SENIORES M' }, { time: '10:20', meters: 3300, escaloes: 'SENIORES F' }]
  it('etapa do Troféu sem croqui: é a hora prevista da primeira partida', () => {
    const race = { start_time: '09:30', category: 'trofeu_cascais' }
    expect(startStep(race, me)).toEqual({ label: 'Primeira partida', text: 'prevista para as 09:30. A hora de cada escalão sai no croqui.', done: false })
    expect(startStep({ ...race, croqui_starts: [], documents: [{ type: 'croqui' }] }, me)?.text).toBe('prevista para as 09:30. A hora de cada escalão está no croqui.')
  })
  it('com o croqui, ou fora do Troféu, continua a ser a hora certa', () => {
    expect(startStep({ start_time: '09:30', category: 'trofeu_cascais', croqui_starts: starts }, me, 'F')).toEqual({ label: 'Partida', text: 'às 10:20.', done: true })
    expect(startStep({ start_time: '09:30', category: 'trofeu_cascais', croqui_starts: starts }, { ...me, escalao: '' })).toEqual({ label: 'Primeira partida', text: 'às 09:30.', done: true })
    expect(startStep({ start_time: '21:30', category: 'equipa' }, me)).toEqual({ label: 'Partida', text: 'às 21:30.', done: true })
    expect(startStep({ start_time: '10:00', category: 'trofeu_cascais', croqui_starts: starts }, me, 'F')?.done).toBe(false)
    expect(startStep({ start_time: '', category: 'equipa' }, me)).toBeNull()
  })
})

describe('janelas da prova', () => {
  it('"Concluir" diz quem ainda não ficou inscrito', () => {
    expect(unregisteredText(false, [])).toBe('')
    expect(unregisteredText(true, [])).toBe('Ainda sem inscrição: tu.')
    expect(unregisteredText(true, ['Tomás Pires'])).toBe('Ainda sem inscrição: tu e Tomás.')
    expect(unregisteredText(false, ['Tomás Pires', 'Inês Pires', 'Leonor Pires'])).toBe('Ainda sem inscrição: Tomás, Inês e Leonor.')
  })
  it('a janela das carrinhas não se fecha ao tocar fora', () => {
    expect(readFileSync('src/components/RaceDetail.tsx', 'utf8')).toMatch(/<Sheet persistent .*ariaLabel="Gerir carrinhas e condutores"/)
  })
  it('a ligação em direto só se propõe na véspera e no dia', () => {
    expect(canStartTracking('2027-01-10', '2026-12-24')).toBe(false)
    expect(canStartTracking('2027-01-10', '2027-01-08')).toBe(false)
    expect(canStartTracking('2027-01-10', '2027-01-09')).toBe(true)
    expect(canStartTracking('2027-01-10', '2027-01-10')).toBe(true)
    expect(canStartTracking('2027-01-10', '2027-01-11')).toBe(false)
  })
})

describe('entrada e textos', () => {
  it('os filtros de Inscrições e Equipa ficam alinhados com a lista', () => {
    // A regra que centra a coluna (.page-read) anula as margens negativas: com px-5 os botões ficavam 20 px para dentro
    for (const page of ['RegistrationsPage', 'TeamPage']) {
      expect(readFileSync(`src/pages/${page}.tsx`, 'utf8')).toMatch(/<div className="!mt-0 py-3 border-b [^"]*">\s*<Segmented/)
    }
  })
  it('"Primeiro acesso" vem antes do formulário', async () => {
    const { LoginPage } = await import('../../src/pages/LoginPage')
    const html = renderToStaticMarkup(createElement(LoginPage))
    expect(html.indexOf('Primeiro acesso')).toBeGreaterThan(0)
    expect(html.indexOf('Primeiro acesso')).toBeLessThan(html.indexOf('type="email"'))
    expect(html.match(/Primeiro acesso/g)).toHaveLength(1)
  })
  it('os nomes curtos do transporte leem-se como uma frase, sobre qualquer pessoa', () => {
    for (const { short } of Object.values(TRANSPORT_LABELS)) expect(short).toMatch(/^[A-ZÁÉ][a-záàâãéêíóôõúç ]+$/)
    expect(TRANSPORT_LABELS.carpool_need.short).toBe('Precisa de boleia')
    expect(TRANSPORT_LABELS.carpool_offer.short).toBe('Dá boleia')
  })
  it('a introdução cumprimenta sem adivinhar o género', () => {
    expect(readFileSync('src/components/Intro.tsx', 'utf8')).not.toMatch(/Bem-vind[oa]/)
  })
})
