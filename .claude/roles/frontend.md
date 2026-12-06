# Papel: Frontend (`dev-front`, pasta `URCharneca-front`)

Ver regras comuns e mapa de posse em [README.md](README.md).

## Área

- `src/**` menos a camada de dados (`src/services/**`, `src/lib/supabaseClient.ts`, que são do Backend)
- `public/**`, `index.html`, `vite.config.ts`, `src/index.css`, `src/layout/**`, `design-system/**`

## Regras específicas

- Seguir a identidade atual: azul do clube, dourado só para o Troféu e a nossa equipa, réguas fortes, sem cantos arredondados nem gradientes. Contraste ≥ 4.5:1 no texto, nos temas claro e escuro (tokens em `src/index.css`).
- Movimento só com propósito e sempre com `prefers-reduced-motion`.
- Testes Vitest para utils e lógica nova (`tests/unit/**`).
- **Verificar no browser em modo de demonstração** (sem `VITE_SUPABASE_*`): servidor de dev desta pasta, porta própria (ex.: `npm run dev -- --port 5175`), no telemóvel (375 px) e no computador (1280 px), tema claro e escuro.
- Precisas de dados que o backend ainda não dá? Pedir o contrato ao Backend com o coordenador em cópia; até lá, usar os dados de demonstração.
