import { describe, expect, it } from 'vitest'
import { docTypeFor, findPostbackTarget, hiddenFields, parseStageDocuments } from '../../supabase/functions/trofeu-sync/parse'

// HTML sintético com a mesma estrutura da página de uma competição no site do Troféu
const page = `
<form><input type="hidden" name="__VIEWSTATE" id="__VIEWSTATE" value="abc&amp;1" />
<input type="hidden" name="__EVENTVALIDATION" id="__EVENTVALIDATION" value="xyz" />
<a id="x" href="javascript:__doPostBack(&#39;ctl00$MainContent$BotaoVoltar$btnVoltarGeral&#39;,&#39;&#39;)">Voltar</a>
<a id="MainContent_EventoDetalhe_BotaoBig_3_LinkButton" href="javascript:__doPostBack(&#39;ctl00$MainContent$EventoDetalhe$BotaoBig_3$LinkButton&#39;,&#39;&#39;)"><h4>Regulamento</h4><p>Regulamentos e Notas</p></a>
</form>`

const docs = `
<table class="table" id="MainContent_EventoDetalhe_listaDocumentos_GridView_Resultados">
<thead><tr><th>Documento</th><th>Data</th><th>Hora</th></tr></thead><tbody>
<tr><td title="Abrir" onclick="window.open(&#39;/General/Download.ashx?AAA111=&#39;);"><div><span></span><a>
   Croquis</a></div></td><td>24-11-2026</td><td>19:44:13</td></tr>
<tr><td title="Abrir" onclick="window.open(&#39;/General/Download.ashx?BBB222=&#39;);"><div><a>Regulamento</a></div></td><td>24-11-2026</td><td>19:44:31</td></tr>
</tbody></table>`

describe('documentos das etapas', () => {
  it('lê os campos escondidos e o alvo do botão Regulamentos e Notas', () => {
    expect(hiddenFields(page)).toEqual({ __VIEWSTATE: 'abc&1', __EVENTVALIDATION: 'xyz' })
    expect(findPostbackTarget(page, /Regulamentos e Notas/i)).toBe('ctl00$MainContent$EventoDetalhe$BotaoBig_3$LinkButton')
    expect(findPostbackTarget(page, /Inexistente/)).toBeNull()
  })

  it('lê a lista de documentos com título, data e link', () => {
    expect(parseStageDocuments(docs)).toEqual([
      { title: 'Croquis', path: '/General/Download.ashx?AAA111=', date: '2026-11-24' },
      { title: 'Regulamento', path: '/General/Download.ashx?BBB222=', date: '2026-11-24' },
    ])
    expect(parseStageDocuments('<p>sem tabela</p>')).toEqual([])
  })

  it('classifica o tipo pelo título', () => {
    expect(docTypeFor('Croquis')).toBe('croqui')
    expect(docTypeFor('Regulamento')).toBe('regulamento_prova')
    expect(docTypeFor('Classificações')).toBe('classificacao')
    expect(docTypeFor('Lista de Inscritos')).toBe('inscritos')
    expect(docTypeFor('Nota informativa')).toBe('comunicado')
  })
})
