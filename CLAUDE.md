# CLAUDE.md

Leia [docs/PLAN.md](docs/PLAN.md) para domínio, regras e etapas. Specs de features ficam em `docs/specs/`.

## Convenções

- Node 24 executa `.ts` direto (type stripping): **sem build**. Só sintaxe apagável — nada de `enum`, `namespace` ou parameter properties.
- Imports relativos com extensão `.ts` (`import { app } from './app.ts'`); tipos com `import type`.
- `src/app.ts` monta o Express (sem `listen`); `src/server.ts` só faz o `listen`. Testes importam `app`.
- Variáveis de ambiente só via `src/env.ts` (validadas com Zod); nunca `process.env` direto. Nova variável → atualizar `.env.example`.
- TypeScript fixo em 6.0.x enquanto o typescript-eslint não suportar TS 7.

## Antes de concluir uma tarefa

```sh
npm run typecheck && npm run lint && npm run format:check
```

## Fluxo

Uma etapa por branch (`feat/…`, `chore/…`), PR para `main`. Spec → aprovação → testes → implementação.
