# Spec 01 — Auth

**Objetivo:** o profissional cria conta, faz login e recebe um JWT que autentica as demais rotas.

## Endpoints

| Método | Rota             | Auth | Body                        | Sucesso               |
| ------ | ---------------- | ---- | --------------------------- | --------------------- |
| POST   | `/auth/register` | —    | `{ name, email, password }` | 201 `{ user }`        |
| POST   | `/auth/login`    | —    | `{ email, password }`       | 200 `{ token, user }` |
| GET    | `/users/me`      | JWT  | —                           | 200 `{ user }`        |

`user` = `{ id, name, email, createdAt }` — **nunca** `password`.

## Regras

- **Validação (Zod):** `name` 1–100 chars (trim); `email` válido, normalizado com trim + minúsculas; `password` 8–72 chars (bcrypt ignora o que passa de 72 bytes).
- **Senha:** hash com `bcrypt` (custo 10; 4 em `NODE_ENV=test` para testes rápidos). Só o hash vai ao banco.
- **E-mail duplicado:** 409 `CONFLICT` com mensagem "E-mail já cadastrado." (o service captura a violação de unique; sem `SELECT` prévio, que teria corrida).
- **Login:** e-mail inexistente e senha errada respondem igual: 401 `INVALID_CREDENTIALS`, "E-mail ou senha inválidos." (sem enumeração de contas).
- **JWT:** HS256, `sub` = id do usuário (string), expiração `JWT_EXPIRES_IN` (padrão `1d`). Lib `jose`.
- **`authenticate`:** lê `Authorization: Bearer <token>`; ausente, malformado, assinatura inválida ou expirado → 401 `UNAUTHORIZED`. Em sucesso, expõe `req.userId` (number).
- **`/users/me`** com token válido de usuário que não existe mais → 401 `UNAUTHORIZED`.
- **Env:** `JWT_SECRET` (mín. 32 chars) e `JWT_EXPIRES_IN` em `env.ts`, `.env.example`, `.env.test.example` e no CI.

## Organização

`src/modules/auth/` (`auth.routes.ts`, `auth.schemas.ts`, `auth.service.ts`), `src/modules/users/users.routes.ts`, `src/lib/jwt.ts`, `src/middlewares/authenticate.ts`. Sem migration nova (`users` já existe).

## Critérios de aceite (viram testes)

1. Register válido → 201, retorna `user` sem `password`; no banco a senha está como hash bcrypt.
2. Register com e-mail já usado (inclusive variando maiúsculas) → 409.
3. Register com body inválido → 400 `VALIDATION_ERROR` com `details`.
4. Login correto → 200 com `token` e `user`; o token funciona em `/users/me`.
5. Login com senha errada e com e-mail inexistente → 401 com corpo idêntico.
6. `/users/me` sem header, com token malformado, assinado com outro segredo ou expirado → 401.
7. `/users/me` com token válido → 200 com o usuário do token, sem `password`.
