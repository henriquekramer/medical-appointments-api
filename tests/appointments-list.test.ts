import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app.ts';
import { createAppointment, createPatient, createProcedure, createUser } from './helpers.ts';

type User = Awaited<ReturnType<typeof createUser>>;

let owner: User;
let other: User;
let anaId: number;
let beatrizId: number;

beforeEach(async () => {
  owner = await createUser('Dona');
  other = await createUser('Outra');
  anaId = await createPatient(owner.id, 'Ana');
  beatrizId = await createPatient(owner.id, 'Beatriz');
});

function list(user: User, query: string = '') {
  return request(app).get(`/appointments${query}`).set('Authorization', user.auth);
}

/** Ids da lista na ordem em que vieram. */
function ids(res: request.Response) {
  return (res.body.appointments as { id: number }[]).map((appointment) => appointment.id);
}

describe('GET /appointments', () => {
  it('sem token responde 401', async () => {
    const res = await request(app).get('/appointments');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('sem filtros lista só as consultas do usuário, ordenadas, no formato do detalhe', async () => {
    const consulta = await createProcedure(owner.id, 'Consulta', 15000);
    const exame = await createProcedure(owner.id, 'Exame', 8050);
    const late = await createAppointment(owner.id, {
      patientId: anaId,
      scheduledAt: '2099-03-01T10:00:00Z',
    });
    const early = await createAppointment(owner.id, {
      patientId: anaId,
      scheduledAt: '2099-01-01T10:00:00Z',
      procedureIds: [exame, consulta],
    });
    // Mesmo horário (cancelada não conflita): empate resolvido por id.
    const tie = await createAppointment(owner.id, {
      patientId: beatrizId,
      scheduledAt: '2099-01-01T10:00:00Z',
      status: 'canceled',
    });
    const otherPatient = await createPatient(other.id, 'Alheio');
    await createAppointment(other.id, {
      patientId: otherPatient,
      scheduledAt: '2099-02-01T10:00:00Z',
    });

    const res = await list(owner);

    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([early, tie, late]);
    expect(res.body).toMatchObject({ page: 1, limit: 20, total: 3 });
    expect(res.body.appointments[0]).toEqual({
      id: early,
      scheduledAt: '2099-01-01T10:00:00.000Z',
      status: 'scheduled',
      notes: null,
      createdAt: expect.any(String),
      patient: { id: anaId, name: 'Ana', phone: null, birthDate: null },
      procedures: [
        { id: consulta, name: 'Consulta', priceCents: 15000 },
        { id: exame, name: 'Exame', priceCents: 8050 },
      ],
      totalCents: 23050,
    });
    expect(res.body.appointments[1]).toMatchObject({ procedures: [], totalCents: 0 });
  });

  it('lista vazia quando não há consultas', async () => {
    const res = await list(owner);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ appointments: [], page: 1, limit: 20, total: 0 });
  });

  describe('período', () => {
    let past: number;
    let atFrom: number;
    let middle: number;
    let atTo: number;

    beforeEach(async () => {
      past = await createAppointment(owner.id, {
        patientId: anaId,
        scheduledAt: '2020-05-01T12:00:00Z',
        status: 'completed',
      });
      atFrom = await createAppointment(owner.id, {
        patientId: anaId,
        scheduledAt: '2099-01-01T00:00:00Z',
      });
      middle = await createAppointment(owner.id, {
        patientId: anaId,
        scheduledAt: '2099-01-15T12:00:00Z',
      });
      atTo = await createAppointment(owner.id, {
        patientId: anaId,
        scheduledAt: '2099-02-01T00:00:00Z',
      });
    });

    it('from é inclusivo e to é exclusivo', async () => {
      const res = await list(owner, '?from=2099-01-01T00:00:00Z&to=2099-02-01T00:00:00Z');

      expect(res.status).toBe(200);
      expect(ids(res)).toEqual([atFrom, middle]);
      expect(res.body.total).toBe(2);
    });

    it('aceita fuso diferente de UTC', async () => {
      // 2099-01-15T09:00-03:00 = 12:00Z: `middle` entra, `atTo` não.
      const res = await list(
        owner,
        `?from=${encodeURIComponent('2099-01-15T09:00:00-03:00')}&to=2099-02-01T00:00:00Z`,
      );

      expect(ids(res)).toEqual([middle]);
    });

    it('só from', async () => {
      const res = await list(owner, '?from=2099-01-15T12:00:00Z');

      expect(ids(res)).toEqual([middle, atTo]);
    });

    it('só to inclui consultas no passado', async () => {
      const res = await list(owner, '?to=2099-01-15T12:00:00Z');

      expect(ids(res)).toEqual([past, atFrom]);
    });
  });

  describe('status e paciente', () => {
    let anaScheduled: number;
    let anaCanceled: number;
    let beatrizScheduled: number;
    let beatrizCompleted: number;

    beforeEach(async () => {
      anaScheduled = await createAppointment(owner.id, {
        patientId: anaId,
        scheduledAt: '2099-01-01T10:00:00Z',
      });
      anaCanceled = await createAppointment(owner.id, {
        patientId: anaId,
        scheduledAt: '2099-01-02T10:00:00Z',
        status: 'canceled',
      });
      beatrizScheduled = await createAppointment(owner.id, {
        patientId: beatrizId,
        scheduledAt: '2099-01-03T10:00:00Z',
      });
      beatrizCompleted = await createAppointment(owner.id, {
        patientId: beatrizId,
        scheduledAt: '2020-01-04T10:00:00Z',
        status: 'completed',
      });
    });

    it('filtra por status', async () => {
      expect(ids(await list(owner, '?status=scheduled'))).toEqual([anaScheduled, beatrizScheduled]);
      expect(ids(await list(owner, '?status=canceled'))).toEqual([anaCanceled]);
      expect(ids(await list(owner, '?status=completed'))).toEqual([beatrizCompleted]);
    });

    it('filtra por paciente', async () => {
      const res = await list(owner, `?patientId=${beatrizId}`);

      expect(ids(res)).toEqual([beatrizCompleted, beatrizScheduled]);
      expect(res.body.total).toBe(2);
    });

    it('combina filtros', async () => {
      const res = await list(
        owner,
        `?patientId=${beatrizId}&status=scheduled&from=2099-01-01T00:00:00Z`,
      );

      expect(ids(res)).toEqual([beatrizScheduled]);
      expect(res.body.total).toBe(1);
    });

    it('paciente alheio ou inexistente devolve lista vazia', async () => {
      const otherPatient = await createPatient(other.id, 'Alheio');
      await createAppointment(other.id, {
        patientId: otherPatient,
        scheduledAt: '2099-01-01T10:00:00Z',
      });

      for (const id of [otherPatient, 999999]) {
        const res = await list(owner, `?patientId=${id}`);

        expect(res.status).toBe(200);
        expect(res.body).toEqual({ appointments: [], page: 1, limit: 20, total: 0 });
      }
    });
  });

  describe('paginação', () => {
    let all: number[];

    beforeEach(async () => {
      all = [];
      for (let day = 1; day <= 5; day += 1) {
        all.push(
          await createAppointment(owner.id, {
            patientId: anaId,
            scheduledAt: `2099-01-0${day}T10:00:00Z`,
          }),
        );
      }
    });

    it('recorta na ordem certa e total conta todas as páginas', async () => {
      const first = await list(owner, '?limit=2');
      const second = await list(owner, '?limit=2&page=2');
      const last = await list(owner, '?limit=2&page=3');

      expect(ids(first)).toEqual(all.slice(0, 2));
      expect(ids(second)).toEqual(all.slice(2, 4));
      expect(ids(last)).toEqual(all.slice(4));
      expect(second.body).toMatchObject({ page: 2, limit: 2, total: 5 });
    });

    it('página além do fim devolve lista vazia com total correto', async () => {
      const res = await list(owner, '?limit=2&page=4');

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ appointments: [], page: 4, limit: 2, total: 5 });
    });
  });

  it.each([
    ['from sem fuso', '?from=2099-01-01T10:00:00', 'query.from'],
    ['from inválido', '?from=amanha', 'query.from'],
    ['from igual a to', '?from=2099-01-01T00:00:00Z&to=2099-01-01T00:00:00Z', 'query.to'],
    ['from depois de to', '?from=2099-02-01T00:00:00Z&to=2099-01-01T00:00:00Z', 'query.to'],
    ['status desconhecido', '?status=foo', 'query.status'],
    ['patientId não numérico', '?patientId=abc', 'query.patientId'],
    ['page zero', '?page=0', 'query.page'],
    ['page fracionária', '?page=1.5', 'query.page'],
    ['limit acima de 100', '?limit=101', 'query.limit'],
    ['parâmetro repetido', '?status=scheduled&status=canceled', 'query.status'],
  ])('%s responde 400', async (_case, query, path) => {
    const res = await list(owner, query);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ path })]),
    );
  });

  it('ignora parâmetros desconhecidos', async () => {
    const res = await list(owner, '?foo=bar');

    expect(res.status).toBe(200);
  });
});
