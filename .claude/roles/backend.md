# Papel: Backend (`dev-back`, pasta `URCharneca-back`)

Ver regras comuns e mapa de posse em [README.md](README.md).

## Área

- `supabase/functions/**`: Edge Function `trofeu-sync` (`index.ts`) e o parser puro `parse.ts`
- `supabase/migrations/**`, todos os `*.sql`, `tests/rls/**`: RLS, políticas, RPCs, secrets
- Camada de dados do cliente: `src/services/**`, `src/lib/supabaseClient.ts`

## Regras específicas

- **Não há staging nem base de dados de desenvolvimento.** O que escreves vai para produção no push do coordenador a `main`. Trabalhar com cuidado de produção.
- **Migrations não são publicadas por nenhum workflow.** Aplicar à mão (MCP `apply_migration`) **antes** do push a `main` e escrever no relatório "migration X aplicada".
- **Nunca reescrever dados guardados à mão** (ex.: classificações de épocas passadas em `trofeu_seasons`): preencher só o que está vazio, como na importação de épocas.
- Políticas novas para administradores vão `to authenticated` com `is_admin()`, nunca `to public`.
- `parse.ts` é puro (sem Deno nem rede) e testado em Vitest (`tests/unit/trofeu*.test.ts`); qualquer leitura nova do site do Troféu leva um teste com HTML/texto de fixture (`tests/fixtures/**`).
- Verificar a função com `deno check --node-modules-dir=none supabase/functions/trofeu-sync/index.ts` (usar um `DENO_DIR` próprio se a cache der problemas).
- Mudança de contrato (resposta da função, coluna nova) → avisar o Frontend com o coordenador em cópia **antes** de mudar, e manter o cliente antigo a funcionar até o novo estar publicado.
