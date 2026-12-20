import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { app } from '../src/app.ts';
import { createUser } from './helpers.ts';

type User = Awaited<ReturnType<typeof createUser>>;

let owner: User;
let other: User;

beforeEach(async () => {
  owner = await createUser('Dona');
  other = await createUser('Outra');
});

const full = { name: 'Maria Lima', phone: '(41) 99999-0000', birthDate: '1990-05-17' };

function createPatient(user: User, body: object = full) {
  return request(app).post('/patients').set('Authorization', user.auth).send(body);
}

function getPatient(user: User, id: number | string) {
  return request(app).get(`/patients/${id}`).set('Authorization', user.auth);
}

function listPatients(user: User) {
  return request(app).get('/patients').set('Authorization', user.auth);
}

function patchPatient(user: User, id: number, body: object) {
  return request(app).patch(`/patients/${id}`).set('Authorization', user.auth).send(body);
}

function deletePatient(user: User, id: number) {
  return request(app).delete(`/patients/${id}`).set('Authorization', user.auth);
}

const notFoundBody = { error: { code: 'NOT_FOUND', message: 'Paciente não encontrado.' } };

describe('autenticação', () => {
  it.each([
    ['post', '/patients'],
    ['get', '/patients'],
    ['get', '/patients/1'],
    ['patch', '/patients/1'],
    ['delete', '/patients/1'],
  ] as const)('%s %s sem token responde 401', async (method, path) => {
    const res = await request(app)[method](path);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
});

describe('POST /patients', () => {
  it('cria o paciente e responde 201', async () => {
    const res = await createPatient(owner, { ...full, name: '  Maria Lima ' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      patient: {
        id: expect.any(Number),
        name: 'Maria Lima',
        phone: '(41) 99999-0000',
        birthDate: '1990-05-17',
        createdAt: expect.any(String),
      },
    });
  });

  it('só com name, phone e birthDate ficam null', async () => {
    const res = await createPatient(owner, { name: 'João' });

    expect(res.status).toBe(201);
    expect(res.body.patient).toMatchObject({ name: 'João', phone: null, birthDate: null });
  });

  it('body inválido responde 400 com details', async () => {
    const res = await createPatient(owner, {
      name: '',
      phone: 'abc-defgh',
      birthDate: '2024-02-30',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const paths = res.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['body.name', 'body.phone', 'body.birthDate']));
  });

  it('birthDate futura responde 400', async () => {
    const tomorrow = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const res = await createPatient(owner, { ...full, birthDate: tomorrow });

    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('body.birthDate');
  });
});

describe('GET /patients', () => {
  it('lista só os pacientes do usuário, ordenados por nome', async () => {
    await createPatient(owner, { name: 'Carla' });
    await createPatient(owner, { name: 'Ana' });
    await createPatient(other, { name: 'Beto' });
    await createPatient(owner, { name: 'Bruno' });

    const res = await listPatients(owner);

    expect(res.status).toBe(200);
    expect(res.body.patients.map((p: { name: string }) => p.name)).toEqual([
      'Ana',
      'Bruno',
      'Carla',
    ]);
  });
});

describe('GET /patients/:id', () => {
  it('do próprio usuário responde 200', async () => {
    const { body } = await createPatient(owner);
    const res = await getPatient(owner, body.patient.id);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ patient: body.patient });
  });

  it('de outro usuário e inexistente respondem 404 com corpo idêntico', async () => {
    const { body } = await createPatient(other);
    const foreign = await getPatient(owner, body.patient.id);
    const missing = await getPatient(owner, 999);

    expect(foreign.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(foreign.body).toEqual(notFoundBody);
    expect(missing.body).toEqual(notFoundBody);
  });

  it.each(['abc', '0', '-1', '1.5', '2147483648'])('id %s responde 400', async (id) => {
    const res = await getPatient(owner, id);

    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('params.id');
  });
});

describe('PATCH /patients/:id', () => {
  it('altera só os campos enviados', async () => {
    const { body } = await createPatient(owner);
    const res = await patchPatient(owner, body.patient.id, { name: 'Maria L. Souza' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ patient: { ...body.patient, name: 'Maria L. Souza' } });
  });

  it('null limpa phone e birthDate', async () => {
    const { body } = await createPatient(owner);
    const res = await patchPatient(owner, body.patient.id, { phone: null, birthDate: null });

    expect(res.status).toBe(200);
    expect(res.body.patient).toMatchObject({ name: full.name, phone: null, birthDate: null });
  });

  it('body vazio responde 400', async () => {
    const { body } = await createPatient(owner);
    const res = await patchPatient(owner, body.patient.id, {});

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('name null responde 400', async () => {
    const { body } = await createPatient(owner);
    const res = await patchPatient(owner, body.patient.id, { name: null });

    expect(res.status).toBe(400);
  });

  it('paciente de outro usuário responde 404 e não é alterado', async () => {
    const { body } = await createPatient(other);
    const res = await patchPatient(owner, body.patient.id, { name: 'Invasor' });

    expect(res.status).toBe(404);
    expect(res.body).toEqual(notFoundBody);
    const after = await getPatient(other, body.patient.id);
    expect(after.body.patient.name).toBe(full.name);
  });
});

describe('DELETE /patients/:id', () => {
  it('remove o paciente: 204 sem corpo e some da listagem', async () => {
    const { body } = await createPatient(owner);
    const res = await deletePatient(owner, body.patient.id);

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect((await getPatient(owner, body.patient.id)).status).toBe(404);
    expect((await listPatients(owner)).body.patients).toEqual([]);
  });

  it('paciente de outro usuário responde 404 e continua existindo', async () => {
    const { body } = await createPatient(other);
    const res = await deletePatient(owner, body.patient.id);

    expect(res.status).toBe(404);
    expect(res.body).toEqual(notFoundBody);
    expect((await getPatient(other, body.patient.id)).status).toBe(200);
  });
});
