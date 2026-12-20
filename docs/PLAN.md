# Plano — Medical Appointments API

API REST para um profissional de saúde gerenciar pacientes, procedimentos e a própria agenda de consultas.

**Stack:** Node 24 (TypeScript nativo, sem build) · Express 5 · PostgreSQL (Neon) · Drizzle ORM · Zod · JWT + bcrypt · Vitest + Supertest · GitHub Actions · Render.

## Como trabalhamos

- Uma etapa por sessão; `/clear` entre etapas. Este arquivo e o `CLAUDE.md` são o contexto.
- Cada feature tem uma spec curta em `docs/specs/NN-slug.md` (objetivo, endpoints, regras, critérios de aceite). Meia página.
- Fluxo: Claude escreve a spec → você aprova → Claude escreve os testes (critérios de aceite) → implementa → você revisa → PR.
- Branch por etapa (`feat/…`, `chore/…`), PR para `main`. Sem subagents, hooks, ADRs ou commitlint.
- Guard rails: typecheck + lint + testes, no CI.

## Domínio

```
users ──1:N── patients ──1:N── appointments ──N:N── procedures
```

| Tabela                   | Campos                                                                                                |
| ------------------------ | ----------------------------------------------------------------------------------------------------- |
| `users`                  | id, name, email (único), password, created_at                                                         |
| `patients`               | id, user_id, name, phone, birth_date, created_at                                                      |
| `procedures`             | id, user_id, name, price_cents (inteiro), created_at                                                  |
| `appointments`           | id, user_id, patient_id, scheduled_at, status (`scheduled`/`completed`/`canceled`), notes, created_at |
| `appointment_procedures` | appointment_id, procedure_id (PK composta)                                                            |

**Regras**

1. Isolamento: toda query filtra por `user_id` do token; recurso de outro usuário → 404.
2. Conflito de horário: índice único parcial `(user_id, scheduled_at) WHERE status <> 'canceled'` → 409.
3. Não agendar no passado (Zod).
4. Status: `scheduled → completed | canceled`; nada sai de `completed`/`canceled`.
5. Apagar paciente com consultas → 409 (`onDelete: restrict`). Apagar consulta remove vínculos (`cascade`).
6. Criar/editar consulta com `procedureIds[]` numa transação; procedimentos precisam ser do usuário.
7. Detalhe da consulta traz paciente, procedimentos e `totalCents` (agregação).
8. Respostas nunca expõem `password`.

## Etapas

### 0. Setup do repositório

- `git init`, `.nvmrc` (24), `package.json` (`type: module`), `tsconfig` (`noEmit`, `allowImportingTsExtensions`, `erasableSyntaxOnly`, strict).
- Express 5 com `GET /health`; separação `app.ts` (app) / `server.ts` (listen).
- `env.ts` validando variáveis com Zod; `.env.example`.
- ESLint + Prettier mínimos; `.gitignore`; `README.md` curto; `CLAUDE.md` curto.
- **Pronto quando:** `npm run dev` responde `/health`; `typecheck` e `lint` passam; primeiro push no GitHub.

### 1. Banco e Drizzle

- Conexão (`pg` + `drizzle-orm`), `drizzle.config.ts`, schema só com `users`.
- `db:generate` → primeira migration versionada → script `db:migrate` (migrator programático, mesmo usado no deploy e nos testes).
- Drizzle Studio para conferir.
- **Pronto quando:** migration aplicada no Neon dev e tabela visível no Studio.

### 2. Fundação HTTP e testes

- Middlewares `validate` (body/params/query com Zod), `AppError` + subclasses, `errorHandler` (unique → 409, FK → 409, inesperado → 500 genérico), 404 de rota.
- Vitest + Supertest: setup aplica migrations no banco de teste e limpa tabelas entre testes; trava para só rodar se a URL for a do banco de teste.
- CI no GitHub Actions: typecheck, lint, testes (Postgres como service container, sem segredo do Neon).
- **Pronto quando:** teste de `/health` e de rota inexistente passam localmente e no CI.

### 3. Spec 01 — Auth

- `POST /auth/register`, `POST /auth/login`, `GET /users/me`; bcrypt; JWT; middleware `authenticate`.
- **Ensina:** hash de senha, emissão/validação de token, unicidade → 409.

### 4. Spec 02 — Patients

- CRUD completo com isolamento por usuário. Migration nova.
- **Ensina:** CRUD com Drizzle, 1:N, `PATCH` parcial, 404 para recurso alheio.

### 5. Spec 03 — Procedures

- CRUD; preço em centavos (inteiro). Migration nova.
- **Ensina:** dinheiro sem float, reuso dos padrões da etapa anterior.

### 6. Spec 04 — Appointments

- `POST` (com `procedureIds`), `GET /:id` (com relações + total), `PATCH /:id`, `PATCH /:id/status`, `DELETE /:id`. Migration com a tabela N:N e o índice parcial.
- **Ensina:** N:N, transação, índice único parcial, `restrict` vs `cascade`, queries relacionais, agregação, máquina de estados simples.

### 7. Spec 05 — Listagem de consultas

- `GET /appointments?from=&to=&status=&patientId=&page=&limit=`, ordenado por `scheduled_at`, com total de itens.
- **Ensina:** filtros dinâmicos, paginação, validação de query.

### 8. Seed e deploy

- Script `db:seed` com dados de exemplo (só dev).
- Render: build `npm ci`, start `npm run db:migrate && npm start`; env vars de produção; Neon prod.
- **Pronto quando:** smoke test (register → login → criar consulta) funciona na URL do Render.

### 9. Opcionais

- `helmet`, `cors`, rate limit no login, documentação OpenAPI.

## Pré-requisitos (você)

- Neon: bancos `dev`, `test` e `prod` (as URLs vão nos `.env` à mão).
- GitHub: repositório vazio `medical-appointments-api`.
- Render: só na etapa 8.
