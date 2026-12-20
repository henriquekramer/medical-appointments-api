# Medical Appointments API

API REST para um profissional de saúde gerenciar pacientes, procedimentos e a própria agenda de consultas.

**Stack:** Node 24 (TypeScript nativo, sem build) · Express 5 · PostgreSQL · Drizzle ORM · Zod · JWT · Vitest.

## Rodando localmente

```sh
nvm use            # Node 24
npm install
cp .env.example .env   # preencha DATABASE_URL
npm run db:migrate
npm run db:seed    # opcional: dados de exemplo (login demo@example.com / demo12345)
npm run dev        # http://localhost:3000/health
```

Documentação interativa (Swagger UI) em `/docs`; o documento OpenAPI 3.1 fica em `/openapi.json`.

**Segurança:** headers do `helmet`; CORS liberado para qualquer origem, ou só para as de `CORS_ORIGINS` (lista separada por vírgula); `POST /auth/login` aceita até `LOGIN_RATE_LIMIT_MAX` falhas por IP a cada 15 minutos (padrão 5) e depois responde 429.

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
| `npm run db:seed`      | Recria os dados do usuário demo   |
| `npm test`             | Roda os testes (Vitest)           |
| `npm run smoke -- URL` | Smoke test contra uma API no ar   |

## Testes

Os testes usam um banco próprio, que é **truncado a cada teste**. Copie `.env.test.example` para `.env.test` e aponte `DATABASE_URL` para um banco cujo nome contenha `test`: sem isso, os testes se recusam a rodar. As migrations são aplicadas automaticamente. No CI, o banco é um Postgres em container.

## Deploy (Render + Neon)

O [render.yaml](render.yaml) descreve o serviço: build `npm ci`, start `npm run db:migrate && npm start`, health check em `/health`. A versão do Node vem do `.nvmrc`.

1. No Neon, crie o banco `prod` e copie a connection string.
2. No Render, **New → Blueprint** e aponte para este repositório. Informe `DATABASE_URL` quando pedido; `JWT_SECRET` é gerado automaticamente.
3. Depois do primeiro deploy: `npm run smoke -- https://<serviço>.onrender.com`.

O `db:seed` é só para desenvolvimento e se recusa a rodar com `NODE_ENV=production`. No plano free o serviço hiberna sem tráfego: a primeira requisição depois disso demora.

O plano do projeto está em [docs/PLAN.md](docs/PLAN.md).
