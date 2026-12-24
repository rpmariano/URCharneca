import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DistanceField } from '../../src/components/DistanceField'
import { isMyRegistration } from '../../src/utils/nextForMe'
import { noticeBody } from '../../src/utils/noticeEventDate'
import { bulkConfirmText } from '../../src/utils/registrationActions'
import { extraNickname } from '../../src/utils/teamDirectory'

describe('comunicado de inscrições abertas', () => {
  it('não repete para sempre os lugares que havia no dia da publicação', () => {
    expect(noticeBody('Já te podes inscrever em "X". Há 3 vagas de transporte. Aberta a crianças.', true)).toBe(
      'Já te podes inscrever em "X". Com carrinha do clube. Aberta a crianças.'
    )
    expect(noticeBody('Já te podes inscrever em "Y". Há 1 vaga de transporte.', false)).toContain('Com carrinha do clube.')
  })
  it('não mexe no que um administrador escreveu', () => {
    const manual = 'Para o treino de sábado: Há 2 vagas de transporte. Falem com o Zé.'
    expect(noticeBody(manual, true)).toBe(manual)
  })
  it('só tira a data do início quando ela já está em evidência', () => {
    expect(noticeBody('2026-12-13 às 09:00 — Quinta', true)).toBe('Quinta')
    expect(noticeBody('2026-12-13 às 09:00 — Quinta', false)).toContain('2026-12-13')
  })
})

describe('alcunha na Equipa', () => {
  it('só aparece quando acrescenta alguma coisa ao nome', () => {
    expect(extraNickname({ name: 'Ana Ferreira', nickname: 'Ana' })).toBe('')
    expect(extraNickname({ name: 'João Pedro Silva', nickname: 'joao silva' })).toBe('')
    expect(extraNickname({ name: 'Ana Ferreira', nickname: 'Nita' })).toBe('Nita')
    expect(extraNickname({ name: 'Ana Ferreira', nickname: null })).toBe('')
  })
})

describe('de quem é a inscrição', () => {
  const kids = new Set(['filho'])
  it('um menor com conta própria reconhece a sua, gravada como dependente', () => {
    expect(isMyRegistration({ is_dependent: true, dependent_id: 'menor', athlete_id: 'mae' }, 'menor', new Set())).toBe(true)
  })
  it('a minha e a dos meus filhos sim; a de outro filho que inscrevi não', () => {
    expect(isMyRegistration({ is_dependent: false, athlete_id: 'eu' }, 'eu', kids)).toBe(true)
    expect(isMyRegistration({ is_dependent: true, dependent_id: 'filho', athlete_id: 'outro' }, 'eu', kids)).toBe(true)
    expect(isMyRegistration({ is_dependent: true, dependent_id: 'alheio', athlete_id: 'eu' }, 'eu', kids)).toBe(false)
  })
})

describe('perguntas e formulário', () => {
  it('dorsais de várias provas: avisa que sai um comunicado por prova', () => {
    expect(bulkConfirmText('bib_at_club', 4, 'Em 2 provas.', false, 2)?.details.join(' ')).toContain('São publicados 2 comunicados, um por prova,')
    expect(bulkConfirmText('bib_at_club', 4, 'x')?.details.join(' ')).toContain('É publicado um comunicado')
  })
  it('distância por confirmar não se lê duas vezes', () => {
    const tbd = 'A confirmar (croqui ainda não publicado)'
    const html = renderToStaticMarkup(createElement(DistanceField, { options: [tbd], value: tbd, onChange: () => undefined }))
    expect(html).toContain('Por confirmar')
    expect(html).not.toContain('croqui ainda')
  })
})
