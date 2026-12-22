import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { mapUrl } from '../../src/utils/mapLink'

const read = (p: string) => readFileSync(new URL(`../../src/${p}`, import.meta.url), 'utf8')

describe('local que abre no mapa', () => {
  it('pesquisa o local em Portugal, com os acentos codificados', () => {
    expect(mapUrl('Abóboda')).toBe('https://www.google.com/maps/search/?api=1&query=Ab%C3%B3boda%2C%20Portugal')
    expect(mapUrl('Sede & Bar, Portugal')).toBe('https://www.google.com/maps/search/?api=1&query=Sede%20%26%20Bar%2C%20Portugal')
  })
  it('sem local certo não há ligação', () => {
    expect(mapUrl('')).toBeNull()
    expect(mapUrl(undefined)).toBeNull()
    expect(mapUrl('Local a definir')).toBeNull()
    expect(mapUrl('Por confirmar')).toBeNull()
  })
})

describe('pontos 6 a 16 da auditoria', () => {
  it('o Troféu e a Equipa estão na barra lateral, para todos', () => {
    const s = read('layout/Sidebar.tsx')
    expect(s).toMatch(/to: '\/trofeu', label: 'Troféu'[^}]*key: 'r' \}/)
    expect(s).toMatch(/to: '\/equipa', label: 'Equipa'[^}]*key: 't' \}/)
  })
  it('depois da prova os resultados vêm primeiro e só aparecem uma vez', () => {
    const s = read('components/RaceDetail.tsx')
    expect(s.indexOf('{resultsFirst && resultsBlock}')).toBeGreaterThan(-1)
    expect(s.indexOf('{resultsFirst && resultsBlock}')).toBeLessThan(s.indexOf("'A minha inscrição'} />"))
    expect(s).toContain('{!resultsFirst && resultsBlock}')
  })
  it('confirmar pedidos não substitui a inscrição do próprio administrador', () => {
    expect(read('components/RaceDetail.tsx')).not.toMatch(/canManage && pendingCount > 0 \? \(/)
  })
  it('em Gerir, os pedidos vêm antes dos dados do Troféu', () => {
    const s = read('pages/AdminPage.tsx')
    expect(s.indexOf('<SectionTitle title="Inscrições e dorsais" />')).toBeLessThan(s.indexOf('title="Dados do Troféu"'))
  })
  it('um só nome para atualizar', () => {
    for (const f of ['components/RaceDetail.tsx', 'components/RefreshStageResultsButton.tsx', 'pages/AdminPage.tsx', 'pages/TrofeuPage.tsx'])
      expect(read(f)).not.toMatch(/Sincronizar|Procurar (novos )?documentos|Atualizar classificações|Atualizar dados do site/)
  })
  it('no dia da prova, o único "Atualizar" também procura os documentos', () => {
    const s = read('components/RaceDetail.tsx')
    expect(s).toContain('docsRaceId={isPast ? undefined : race.id}')
    // Sem etapa não há bloco de classificação: fica o botão dos documentos
    expect(s).toContain('const canRefreshResults = Boolean(stageCode) && canRefreshStageResults({')
    expect(read('components/RefreshStageResultsButton.tsx')).toContain('if (docsRaceId) await checkRaceDocumentsNow(docsRaceId)')
  })
  it('repor dados só na demonstração, e plurais escritos por extenso', () => {
    expect(read('pages/ProfilePage.tsx')).toMatch(/role === 'admin' && !isSupabaseConfigured && \(/)
    expect(read('context/AppContext.tsx')).not.toMatch(/\(ões\)|\(ais\)/)
  })
  it('as provas do Troféu chamam-se Etapa', () => {
    expect(read('pages/TrofeuStagePage.tsx') + read('components/TrofeuStandings.tsx')).not.toMatch(/`Prova \$\{/)
  })
})

describe('introdução à app', () => {
  it('a resposta acompanha a mudança de utilizador e "Saltar" fecha sempre', () => {
    const s = read('utils/onboarding.ts')
    // Um booleano guardado ficava com a resposta do utilizador anterior; e sem `write` o ecrã não fechava
    expect(s).toContain('visible: !ids.includes(id)')
    expect(s).toContain('write(saved.includes(id) ? saved : [...saved, id])')
  })
})
