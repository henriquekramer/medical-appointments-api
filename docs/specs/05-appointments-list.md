# Spec 05 — Listagem de consultas

**Objetivo:** o profissional autenticado vê a própria agenda filtrando por período, status e paciente, com paginação e o total de itens.

## Endpoint

Exige JWT (`authenticate`).

| Método | Rota            | Query                                                      | Sucesso                                    |
| ------ | --------------- | ---------------------------------------------------------- | ------------------------------------------ |
| GET    | `/appointments` | `from?`, `to?`, `status?`, `patientId?`, `page?`, `limit?` | 200 `{ appointments, page, limit, total }` |

- Cada item de `appointments` tem **o mesmo formato do detalhe** (spec 04): paciente, procedimentos ordenados e `totalCents`.
- `total`: quantidade de consultas que batem com os filtros (todas as páginas). `page`/`limit`: valores efetivamente usados (com defaults).

```json
{
  "appointments": [
    { "id": 1, "scheduledAt": "…", "status": "scheduled", "…": "…", "totalCents": 15000 }
  ],
  "page": 1,
  "limit": 20,
  "total": 1
}
```

## Regras

- **Validação da query (Zod, `validate({ query })`):**
  - `from`, `to`: ISO 8601 **com fuso** (mesma regra do `scheduledAt`), convertidos para `Date`. Intervalo meio-aberto: `from <= scheduled_at < to`. Com os dois, `from` precisa ser `< to` → senão 400. Passado é permitido (é filtro, não agendamento).
  - `status`: `scheduled` | `completed` | `canceled` (um só).
  - `patientId`: inteiro positivo (string da query convertida).
  - `page`: inteiro ≥ 1, default 1. `limit`: inteiro 1–100, default 20.
  - Parâmetros desconhecidos são ignorados. Parâmetro repetido (`?status=a&status=b`, que vira array) → 400.
- **Isolamento:** sempre `user_id = req.userId`. `patientId` de outro usuário ou inexistente **não** é 404: a lista só vem vazia (`total: 0`) — filtro não revela se o paciente existe.
- **Ordenação:** `scheduled_at` asc, depois `id` asc (estável entre páginas).
- **Paginação:** `limit`/`offset = (page - 1) * limit`. Página além do fim → `appointments: []` com o `total` correto.
- **Consultas (sem N+1):**
  1. `count(*)` com os filtros → `total`.
  2. Query relacional `findMany` com os mesmos filtros, `orderBy`, `limit`, `offset` (paciente + procedimentos).
  3. Uma agregação `sum(price_cents) … GROUP BY appointment_id` para os ids da página → `totalCents` (`0` para quem não tem procedimentos).
  - Os filtros ficam numa função única (`and(...)` com condições opcionais) usada pelo count e pelo `findMany`.
- **Índice:** o índice único parcial `(user_id, scheduled_at)` não cobre consultas canceladas; adicionar índice comum `(user_id, scheduled_at)` em migration nova para a listagem por período.
- **Fora de escopo:** múltiplos status, ordenação configurável, paginação por cursor, busca por nome do paciente.

## Organização

Rota `GET /` em `appointments.routes.ts`, `listAppointmentsQuerySchema` em `appointments.schemas.ts`, `listAppointments` em `appointments.service.ts` reaproveitando o mapeamento do detalhe (ordenação dos procedimentos e formato). Testes em `tests/appointments-list.test.ts`; consultas no passado/em status específico criadas direto no banco (helper `createAppointment` em `tests/helpers.ts`), já que a API não deixa agendar no passado.

## Critérios de aceite (viram testes)

1. Sem token → 401.
2. Sem filtros → 200 só com as consultas do usuário, ordenadas por `scheduledAt` (empate por `id`), cada uma no formato do detalhe (paciente, procedimentos, `totalCents`); `page: 1`, `limit: 20`, `total` correto.
3. `from`/`to` filtram com `from` inclusivo e `to` exclusivo; só `from` ou só `to` também funcionam; consultas no passado aparecem.
4. `status` filtra (inclusive `canceled`); `patientId` filtra; filtros combinam entre si.
5. `patientId` de outro usuário ou inexistente → 200 com `appointments: []` e `total: 0`.
6. Paginação: `page`/`limit` recortam na ordem certa e `total` conta todas as páginas; página além do fim → lista vazia com `total` correto.
7. Query inválida (`from` sem fuso, `from >= to`, `status=foo`, `patientId=abc`, `page=0`, `limit=101`, parâmetro repetido) → 400 com `details`.
