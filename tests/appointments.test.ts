import { eq } from 'drizzle-orm';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app.ts';
import { db } from '../src/db/index.ts';
import { appointmentProcedures, appointments } from '../src/db/schema.ts';
import { createPatient, createProcedure, createUser } from './helpers.ts';

type User = Awaited<ReturnType<typeof createUser>>;

const AT = '2099-01-10T14:00:00.000Z';
const LATER = '2099-01-11T09:30:00.000Z';

let owner: User;
let other: User;
let patientId: number;
let consultaId: number;
let exameId: number;

beforeEach(async () => {
  owner = await createUser('Dona');
  other = await createUser('Outra');
  patientId = await createPatient(owner.id, 'Ana');
  consultaId = await createProcedure(owner.id, 'Consulta', 15000);
  exameId = await createProcedure(owner.id, 'Exame', 8050);
});

function createAppointment(user: User, body: object) {
  return request(app).post('/appointments').set('Authorization', user.auth).send(body);
}

function getAppointment(user: User, id: number | string) {
  return request(app).get(`/appointments/${id}`).set('Authorization', user.auth);
}

function patchAppointment(user: User, id: number, body: object) {
  return request(app).patch(`/appointments/${id}`).set('Authorization', user.auth).send(body);
}

function patchStatus(user: User, id: number, status: unknown) {
  return request(app)
    .patch(`/appointments/${id}/status`)
    .set('Authorization', user.auth)
    .send({ status });
}

function deleteAppointment(user: User, id: number) {
  return request(app).delete(`/appointments/${id}`).set('Authorization', user.auth);
}

/** Cria uma consulta do `owner` e devolve o id. */
async function seedAppointment(body: object = {}) {
  const res = await createAppointment(owner, { patientId, scheduledAt: AT, ...body });
  expect(res.status).toBe(201);
  return res.body.appointment.id as number;
}

async function countAppointments() {
  return (await db.select().from(appointments)).length;
}

const notFoundBody = { error: { code: 'NOT_FOUND', message: 'Consulta não encontrada.' } };

describe('autenticação', () => {
  it.each([
    ['post', '/appointments'],
    ['get', '/appointments/1'],
    ['patch', '/appointments/1'],
    ['patch', '/appointments/1/status'],
    ['delete', '/appointments/1'],
  ] as const)('%s %s sem token responde 401', async (method, path) => {
    const res = await request(app)[method](path);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
});

describe('POST /appointments', () => {
  it('cria a consulta com paciente, procedimentos e total', async () => {
    const res = await createAppointment(owner, {
      patientId,
      scheduledAt: '2099-01-10T11:00:00-03:00',
      notes: '  Primeira consulta ',
      procedureIds: [exameId, consultaId],
    });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      appointment: {
        id: expect.any(Number),
        scheduledAt: AT,
        status: 'scheduled',
        notes: 'Primeira consulta',
        createdAt: expect.any(String),
        patient: { id: patientId, name: 'Ana', phone: null, birthDate: null },
        procedures: [
          { id: consultaId, name: 'Consulta', priceCents: 15000 },
          { id: exameId, name: 'Exame', priceCents: 8050 },
        ],
        totalCents: 23050,
      },
    });
  });

  it('sem procedureIds cria com procedures vazio e total 0', async () => {
    const res = await createAppointment(owner, { patientId, scheduledAt: AT });

    expect(res.status).toBe(201);
    expect(res.body.appointment).toMatchObject({ notes: null, procedures: [], totalCents: 0 });
  });

  it.each([
    ['scheduledAt no passado', { scheduledAt: '2020-01-01T10:00:00Z' }, 'body.scheduledAt'],
    ['scheduledAt sem fuso', { scheduledAt: '2099-01-10T14:00:00' }, 'body.scheduledAt'],
    ['scheduledAt ausente', { scheduledAt: undefined }, 'body.scheduledAt'],
    ['patientId ausente', { patientId: undefined }, 'body.patientId'],
    ['procedureIds repetidos', { procedureIds: [1, 1] }, 'body.procedureIds'],
    ['procedureIds não inteiros', { procedureIds: [1.5] }, 'body.procedureIds.0'],
    ['notes longas demais', { notes: 'a'.repeat(1001) }, 'body.notes'],
  ])('%s responde 400 com details', async (_label, override, path) => {
    const res = await createAppointment(owner, { patientId, scheduledAt: AT, ...override });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0].path).toBe(path);
  });

  it('paciente alheio responde 404 e não cria nada', async () => {
    const alheio = await createPatient(other.id);
    const res = await createAppointment(owner, { patientId: alheio, scheduledAt: AT });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Paciente não encontrado.' },
    });
    expect(await countAppointments()).toBe(0);
  });

  it('procedimento alheio ou inexistente responde 404 e não cria nada', async () => {
    const alheio = await createProcedure(other.id, 'Alheio', 100);

    for (const procedureIds of [[consultaId, alheio], [999_999]]) {
      const res = await createAppointment(owner, { patientId, scheduledAt: AT, procedureIds });

      expect(res.status).toBe(404);
      expect(res.body).toEqual({
        error: { code: 'NOT_FOUND', message: 'Procedimento não encontrado.' },
      });
    }
    expect(await countAppointments()).toBe(0);
  });

  it('mesmo horário de consulta ativa responde 409', async () => {
    const completed = await seedAppointment();
    await patchStatus(owner, completed, 'completed');

    const res = await createAppointment(owner, { patientId, scheduledAt: AT });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: { code: 'CONFLICT', message: 'Já existe uma consulta neste horário.' },
    });
  });

  it('consulta cancelada libera o horário', async () => {
    const id = await seedAppointment();
    expect((await patchStatus(owner, id, 'canceled')).status).toBe(200);

    const res = await createAppointment(owner, { patientId, scheduledAt: AT });

    expect(res.status).toBe(201);
  });

  it('outro usuário pode agendar no mesmo horário', async () => {
    await seedAppointment();
    const otherPatient = await createPatient(other.id);

    const res = await createAppointment(other, { patientId: otherPatient, scheduledAt: AT });

    expect(res.status).toBe(201);
  });
});

describe('GET /appointments/:id', () => {
  it('devolve a própria consulta com relações e total', async () => {
    const id = await seedAppointment({ procedureIds: [consultaId] });

    const res = await getAppointment(owner, id);

    expect(res.status).toBe(200);
    expect(res.body.appointment).toMatchObject({
      id,
      scheduledAt: AT,
      patient: { id: patientId, name: 'Ana' },
      procedures: [{ id: consultaId, name: 'Consulta', priceCents: 15000 }],
      totalCents: 15000,
    });
  });

  it('total usa o preço atual do procedimento', async () => {
    const id = await seedAppointment({ procedureIds: [consultaId] });
    await request(app)
      .patch(`/procedures/${consultaId}`)
      .set('Authorization', owner.auth)
      .send({ priceCents: 20000 });

    const res = await getAppointment(owner, id);

    expect(res.body.appointment.totalCents).toBe(20000);
  });

  it('alheia e inexistente respondem 404 com corpo idêntico', async () => {
    const id = await seedAppointment();

    const alheia = await getAppointment(other, id);
    const inexistente = await getAppointment(owner, 999_999);

    expect(alheia.status).toBe(404);
    expect(inexistente.status).toBe(404);
    expect(alheia.body).toEqual(notFoundBody);
    expect(inexistente.body).toEqual(notFoundBody);
  });

  it(':id não numérico responde 400', async () => {
    const res = await getAppointment(owner, 'abc');

    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('params.id');
  });
});

describe('PATCH /appointments/:id', () => {
  it('altera só os campos enviados', async () => {
    const id = await seedAppointment({ notes: 'Original', procedureIds: [consultaId] });

    const res = await patchAppointment(owner, id, { scheduledAt: LATER });

    expect(res.status).toBe(200);
    expect(res.body.appointment).toMatchObject({
      scheduledAt: LATER,
      notes: 'Original',
      patient: { id: patientId },
      procedures: [{ id: consultaId }],
      totalCents: 15000,
    });
  });

  it('procedureIds substitui os vínculos e recalcula o total', async () => {
    const id = await seedAppointment({ procedureIds: [consultaId] });

    const res = await patchAppointment(owner, id, { procedureIds: [exameId] });

    expect(res.status).toBe(200);
    expect(res.body.appointment.procedures).toEqual([
      { id: exameId, name: 'Exame', priceCents: 8050 },
    ]);
    expect(res.body.appointment.totalCents).toBe(8050);

    const cleared = await patchAppointment(owner, id, { procedureIds: [] });
    expect(cleared.body.appointment).toMatchObject({ procedures: [], totalCents: 0 });
  });

  it('troca o paciente por outro do usuário', async () => {
    const id = await seedAppointment();
    const bruno = await createPatient(owner.id, 'Bruno');

    const res = await patchAppointment(owner, id, { patientId: bruno });

    expect(res.status).toBe(200);
    expect(res.body.appointment.patient).toMatchObject({ id: bruno, name: 'Bruno' });
  });

  it('notes null limpa', async () => {
    const id = await seedAppointment({ notes: 'Algo' });

    const res = await patchAppointment(owner, id, { notes: null });

    expect(res.status).toBe(200);
    expect(res.body.appointment.notes).toBeNull();
  });

  it('body vazio responde 400', async () => {
    const id = await seedAppointment();

    const res = await patchAppointment(owner, id, {});

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('scheduledAt no passado responde 400', async () => {
    const id = await seedAppointment();

    const res = await patchAppointment(owner, id, { scheduledAt: '2020-01-01T10:00:00Z' });

    expect(res.status).toBe(400);
  });

  it('horário em conflito responde 409', async () => {
    await seedAppointment();
    const id = await seedAppointment({ scheduledAt: LATER });

    const res = await patchAppointment(owner, id, { scheduledAt: AT });

    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('Já existe uma consulta neste horário.');
  });

  it('paciente ou procedimento alheio responde 404 e não altera', async () => {
    const id = await seedAppointment({ procedureIds: [consultaId] });
    const alheioPatient = await createPatient(other.id);
    const alheioProcedure = await createProcedure(other.id, 'Alheio', 100);

    const byPatient = await patchAppointment(owner, id, { patientId: alheioPatient });
    const byProcedure = await patchAppointment(owner, id, {
      scheduledAt: LATER,
      procedureIds: [alheioProcedure],
    });

    expect(byPatient.status).toBe(404);
    expect(byProcedure.status).toBe(404);
    const after = await getAppointment(owner, id);
    expect(after.body.appointment).toMatchObject({
      scheduledAt: AT,
      patient: { id: patientId },
      procedures: [{ id: consultaId }],
    });
  });

  it('consulta alheia responde 404 e não é alterada', async () => {
    const id = await seedAppointment();

    const res = await patchAppointment(other, id, { notes: 'Invasão' });

    expect(res.status).toBe(404);
    expect(res.body).toEqual(notFoundBody);
    expect((await getAppointment(owner, id)).body.appointment.notes).toBeNull();
  });

  it.each(['completed', 'canceled'])('consulta %s responde 409', async (status) => {
    const id = await seedAppointment();
    await patchStatus(owner, id, status);

    const res = await patchAppointment(owner, id, { notes: 'Tarde demais' });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({
      error: { code: 'CONFLICT', message: 'Consulta não pode mais ser alterada.' },
    });
  });
});

describe('PATCH /appointments/:id/status', () => {
  it.each(['completed', 'canceled'])('scheduled → %s responde 200', async (status) => {
    const id = await seedAppointment({ procedureIds: [consultaId] });

    const res = await patchStatus(owner, id, status);

    expect(res.status).toBe(200);
    expect(res.body.appointment).toMatchObject({ id, status, totalCents: 15000 });
  });

  it.each([
    ['completed', 'canceled'],
    ['canceled', 'completed'],
    ['completed', 'completed'],
  ])('a partir de %s → %s responde 409', async (from, to) => {
    const id = await seedAppointment();
    await patchStatus(owner, id, from);

    const res = await patchStatus(owner, id, to);

    expect(res.status).toBe(409);
    expect(res.body.error.message).toBe('Consulta não pode mais ser alterada.');
  });

  it.each(['scheduled', 'foo', undefined])('status %s responde 400', async (status) => {
    const id = await seedAppointment();

    const res = await patchStatus(owner, id, status);

    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('body.status');
  });

  it('consulta alheia responde 404 e não é alterada', async () => {
    const id = await seedAppointment();

    const res = await patchStatus(other, id, 'canceled');

    expect(res.status).toBe(404);
    expect(res.body).toEqual(notFoundBody);
    expect((await getAppointment(owner, id)).body.appointment.status).toBe('scheduled');
  });
});

describe('DELETE /appointments/:id', () => {
  it('apaga a própria consulta e os vínculos', async () => {
    const id = await seedAppointment({ procedureIds: [consultaId, exameId] });

    const res = await deleteAppointment(owner, id);

    expect(res.status).toBe(204);
    expect(res.body).toEqual({});
    expect((await getAppointment(owner, id)).status).toBe(404);
    const links = await db
      .select()
      .from(appointmentProcedures)
      .where(eq(appointmentProcedures.appointmentId, id));
    expect(links).toEqual([]);
  });

  it('apaga consulta em qualquer status', async () => {
    const id = await seedAppointment();
    await patchStatus(owner, id, 'completed');

    expect((await deleteAppointment(owner, id)).status).toBe(204);
  });

  it('consulta alheia responde 404 e continua existindo', async () => {
    const id = await seedAppointment();

    const res = await deleteAppointment(other, id);

    expect(res.status).toBe(404);
    expect(res.body).toEqual(notFoundBody);
    expect((await getAppointment(owner, id)).status).toBe(200);
  });
});

describe('restrições em pacientes e procedimentos', () => {
  function deletePatient(id: number) {
    return request(app).delete(`/patients/${id}`).set('Authorization', owner.auth);
  }

  function deleteProcedure(id: number) {
    return request(app).delete(`/procedures/${id}`).set('Authorization', owner.auth);
  }

  it('paciente com consultas não pode ser apagado (409)', async () => {
    await seedAppointment();

    const res = await deletePatient(patientId);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('procedimento vinculado a consulta não pode ser apagado (409)', async () => {
    await seedAppointment({ procedureIds: [consultaId] });

    const res = await deleteProcedure(consultaId);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('sem vínculos, paciente e procedimento podem ser apagados', async () => {
    const id = await seedAppointment({ procedureIds: [consultaId] });
    await deleteAppointment(owner, id);

    expect((await deletePatient(patientId)).status).toBe(204);
    expect((await deleteProcedure(consultaId)).status).toBe(204);
  });
});
