# Medical Appointments API

API REST para um profissional de saúde gerenciar pacientes, procedimentos e a própria agenda de consultas.

**Stack:** Node 24 (TypeScript nativo, sem build) · Express 5 · PostgreSQL · Drizzle ORM · Zod · JWT · Vitest.

## Rodando localmente

```sh
nvm use            # Node 24
npm install
cp .env.example .env   # preencha DATABASE_URL
npm run db:migrate
npm run dev        # http://localhost:3000/health
```

## Scripts

| Script                 | O que faz                         |
| ---------------------- | --------------------------------- |
| `npm run dev`          | Sobe o servidor com `--watch`     |
| `npm start`            | Sobe o servidor (produção)        |
| `npm run typecheck`    | `tsc` sem emitir arquivos         |
| `npm run lint`         | ESLint                            |
| `npm run format:check` | Verifica formatação com Prettier  |
| `npm run db:generate`  | Gera migration a partir do schema |
| `npm run db:migrate`   | Aplica migrations pendentes       |
| `npm run db:studio`    | Abre o Drizzle Studio             |

O plano do projeto está em [docs/PLAN.md](docs/PLAN.md).
