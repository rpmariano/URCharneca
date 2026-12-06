# URCharneca — instruções para Claude Code

App da equipa de atletismo da U.R. Charneca: React 19 + Vite + TypeScript + Tailwind, dados no Supabase
(projeto `iflwqojmcrazprehzzpb`), publicada no GitHub Pages. Interface e comunicação em **português de Portugal**.

## Papéis — ler primeiro

Antes de qualquer trabalho: `git branch --show-current` e ler o papel em [`.claude/roles/`](.claude/roles/README.md).

| Pasta | Ramo | Papel |
|---|---|---|
| `URCharneca` | `main` | Hub do `.git`. **Ninguém edita aqui.** |
| `URCharneca-claude` | `dev-claude` | Coordenador: único que faz push e merges |
| `URCharneca-front` | `dev-front` | Especialista Frontend: commit local, nunca push nem merge |
| `URCharneca-back` | `dev-back` | Especialista Backend: commit local, nunca push nem merge |

Ramo desconhecido (ex.: uma sessão noutra pasta)? Perguntar ao utilizador antes de mexer em ramos.

## O QUE CADA PUSH FAZ — ler antes de qualquer push

| Push para | O que acontece |
|---|---|
| `dev-claude`, `dev-front`, `dev-back`, `dev` | **Nada em produção.** Só corre o CI (testes, tipos, build). |
| `main` | **PRODUÇÃO.** O site (GitHub Pages) é publicado. Se tocar `supabase/functions/**`, a Edge Function também é publicada no Supabase. |

- **Não há base de dados de desenvolvimento.** O modo de demonstração (sem `VITE_SUPABASE_*`) é o único sítio seguro para experimentar; tudo o que fala com o Supabase fala com **produção**.
- **Migrations (`supabase/migrations/**`, `*.sql`) não vão em nenhum deploy automático.** Aplicam-se à mão (MCP `apply_migration`) **antes** do push a `main` que as usa, e o relatório diz "migration X aplicada".
- `dev` e `main` nunca podem divergir em `supabase/functions/**`: depois de levar uma função a `dev`, levá-la a `main` logo que o utilizador autorize.

## Fluxo de deploy (coordenador)

1. `git add <ficheiros>` — nunca `git add -A` nem `git commit -a`. Nunca adicionar ficheiros que não são teus (lockfiles, rascunhos, `docs/*.pdf`, `.claude/launch.json` de outras sessões).
2. Commit + push de `dev-claude` (o hook `pre-push` corre testes, build e revisão por IA; demora minutos: correr em background).
3. `git fetch`, ver o lock de `dev`, merge em `dev` e push **por SHA explícito** (`git push origin <sha>:refs/heads/dev`), **sem pedir autorização**.
4. `main` **só com pedido explícito e fresco do utilizador**, nunca reaproveitado de pedidos anteriores. Antes: agente `.claude/agents/pre-deploy-reviewer.md` sobre `git diff origin/main...dev`.
5. Nunca `git commit`/`git push` diretamente em `main`. Nunca `--force`. `--no-verify` só se o utilizador o decidir.

## Antes de um merge para `dev` ou `main`

- Build e testes antes do push (`npx tsc -b`, `npm test`, `npm run build`). Não assumir que o merge é limpo.
- Tocou `supabase/functions/**`: também `deno check --node-modules-dir=none supabase/functions/trofeu-sync/index.ts`.
- Tocou backend ou SQL: rever com cuidado de produção (RLS, dados reais, contratos com o cliente).
- Tocou UI: ver no browser em modo de demonstração (configuração `demo` em `.claude/launch.json`, porta 5174), no telemóvel e no computador.
- Cada correção de bug traz um teste que falhava antes e passa depois.

## Coordenação entre sessões (lock)

Ficheiro `.claude-session-lock.<ramo>.json` na raiz, **com commit**:

```json
{ "session": "<nome da sessão>", "startedAt": "<ISO>", "heartbeatAt": "<ISO>" }
```

- **Ao começar** (antes do primeiro commit): `git fetch` e ler `git show origin/<ramo>:.claude-session-lock.<ramo>.json`. Se o `heartbeatAt` for de há menos de **45 min**, parar e perguntar ao utilizador. Senão, escrever o lock no primeiro commit e fazer push cedo.
- **Durante a sessão:** atualizar `heartbeatAt` em cada push (pode ir no commit de trabalho).
- Antes de fazer push a `dev`, ver também o lock de `dev`.
- Não há limpeza garantida no fim: a janela de 45 min é a rede de segurança.

## Git

- Nunca `git checkout` para outro ramo dentro de uma pasta de papel.
- O stash é partilhado entre pastas: nunca `git stash`/`git stash pop` sem nome; preferir um commit WIP.
- Os hooks vêm de `.githooks/` (`git config core.hooksPath .githooks`, já ativado no `.git` partilhado).

## Supabase (MCP)

`.mcp.json` define o servidor `supabase-urcharneca`, preso ao projeto `iflwqojmcrazprehzzpb`. Lê o token da variável de utilizador do Windows `SUPABASE_URCHARNECA_TOKEN` (criada pelo dono; nunca no repositório nem no chat). Aprovar em cada pasta em `.claude/settings.local.json`: `{ "enabledMcpjsonServers": ["supabase-urcharneca"] }`. Só carrega no arranque.

## Comandos

| | |
|---|---|
| Testes | `npm test` (Vitest, `tests/unit/**`) |
| Tipos | `npx tsc -b` |
| Build | `npm run build` |
| Função | `deno check --node-modules-dir=none supabase/functions/trofeu-sync/index.ts` |
| Demo | `npm run dev -- --port 5174` com `VITE_SUPABASE_URL=` e `VITE_SUPABASE_ANON_KEY=` vazios |
