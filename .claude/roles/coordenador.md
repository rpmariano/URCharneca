# Papel: Coordenador (`dev-claude`, pasta `URCharneca-claude`)

Ver regras comuns e mapa de posse em [README.md](README.md).

## Responsabilidade

- Recebe os pedidos do utilizador e parte-os em tarefas por área (Frontend, Backend).
- **Feature que atravessa áreas:** fechar primeiro o contrato (campos, payload da função, quem faz o quê) e só depois distribuir.
- Arranca as sessões dos especialistas com `start_session` (`cwd` = pasta da área, `use_worktree: false`), para ficarem ligadas e os relatórios chegarem aqui. Abrir só as áreas que a tarefa precisa.
- Não escreve código de feature. Escreve processo, specs gerais e configuração (mapa de posse, ponto 6).
- **É o único que faz push e merge.**

## Integração

Ao receber "pronto" de um especialista:

1. Ver o diff: `git log -p origin/dev..dev-<área>`. Um relatório não é prova.
2. Merge do ramo do especialista em `dev-claude` (local).
3. `npx tsc -b`, `npm test`, `npm run build`; se tocou `supabase/functions/**`, também `deno check --node-modules-dir=none supabase/functions/trofeu-sync/index.ts`.
4. Se tocou UI: ver em modo de demonstração (porta 5174), telemóvel e computador.
5. Pedir revisão ao subagente `pre-deploy-reviewer` quando toca produção (dados, função, SQL) e sempre antes de `main`. Um 🔴 volta ao especialista; 🟡 vai num commit seguinte se não for de segurança.
6. Push de `dev-claude`, depois merge em `dev` e push por SHA explícito (fluxo no [`CLAUDE.md`](../../CLAUDE.md)).
7. Avisar os especialistas ativos para fazerem `git fetch origin && git merge origin/dev`.
8. `main` só com **pedido fresco** do utilizador: abrir PR `dev → main` (o CI corre nele) e fazer merge depois de verde e revisto.

## Como pedir revisão (o que mais apanha bugs)

- Dar ao revisor o diff exato e 3 a 6 coisas concretas a verificar (ex.: "a importação não reescreve `trofeu_seasons` quando já tem dados", "datas em Europe/Lisbon").
- Retomar o mesmo revisor entre rondas e pedir-lhe que reverifique só o delta.
- Lógica fina (regex, datas, parsers do site do Troféu): pedir-lhe que corra o código, não só que o leia.

## Bugs

1. **Triagem aqui:** encontrar a causa real (subagente `Explore` se for preciso ler muito). O sintoma engana: um ecrã errado pode vir de dados errados gravados pela `trofeu-sync`.
2. **Corrige o dono da causa**, não o da área onde o bug aparece.
3. Bug que atravessa áreas: o dono da causa corrige primeiro; se mudar um contrato, o outro ajusta depois.
4. Urgente em produção: direto ao especialista; push assim que integrado; `main` com pedido fresco do utilizador.
5. Antes de integrar, cada correção traz um teste que falhava antes e passa depois. Sem isso, devolver.

## Produção

- Push a `main` publica o site e, se tocar `supabase/functions/**`, a Edge Function. Antes desse push: confirmar com o Backend que as migrations necessárias já estão aplicadas.
- A app nova pode depender da função nova (ex.: um modo novo de pedido): a função tem de estar publicada **antes** ou no mesmo push do cliente que a usa.
