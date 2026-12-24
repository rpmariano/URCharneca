import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const css = readFileSync(new URL('../../src/index.css', import.meta.url), 'utf8')

describe('botões dos submenus (.pill)', () => {
  it('são retos, como o resto da app', () => {
    const block = css.slice(css.indexOf('.pill {'), css.indexOf('}', css.indexOf('.pill {')))
    expect(block).toMatch(/border-radius:\s*0/)
  })
  it('o hover só existe com rato e nunca tapa o fundo do escolhido (ecrã tátil deixava o :hover preso)', () => {
    const hoverRules = css.match(/[^{}]*\.pill[^{}]*:hover[^{}]*\{/g) ?? []
    expect(hoverRules.length).toBeGreaterThan(0)
    for (const r of hoverRules) expect(r).toContain(":not([aria-pressed='true']")
    const hoverAt = css.indexOf(':hover:enabled', css.indexOf('.pill {'))
    expect(css.lastIndexOf('@media (hover: hover)', hoverAt)).toBeGreaterThan(css.indexOf('.pill {'))
  })
})

const read = (p: string) => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8')

describe('erros visíveis corrigidos (auditoria de dezembro de 2026)', () => {
  it('os ícones dos botões não encolhem quando o texto é comprido', () => {
    expect(read('components/ui.tsx')).toMatch(/whitespace-nowrap \[&>svg\]:shrink-0/)
  })
  it('no telemóvel os separadores do Explorar ficam mais juntos, para "Eventos" caber', () => {
    const at = css.indexOf('@media (max-width: 400px)')
    expect(at).toBeGreaterThan(css.indexOf('.line-tabs {'))
    expect(css.slice(at, at + 160)).toMatch(/\.line-tabs \{\s*gap: 14px/)
  })
  it('no telemóvel o dorsal do Perfil tem linha própria e não tapa o apelido', () => {
    expect(read('pages/ProfilePage.tsx')).toMatch(/basis-full sm:basis-auto/)
  })
  it('uma prova ou treino já passado não convida a ser o primeiro', () => {
    expect(read('components/RaceDetail.tsx')).toMatch(/isPast \? 'Ninguém da equipa se inscreveu/)
    expect(read('components/EventDetail.tsx')).toMatch(/past \? 'Ninguém marcou presença/)
  })
})

describe('botões do topo (calendário, criar, partilhar)', () => {
  it('são só contorno: um bloco de cor cheia parecia solto no topo', () => {
    const src = read('components/AppHeader.tsx')
    const block = src.slice(src.indexOf('export const HeaderButton'), src.indexOf('export type HeaderCalendar'))
    expect(block).toContain('border-2 bg-transparent')
    expect(block).toContain('border-[#ffe014] text-[#ffe014]')
    expect(block).not.toMatch(/ bg-\[#[0-9a-f]{6}\](?!\/)/)
  })
})
