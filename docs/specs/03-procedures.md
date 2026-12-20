# Spec 03 — Procedures

**Objetivo:** o profissional autenticado mantém o próprio catálogo de procedimentos (nome + preço), que depois será vinculado às consultas.

## Endpoints

Todas exigem JWT (`authenticate`).

| Método | Rota              | Body                         | Sucesso              |
| ------ | ----------------- | ---------------------------- | -------------------- |
| POST   | `/procedures`     | `{ name, priceCents }`       | 201 `{ procedure }`  |
| GET    | `/procedures`     | —                            | 200 `{ procedures }` |
| GET    | `/procedures/:id` | —                            | 200 `{ procedure }`  |
| PATCH  | `/procedures/:id` | qualquer subconjunto do POST | 200 `{ procedure }`  |
| DELETE | `/procedures/:id` | —                            | 204 (sem corpo)      |

`procedure` = `{ id, name, priceCents, createdAt }` — `userId` não é exposto.

## Regras

- **Tabela `procedures`:** `id` identity, `user_id` FK → `users` (`onDelete: cascade`), `name text not null`, `price_cents integer not null`, `created_at`. Índice único `(user_id, name)` (também serve de índice para o filtro por usuário). Migration nova via `db:generate`.
- **Dinheiro sem float:** preço sempre em centavos inteiros (`R$ 150,00` → `15000`). Nada de `numeric`/`real` no banco nem `number` decimal na API.
- **Validação (Zod):** `name` 1–100 chars (trim); `priceCents` inteiro (`z.int()`), `0` a `10_000_000` (R$ 100 mil). Rejeita decimal (`150.5`), string (`"15000"`) e negativo.
- **Nome único por usuário:** mesmo nome para o mesmo usuário (no POST ou PATCH) → 409 `CONFLICT`, vindo do índice único + `errorHandler`. Usuários diferentes podem repetir nomes.
- **PATCH parcial:** campos ausentes não mudam; body vazio `{}` → 400.
- **`:id` e isolamento:** iguais aos de patients (reusa `idParamsSchema`, `ownedBy`). Inexistente ou alheio → 404 `NOT_FOUND` "Procedimento não encontrado.".
- **Listagem:** só os do usuário, ordenados por `name` e depois `id`. Sem paginação.
- **DELETE vinculado a consulta → 409:** a FK de `appointment_procedures.procedure_id` será `restrict` na etapa 6 (preserva o histórico das consultas); o teste entra lá.
- **Fora de escopo:** histórico de preço. O `totalCents` da etapa 6 usa o preço atual.

## Organização

`src/modules/procedures/` (`procedures.routes.ts`, `procedures.schemas.ts`, `procedures.service.ts`), mesmo formato de patients; tabela em `src/db/schema.ts`; router em `/procedures` no `app.ts`. Testes reaproveitam `createUser` de `tests/helpers.ts`.

## Critérios de aceite (viram testes)

1. Sem token em qualquer rota → 401.
2. POST válido → 201 com `procedure`; `priceCents: 0` é aceito.
3. POST inválido (`name` vazio, `priceCents` ausente, decimal, string, negativo ou acima do limite) → 400 com `details`.
4. POST com nome já usado pelo mesmo usuário → 409; outro usuário com o mesmo nome → 201.
5. GET lista só os procedimentos do usuário, ordenados por nome.
6. GET `/:id` do próprio → 200; alheio ou inexistente → 404 com corpo idêntico; `:id` não numérico → 400.
7. PATCH altera só os campos enviados; `{}` → 400; renomear para nome já existente → 409; alheio → 404 e não é alterado.
8. DELETE do próprio → 204 e some da listagem; alheio → 404 e continua existindo.
