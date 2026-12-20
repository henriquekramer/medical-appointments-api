# Spec 04 — Appointments

**Objetivo:** o profissional autenticado agenda consultas para os próprios pacientes, vincula procedimentos, acompanha o status e vê o valor total de cada consulta.

## Endpoints

Todas exigem JWT (`authenticate`). Listagem fica para a etapa 7.

| Método | Rota                       | Body                                                | Sucesso               |
| ------ | -------------------------- | --------------------------------------------------- | --------------------- |
| POST   | `/appointments`            | `{ patientId, scheduledAt, notes?, procedureIds? }` | 201 `{ appointment }` |
| GET    | `/appointments/:id`        | —                                                   | 200 `{ appointment }` |
| PATCH  | `/appointments/:id`        | qualquer subconjunto do POST                        | 200 `{ appointment }` |
| PATCH  | `/appointments/:id/status` | `{ status: 'completed' \| 'canceled' }`             | 200 `{ appointment }` |
| DELETE | `/appointments/:id`        | —                                                   | 204 (sem corpo)       |

`appointment` (mesmo formato em todas as respostas):

```json
{
  "id": 1,
  "scheduledAt": "2027-01-10T14:00:00.000Z",
  "status": "scheduled",
  "notes": null,
  "createdAt": "…",
  "patient": { "id": 3, "name": "Ana", "phone": null, "birthDate": null },
  "procedures": [{ "id": 2, "name": "Consulta inicial", "priceCents": 15000 }],
  "totalCents": 15000
}
```

`userId`/`patientId` soltos não são expostos. `procedures` ordenados por `name`, depois `id`.

## Regras

- **Tabelas (migration nova via `db:generate`):**
  - `appointments`: `id` identity, `user_id` FK → `users` (`cascade`), `patient_id` FK → `patients` (**`restrict`**), `scheduled_at timestamptz not null`, `status` (`pgEnum` `appointment_status`: `scheduled`/`completed`/`canceled`, default `scheduled`), `notes text` (nullable), `created_at`. Índice em `patient_id`.
  - **Índice único parcial** `(user_id, scheduled_at) WHERE status <> 'canceled'` — conflito de horário garantido pelo banco, inclusive sob concorrência.
  - `appointment_procedures`: `appointment_id` FK (**`cascade`**), `procedure_id` FK (**`restrict`**), PK composta `(appointment_id, procedure_id)`, índice em `procedure_id`.
  - `relations()` do Drizzle para a query relacional do detalhe (a ordenação dos procedimentos é feita no service, porque a query relacional não ordena pela tabela do outro lado da N:N).
- **Validação (Zod):**
  - `patientId`: inteiro positivo.
  - `scheduledAt`: ISO 8601 **com fuso** (`z.iso.datetime({ offset: true })`), convertido para `Date`; precisa estar no futuro → senão 400.
  - `notes`: trim, até 1000 chars; no PATCH `null` limpa.
  - `procedureIds`: array de inteiros positivos, até 20, **sem repetidos** (→ 400); opcional no POST (default `[]`).
  - PATCH `{}` → 400. `status` do PATCH de status só aceita `completed` ou `canceled`.
- **Isolamento:** consulta inexistente ou alheia → 404 "Consulta não encontrada.". `patientId` de outro usuário ou inexistente → 404 "Paciente não encontrado."; qualquer `procedureId` alheio ou inexistente → 404 "Procedimento não encontrado.". Nada é gravado nesses casos.
- **Transação:** criar/editar consulta + substituir vínculos (`delete` + `insert` em `appointment_procedures`) numa única `db.transaction`. No PATCH, `procedureIds` enviado **substitui** o conjunto; ausente, mantém.
- **Conflito de horário → 409** "Já existe uma consulta neste horário.": o service traduz a violação do índice parcial (mensagem específica, em vez da genérica do `errorHandler`). Consulta cancelada libera o horário. Sem duração: conflito é horário exato.
- **Máquina de estados:** `scheduled → completed | canceled`. Qualquer transição a partir de `completed`/`canceled` → 409 "Consulta não pode mais ser alterada.". O mesmo vale para o `PATCH /:id` (só edita consulta `scheduled`). Sem corrida: a troca de status é um único `UPDATE … WHERE status = 'scheduled'`; o `PATCH /:id` trava a linha com `SELECT … FOR UPDATE` dentro da transação.
- **`totalCents`:** soma dos `priceCents` atuais dos procedimentos vinculados (`0` sem procedimentos), calculada no banco (`coalesce(sum(...), 0)`).
- **DELETE:** permitido em qualquer status; remove os vínculos (`cascade`).
- **Restrições nas outras tabelas:** apagar paciente com consultas → 409; apagar procedimento vinculado a consulta → 409 (via `errorHandler`, FK violation).
- **Fora de escopo:** duração/sobreposição de horários, horário de expediente, histórico de preço.

## Organização

`src/modules/appointments/` (`appointments.routes.ts`, `appointments.schemas.ts`, `appointments.service.ts`), mesmo formato dos módulos anteriores; tabelas e relations em `src/db/schema.ts`; router em `/appointments` no `app.ts`. Testes em `tests/appointments.test.ts`; helpers novos (`createPatient`, `createProcedure` direto no banco) em `tests/helpers.ts`.

## Critérios de aceite (viram testes)

1. Sem token em qualquer rota → 401.
2. POST válido → 201 com `appointment` completo (paciente, procedimentos, `totalCents` somado); sem `procedureIds` → `procedures: []`, `totalCents: 0`; `status` inicial `scheduled`.
3. POST inválido (`scheduledAt` no passado, sem fuso ou ausente; `patientId` ausente; `procedureIds` com repetidos ou não inteiros) → 400 com `details`.
4. POST com paciente alheio → 404 de paciente; com procedimento alheio → 404 de procedimento; em ambos nenhuma consulta é criada.
5. POST no mesmo horário de consulta `scheduled`/`completed` do usuário → 409; após cancelar a existente → 201; outro usuário no mesmo horário → 201.
6. GET `/:id` do próprio → 200 com relações e total; alheio ou inexistente → 404 com corpo idêntico; `:id` não numérico → 400.
7. PATCH altera só os campos enviados; `procedureIds` substitui os vínculos e recalcula o total; `notes: null` limpa; `{}` → 400; horário em conflito → 409; alheio → 404 e não é alterado; consulta `completed`/`canceled` → 409.
8. PATCH status: `scheduled → completed` e `scheduled → canceled` → 200; a partir de `completed`/`canceled` → 409; `status` inválido (`scheduled`, `foo`) → 400; alheio → 404.
9. DELETE do próprio → 204, some (GET → 404) e os vínculos são removidos; alheio → 404 e continua existindo.
10. DELETE de paciente com consultas → 409; DELETE de procedimento vinculado → 409; sem vínculos, ambos continuam → 204.
