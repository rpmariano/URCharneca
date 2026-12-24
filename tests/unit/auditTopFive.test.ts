import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DistanceField } from '../../src/components/DistanceField'
import type { Race, RaceRegistration } from '../../src/types'
import { computeVanAllocation, vanRequestTime } from '../../src/utils/formatters'
import { bulkConfirmText } from '../../src/utils/registrationActions'
import { myVanText, startingTransport, transportLabel, transportOptions, vanOutlook, vanWait } from '../../src/utils/transport'

const race = (seats = 2, over: Partial<Race> = {}) => ({ id: 'p', van_available: true, van_capacity: seats, vehicles: [], ...over }) as unknown as Race
const reg = (id: string, hour: number, over: Partial<RaceRegistration> = {}) =>
  ({ id, race_id: 'p', status: 'interested', transport_mode: 'van_roundtrip', bib_status: 'pending', created_at: `2030-01-01T0${hour}:00:00Z`, ...over }) as RaceRegistration

describe('perguntar antes de avisar a equipa', () => {
  it('dorsais no clube: diz quantos, a prova e que sai um comunicado fixado', () => {
    const t = bulkConfirmText('bib_at_club', 5, 'Prova X', true)
    expect(t?.title).toBe('Marcar 5 dorsais como no clube?')
    expect(t?.details.join(' ')).toContain('Prova X')
    expect(t?.details.join(' ')).toContain('comunicado fixado a toda a equipa')
    expect(bulkConfirmText('bib_at_club', 1, 'x')?.details.join(' ')).not.toContain('fixado')
  })
  it('confirmar inscrições também pergunta; marcar como entregue não avisa ninguém e segue', () => {
    expect(bulkConfirmText('confirm', 1, 'x')?.title).toBe('Confirmar 1 inscrição?')
    expect(bulkConfirmText('bib_delivered', 3, 'x')).toBeNull()
  })
})

describe('lugar na carrinha dito a tempo', () => {
  const regs = [reg('a', 1), reg('b', 2), reg('c', 3)]
  it('antes de enviar: um pedido novo fica atrás de quem já espera', () => {
    expect(vanOutlook(race(), regs, undefined, 'van_roundtrip')).toEqual({ wait: 2 })
    expect(vanOutlook(race(4), regs, undefined, 'van_return_only')).toEqual({ wait: 0 })
  })
  it('sem pedir carrinha, ou sem lugares definidos, não promete nem assusta', () => {
    expect(vanOutlook(race(), regs, undefined, 'own_transport')).toBeNull()
    expect(vanOutlook(race(0), regs, undefined, 'van_roundtrip')).toBeNull()
    expect(vanWait(computeVanAllocation(race(0), regs), 'a')).toBe(0)
  })
  it('alterar a inscrição mantém o lugar, mesmo num pedido antigo sem hora própria', () => {
    expect(vanRequestTime(regs[0], 'van_return_only', '2030-02-01T00:00:00Z')).toBe(regs[0].created_at)
    expect(vanOutlook(race(), regs, regs[0], 'van_return_only')).toEqual({ wait: 0 })
  })
  it('resume o meu lugar e o dos meus filhos', () => {
    const van = computeVanAllocation(race(), regs)
    expect(myVanText(van, [regs[0]])).toBe('Com lugar na carrinha')
    expect(myVanText(van, [regs[2]])).toBe('Carrinha: 1.º em espera')
    expect(myVanText(van, [regs[0], regs[2]])).toBe('1 na carrinha, 1 em espera')
    expect(myVanText(van, [reg('z', 4, { transport_mode: 'own_transport' })])).toBe('')
  })
})

describe('inscrever uma criança', () => {
  it('uma criança não dá boleia, nem herda essa escolha do adulto', () => {
    expect(transportOptions(race(), true)).not.toContain('carpool_offer')
    expect(transportOptions(race())).toContain('carpool_offer')
    expect(startingTransport('carpool_offer', true)).toBe('own_transport')
    expect(startingTransport('carpool_offer')).toBe('carpool_offer')
  })
  it('as opções falam da criança', () => {
    expect(transportLabel('own_transport', true)).toBe('Vai por meios próprios')
    expect(transportLabel('own_transport')).toBe('Vou por meios próprios')
  })
  it('com uma só distância, o formulário diz qual é', () => {
    const html = renderToStaticMarkup(createElement(DistanceField, { options: ['1 km'], value: '1 km', onChange: () => undefined }))
    expect(html).toContain('1 km')
    expect(html).not.toContain('<select')
  })
})
