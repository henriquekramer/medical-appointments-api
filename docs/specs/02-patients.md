# Spec 02 — Patients

**Objetivo:** o profissional autenticado cadastra, consulta, edita e remove os próprios pacientes, sem enxergar os de outros usuários.

## Endpoints

Todas exigem JWT (`authenticate`).

| Método | Rota            | Body                           | Sucesso            |
| ------ | --------------- | ------------------------------ | ------------------ |
| POST   | `/patients`     | `{ name, phone?, birthDate? }` | 201 `{ patient }`  |
| GET    | `/patients`     | —                              | 200 `{ patients }` |
| GET    | `/patients/:id` | —                              | 200 `{ patient }`  |
| PATCH  | `/patients/:id` | qualquer subconjunto do POST   | 200 `{ patient }`  |
| DELETE | `/patients/:id` | —                              | 204 (sem corpo)    |

`patient` = `{ id, name, phone, birthDate, createdAt }` — `phone` e `birthDate` podem ser `null`; `userId` não é exposto.

## Regras

- **Tabela `patients`:** `id` identity, `user_id` FK → `users` (`onDelete: cascade`, com índice), `name text not null`, `phone text` (nullable), `birth_date date` (nullable, modo string `YYYY-MM-DD`), `created_at`. Migration nova via `db:generate`.
- **Validação (Zod):** `name` 1–100 chars (trim); `phone` trim, 8–20 chars, só dígitos, espaço, `+`, `-`, `(`, `)`; `birthDate` data ISO `YYYY-MM-DD` válida e não futura. `phone`/`birthDate` aceitam `null`.
- **PATCH parcial:** campos ausentes não mudam; `null` limpa `phone`/`birthDate`; body vazio `{}` → 400.
- **`:id`:** inteiro positivo; senão 400 `VALIDATION_ERROR`.
- **Isolamento:** toda query filtra por `user_id = req.userId`. Paciente inexistente **ou de outro usuário** → 404 `NOT_FOUND` "Paciente não encontrado." (mesma resposta nos dois casos).
- **Listagem:** só os pacientes do usuário, ordenados por `name` e depois `id`. Sem paginação (fica para a etapa 7, nas consultas).
- **DELETE com consultas → 409:** a regra vem do `onDelete: restrict` da etapa 6; aqui ainda não há `appointments`, então o teste entra naquela etapa.

## Organização

`src/modules/patients/` (`patients.routes.ts`, `patients.schemas.ts`, `patients.service.ts`); tabela em `src/db/schema.ts`; router montado em `/patients` no `app.ts` com `authenticate` no router. Helper de teste para criar usuário + token, reaproveitável nas próximas etapas.

## Critérios de aceite (viram testes)

1. Sem token em qualquer rota → 401.
2. POST válido → 201 com `patient`; só `name` também funciona (`phone`/`birthDate` = `null`).
3. POST inválido (`name` vazio, `phone` com letras, `birthDate` inexistente como `2024-02-30` ou futura) → 400 com `details`.
4. GET lista só os pacientes do usuário, ordenados por nome.
5. GET `/:id` do próprio → 200; de outro usuário ou inexistente → 404 com corpo idêntico; `:id` não numérico → 400.
6. PATCH altera só os campos enviados; `null` limpa `phone`; `{}` → 400; paciente alheio → 404 e não é alterado.
7. DELETE do próprio → 204 e some da listagem; alheio → 404 e continua existindo.
