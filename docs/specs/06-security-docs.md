# Spec 06 — Segurança HTTP e documentação

**Objetivo:** endurecer a API para produção (headers de segurança, CORS, limite de tentativas de login) e publicar a documentação OpenAPI navegável.

## Endpoints novos

| Método | Rota            | Auth | Sucesso                                |
| ------ | --------------- | ---- | -------------------------------------- |
| GET    | `/openapi.json` | —    | 200 documento OpenAPI 3.1 (JSON)       |
| GET    | `/docs`         | —    | 200 Swagger UI lendo o `/openapi.json` |

## Regras

- **Helmet:** `helmet()` com os defaults, antes das rotas. Sem `X-Powered-By`. A CSP padrão (`script-src 'self'`) precisa continuar valendo no `/docs`: o Swagger UI é servido localmente pelo `swagger-ui-express` (nada de CDN).
- **CORS (`cors`):** a API autentica por `Authorization: Bearer`, não por cookie — não há risco de CSRF, então liberar origens não expõe sessão.
  - Nova env opcional `CORS_ORIGINS`: lista separada por vírgula (`https://a.com,https://b.com`), validada em `env.ts` (cada item uma URL de origem `http(s)`).
  - Ausente → qualquer origem (`Access-Control-Allow-Origin: *`). Presente → só as listadas; origem fora da lista não recebe o header (o navegador bloqueia; o servidor não responde erro).
  - Sem `credentials`. Preflight (`OPTIONS`) responde 204.
- **Rate limit no login (`express-rate-limit`):** só em `POST /auth/login`.
  - Conta **apenas tentativas falhas** (`skipSuccessfulRequests`): login certo não consome cota. Isso freia força bruta sem atrapalhar uso normal.
  - Chave: IP. Janela de 15 min, máximo `LOGIN_RATE_LIMIT_MAX` falhas (nova env, default 5).
  - Excedeu → 429 no formato padrão de erro: `{ error: { code: 'TOO_MANY_REQUESTS', message: 'Muitas tentativas de login. Tente novamente mais tarde.' } }`, com headers `RateLimit-*` (draft-7) e `Retry-After`.
  - Store em memória (uma instância no Render free; com várias instâncias seria Redis — fora de escopo).
  - Render fica atrás de proxy: `app.set('trust proxy', 1)` para o IP ser o do cliente, não o do proxy.
- **OpenAPI:** documento 3.1 em `src/docs/openapi.ts`, montado em código (sem YAML solto).
  - Bodies e query vêm dos **schemas Zod existentes** via `z.toJSONSchema(schema, { io: 'input' })` — fonte única, a doc não diverge da validação. Respostas (`user`, `patient`, `procedure`, `appointment`, lista, erro) descritas à mão como componentes.
  - Cobre todas as rotas (auth, users, patients, procedures, appointments, health), `securitySchemes.bearerAuth` (JWT) aplicado às rotas protegidas, e os status de erro relevantes (400, 401, 404, 409, 429).
  - `info.version` lido do `package.json`.
- **Env:** `CORS_ORIGINS` e `LOGIN_RATE_LIMIT_MAX` em `env.ts`, `.env.example`, `.env.test.example`. `render.yaml` não muda (defaults servem).
- **Fora de escopo:** rate limit global ou no register, Redis, lockout por conta, geração de client a partir da doc, validação de respostas contra o schema.

## Organização

`src/middlewares/security.ts` (helmet + cors configurados a partir do `env`), `src/middlewares/login-rate-limit.ts` (factory `createLoginRateLimit({ limit })`, para o teste montar um limite pequeno e isolado), `src/docs/openapi.ts` e rotas `/openapi.json` + `/docs` em `app.ts`. Dependências: `helmet`, `cors`, `express-rate-limit`, `swagger-ui-express` (+ `@types/cors`, `@types/swagger-ui-express`). Testes em `tests/security.test.ts` e `tests/docs.test.ts`.

## Critérios de aceite (viram testes)

1. Qualquer resposta (ex.: `/health`) traz headers do helmet (`X-Content-Type-Options: nosniff`, `Content-Security-Policy`) e não traz `X-Powered-By`.
2. CORS sem `CORS_ORIGINS`: requisição com `Origin` recebe `Access-Control-Allow-Origin: *`; preflight `OPTIONS` → 204 com os métodos permitidos.
3. CORS com lista: origem listada recebe o próprio valor no header; origem fora da lista não recebe header.
4. Rate limit: com `limit` N, N logins com senha errada → 401; o seguinte → 429 `TOO_MANY_REQUESTS` com `Retry-After`. Logins certos antes do limite não contam.
5. Rate limit só no login: muitas falhas no login não bloqueiam outras rotas (`/health`, `/auth/register`).
6. `GET /openapi.json` → 200 com `openapi: '3.1.0'` e um `paths` contendo exatamente as rotas da API (lista esperada no teste), cada operação protegida com `security: bearerAuth`.
7. Body de `POST /auth/register` na doc reflete o Zod (ex.: `password` com `minLength: 8`, `maxLength: 72`).
8. `GET /docs/` → 200 HTML do Swagger UI.
