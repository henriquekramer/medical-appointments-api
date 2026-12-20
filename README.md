# Medical Appointments API

API REST para um profissional de saúde gerenciar pacientes, procedimentos e a própria agenda de consultas.

[![CI](https://github.com/henriquekramer/medical-appointments-api/actions/workflows/ci.yml/badge.svg)](https://github.com/henriquekramer/medical-appointments-api/actions/workflows/ci.yml)

**No ar:** https://medical-appointments-api-9uvj.onrender.com

| O quê                             | URL                                                             |
| --------------------------------- | --------------------------------------------------------------- |
| Documentação interativa (Swagger) | https://medical-appointments-api-9uvj.onrender.com/docs         |
| Documento OpenAPI 3.1 (JSON)      | https://medical-appointments-api-9uvj.onrender.com/openapi.json |
| Health check                      | https://medical-appointments-api-9uvj.onrender.com/health       |

> Plano free do Render: o serviço hiberna sem tráfego e a primeira requisição depois disso pode levar até um minuto.

**Stack:** Node 24 (TypeScript nativo, sem build) · Express 5 · PostgreSQL (Neon) · Drizzle ORM · Zod · JWT (`jose`) + bcrypt · Vitest + Supertest · GitHub Actions · Render.

## Testando em 1 minuto

Pelo navegador: abra o [`/docs`](https://medical-appointments-api-9uvj.onrender.com/docs), crie uma conta em `POST /auth/register` **trocando o e-mail do exemplo** por outro qualquer (ex.: `seu-nome@example.com`; o do exemplo provavelmente já foi usado e dá 409), faça login em `POST /auth/login`, cole o `token` em **Authorize** e use as outras rotas pelo **Try it out**.

Pelo terminal:

```sh
API=https://medical-appointments-api-9uvj.onrender.com
EMAIL="ana-$(date +%s)@example.com"   # e-mail único a cada execução

curl -s -X POST $API/auth/register -H 'Content-Type: application/json' \
  -d "{\"name\":\"Ana Souza\",\"email\":\"$EMAIL\",\"password\":\"senha-segura\"}"

TOKEN=$(curl -s -X POST $API/auth/login -H 'Content-Type: application/json' \
  -d "{\"email\":\"$EMAIL\",\"password\":\"senha-segura\"}" | sed -E 's/.*"token":"([^"]+)".*/\1/')

curl -s $API/users/me -H "Authorization: Bearer $TOKEN"
```

Ou rode o fluxo completo (health → register → login → paciente → procedimento → consulta) com `npm run smoke -- $API`.

## Domínio

```
users ──1:N── patients ──1:N── appointments ──N:N── procedures
```

Cada profissional (`user`) só enxerga os próprios dados. Uma consulta pertence a um paciente e pode ter vários procedimentos; o detalhe traz o paciente, os procedimentos e o `totalCents`.

**Regras de negócio**

- **Isolamento:** toda query filtra pelo usuário do token; recurso de outro usuário responde 404 (não revela que existe).
- **Conflito de horário:** duas consultas ativas no mesmo horário → 409, garantido por índice único parcial `(user_id, scheduled_at) WHERE status <> 'canceled'`.
- **Sem passado:** não dá para agendar no passado. Datas exigem fuso explícito (`Z` ou `-03:00`).
- **Status:** `scheduled → completed | canceled`; de `completed`/`canceled` não sai mais (e a consulta não pode ser editada).
- **Exclusão:** paciente com consultas não pode ser apagado (409); apagar consulta remove os vínculos com procedimentos.
- **Dinheiro em centavos** (inteiros), nunca float.
- **Senha** só como hash bcrypt; nenhuma resposta expõe `password`.

## Endpoints

Todas as rotas, exceto `/health`, `/auth/*` e a documentação, exigem `Authorization: Bearer <token>`. Detalhes de body, respostas e erros estão no [`/docs`](https://medical-appointments-api-9uvj.onrender.com/docs).

| Método | Rota                       | O que faz                                                         |
| ------ | -------------------------- | ----------------------------------------------------------------- |
| POST   | `/auth/register`           | Cria conta                                                        |
| POST   | `/auth/login`              | Devolve o JWT (limite de tentativas falhas por IP)                |
| GET    | `/users/me`                | Usuário autenticado                                               |
| CRUD   | `/patients`                | `POST`, `GET`, `GET /:id`, `PATCH /:id`, `DELETE /:id`            |
| CRUD   | `/procedures`              | Idem, com `priceCents`                                            |
| POST   | `/appointments`            | Agenda consulta com `procedureIds[]` (transação)                  |
| GET    | `/appointments`            | Lista com filtros `from`, `to`, `status`, `patientId` e paginação |
| GET    | `/appointments/:id`        | Detalhe com paciente, procedimentos e `totalCents`                |
| PATCH  | `/appointments/:id`        | Edita consulta agendada                                           |
| PATCH  | `/appointments/:id/status` | Conclui ou cancela                                                |
| DELETE | `/appointments/:id`        | Remove                                                            |

Erros seguem sempre o mesmo formato:

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dados inválidos.",
    "details": [{ "path": "body.email", "message": "Invalid email address" }]
  }
}
```

## Rodando localmente

Pré-requisitos: Node 24 e um PostgreSQL (local ou [Neon](https://neon.tech)).

```sh
nvm use                # Node 24 (.nvmrc)
npm install
cp .env.example .env   # preencha DATABASE_URL e JWT_SECRET
npm run db:migrate
npm run db:seed        # opcional: dados de exemplo (login demo@example.com / demo12345)
npm run dev            # http://localhost:3000/docs
```

### Variáveis de ambiente

Validadas com Zod em [src/env.ts](src/env.ts): a API não sobe com valor inválido.

| Variável               | Obrigatória | Padrão        | Descrição                                                   |
| ---------------------- | ----------- | ------------- | ----------------------------------------------------------- |
| `DATABASE_URL`         | sim         | —             | Connection string do PostgreSQL                             |
| `JWT_SECRET`           | sim         | —             | Segredo do JWT, mín. 32 caracteres (`openssl rand -hex 32`) |
| `JWT_EXPIRES_IN`       | não         | `1d`          | Validade do token (`15m`, `2h`, `7d`...)                    |
| `PORT`                 | não         | `3000`        | Porta HTTP                                                  |
| `NODE_ENV`             | não         | `development` | `development`, `test` ou `production`                       |
| `CORS_ORIGINS`         | não         | qualquer      | Origens liberadas no CORS, separadas por vírgula            |
| `LOGIN_RATE_LIMIT_MAX` | não         | `5`           | Falhas de login permitidas por IP a cada 15 minutos         |

### Scripts

| Script                 | O que faz                         |
| ---------------------- | --------------------------------- |
| `npm run dev`          | Sobe o servidor com `--watch`     |
| `npm start`            | Sobe o servidor (produção)        |
| `npm test`             | Roda os testes (Vitest)           |
| `npm run typecheck`    | `tsc` sem emitir arquivos         |
| `npm run lint`         | ESLint                            |
| `npm run format:check` | Verifica formatação com Prettier  |
| `npm run db:generate`  | Gera migration a partir do schema |
| `npm run db:migrate`   | Aplica migrations pendentes       |
| `npm run db:studio`    | Abre o Drizzle Studio             |
| `npm run db:seed`      | Recria os dados do usuário demo   |
| `npm run smoke -- URL` | Smoke test contra uma API no ar   |

## Estrutura

```
src/
├── app.ts               # monta o Express (middlewares, rotas, docs); sem listen
├── server.ts            # só o listen
├── env.ts               # variáveis de ambiente validadas com Zod
├── errors.ts            # AppError e subclasses (400, 401, 404, 409)
├── db/                  # conexão, schema Drizzle, migrator, seed
├── docs/openapi.ts      # documento OpenAPI (servido em /openapi.json e /docs)
├── lib/                 # JWT, schemas compartilhados
├── middlewares/         # authenticate, validate, errorHandler, segurança, rate limit
└── modules/<recurso>/   # *.routes.ts (HTTP) · *.schemas.ts (Zod) · *.service.ts (regras + banco)
drizzle/                 # migrations SQL versionadas
tests/                   # testes de integração (Supertest + Postgres real)
docs/                    # plano e specs de cada feature
```

Decisões que valem saber:

- **Sem build:** o Node 24 executa `.ts` direto (type stripping), por isso só sintaxe TypeScript "apagável" (sem `enum`, `namespace`).
- **Zod como fonte única:** os mesmos schemas validam as requisições e geram a documentação OpenAPI (`z.toJSONSchema`).
- **Erros do banco viram HTTP:** violação de unique/FK do Postgres → 409 no `errorHandler`, sem `SELECT` prévio (que teria condição de corrida).
- **Sem N+1:** a listagem faz `count`, uma query relacional e uma agregação de totais por página.

## Segurança

- Headers do `helmet` (CSP, `nosniff`...), sem `X-Powered-By`.
- CORS aberto por padrão, já que a autenticação é por header `Authorization` e não por cookie (sem risco de CSRF); `CORS_ORIGINS` restringe.
- Rate limit no login: só tentativas falhas contam; passou do limite → 429 com `Retry-After`.
- Login com e-mail inexistente ou senha errada responde igual (sem enumeração de contas).

## Testes

```sh
cp .env.test.example .env.test   # DATABASE_URL de um banco cujo nome contenha "test"
npm test
```

Testes de integração contra um PostgreSQL real: cada teste sobe a app com Supertest e o banco é **truncado entre testes**. Por segurança, os testes se recusam a rodar se o nome do banco não contiver `test`. As migrations são aplicadas automaticamente.

No CI (GitHub Actions), cada PR roda typecheck, lint, format e os testes, com o Postgres num container.

## Deploy (Render + Neon)

O [render.yaml](render.yaml) descreve o serviço: build `npm ci`, start `npm run db:migrate && npm start`, health check em `/health`. A versão do Node vem do `.nvmrc`. Cada merge na `main` gera um deploy.

1. No Neon, crie o banco `prod` e copie a connection string.
2. No Render, **New → Blueprint** e aponte para este repositório. Informe `DATABASE_URL` quando pedido; `JWT_SECRET` é gerado automaticamente.
3. Depois do deploy: `npm run smoke -- https://<serviço>.onrender.com`.

O `db:seed` é só para desenvolvimento e se recusa a rodar com `NODE_ENV=production`.

## Como o projeto foi construído

Em etapas pequenas, uma branch e um PR por etapa, seguindo o [plano](docs/PLAN.md). Cada feature começou por uma spec curta (objetivo, endpoints, regras, critérios de aceite), depois testes a partir dos critérios, depois a implementação:

1. [Auth](docs/specs/01-auth.md)
2. [Patients](docs/specs/02-patients.md)
3. [Procedures](docs/specs/03-procedures.md)
4. [Appointments](docs/specs/04-appointments.md)
5. [Listagem de consultas](docs/specs/05-appointments-list.md)
6. [Segurança HTTP e documentação](docs/specs/06-security-docs.md)
