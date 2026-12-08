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
