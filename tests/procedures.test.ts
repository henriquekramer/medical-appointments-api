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

const full = { name: 'Consulta inicial', priceCents: 15000 };

function createProcedure(user: User, body: object = full) {
  return request(app).post('/procedures').set('Authorization', user.auth).send(body);
}

function getProcedure(user: User, id: number | string) {
  return request(app).get(`/procedures/${id}`).set('Authorization', user.auth);
}

function listProcedures(user: User) {
  return request(app).get('/procedures').set('Authorization', user.auth);
}

function patchProcedure(user: User, id: number, body: object) {
  return request(app).patch(`/procedures/${id}`).set('Authorization', user.auth).send(body);
}

function deleteProcedure(user: User, id: number) {
  return request(app).delete(`/procedures/${id}`).set('Authorization', user.auth);
}

const notFoundBody = { error: { code: 'NOT_FOUND', message: 'Procedimento não encontrado.' } };

describe('autenticação', () => {
  it.each([
    ['post', '/procedures'],
    ['get', '/procedures'],
    ['get', '/procedures/1'],
    ['patch', '/procedures/1'],
    ['delete', '/procedures/1'],
  ] as const)('%s %s sem token responde 401', async (method, path) => {
    const res = await request(app)[method](path);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
});

describe('POST /procedures', () => {
  it('cria o procedimento e responde 201', async () => {
    const res = await createProcedure(owner, { ...full, name: '  Consulta inicial ' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      procedure: {
        id: expect.any(Number),
        name: 'Consulta inicial',
        priceCents: 15000,
        createdAt: expect.any(String),
      },
    });
  });

  it('aceita priceCents 0', async () => {
    const res = await createProcedure(owner, { name: 'Retorno', priceCents: 0 });

    expect(res.status).toBe(201);
    expect(res.body.procedure.priceCents).toBe(0);
  });

  it('aceita priceCents no limite de 10.000.000', async () => {
    const res = await createProcedure(owner, { name: 'Cirurgia', priceCents: 10_000_000 });

    expect(res.status).toBe(201);
  });

  it('name vazio responde 400 com details', async () => {
    const res = await createProcedure(owner, { ...full, name: '   ' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0].path).toBe('body.name');
  });

  it.each([
    ['ausente', undefined],
    ['decimal', 150.5],
    ['string', '15000'],
    ['negativo', -1],
    ['acima do limite', 10_000_001],
    ['null', null],
  ])('priceCents %s responde 400', async (_label, priceCents) => {
    const res = await createProcedure(owner, { name: 'Exame', priceCents });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0].path).toBe('body.priceCents');
  });

  it('nome repetido pelo mesmo usuário responde 409', async () => {
    await createProcedure(owner);
    const res = await createProcedure(owner, { ...full, priceCents: 20000 });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('outro usuário pode usar o mesmo nome', async () => {
    await createProcedure(owner);
    const res = await createProcedure(other);

    expect(res.status).toBe(201);
  });
});

describe('GET /procedures', () => {
  it('lista só os procedimentos do usuário, ordenados por nome', async () => {
    await createProcedure(owner, { name: 'Raio-X', priceCents: 8000 });
    await createProcedure(owner, { name: 'Avaliação', priceCents: 12000 });
    await createProcedure(other, { name: 'Botox', priceCents: 90000 });
    await createProcedure(owner, { name: 'Limpeza', priceCents: 10000 });

    const res = await listProcedures(owner);

    expect(res.status).toBe(200);
    expect(res.body.procedures.map((p: { name: string }) => p.name)).toEqual([
      'Avaliação',
      'Limpeza',
      'Raio-X',
    ]);
  });
});

describe('GET /procedures/:id', () => {
  it('do próprio usuário responde 200', async () => {
    const { body } = await createProcedure(owner);
    const res = await getProcedure(owner, body.procedure.id);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ procedure: body.procedure });
  });

  it('de outro usuário e inexistente respondem 404 com corpo idêntico', async () => {
    const { body } = await createProcedure(other);
    const foreign = await getProcedure(owner, body.procedure.id);
    const missing = await getProcedure(owner, 999);

    expect(foreign.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(foreign.body).toEqual(notFoundBody);
    expect(missing.body).toEqual(notFoundBody);
  });

  it('id não numérico responde 400', async () => {
    const res = await getProcedure(owner, 'abc');

    expect(res.status).toBe(400);
    expect(res.body.error.details[0].path).toBe('params.id');
  });
});

describe('PATCH /procedures/:id', () => {
  it('altera só os campos enviados', async () => {
    const { body } = await createProcedure(owner);
    const res = await patchProcedure(owner, body.procedure.id, { priceCents: 17500 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ procedure: { ...body.procedure, priceCents: 17500 } });
  });

  it('body vazio responde 400', async () => {
    const { body } = await createProcedure(owner);
    const res = await patchProcedure(owner, body.procedure.id, {});

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('priceCents decimal responde 400', async () => {
    const { body } = await createProcedure(owner);
    const res = await patchProcedure(owner, body.procedure.id, { priceCents: 99.9 });

    expect(res.status).toBe(400);
  });

  it('renomear para um nome já existente responde 409', async () => {
    await createProcedure(owner, { name: 'Retorno', priceCents: 0 });
    const { body } = await createProcedure(owner);
    const res = await patchProcedure(owner, body.procedure.id, { name: 'Retorno' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('procedimento de outro usuário responde 404 e não é alterado', async () => {
    const { body } = await createProcedure(other);
    const res = await patchProcedure(owner, body.procedure.id, { priceCents: 1 });

    expect(res.status).toBe(404);
    expect(res.body).toEqual(notFoundBody);
    const after = await getProcedure(other, body.procedure.id);
    expect(after.body.procedure.priceCents).toBe(full.priceCents);
  });
});

describe('DELETE /procedures/:id', () => {
  it('remove o procedimento: 204 sem corpo e some da listagem', async () => {
    const { body } = await createProcedure(owner);
    const res = await deleteProcedure(owner, body.procedure.id);

    expect(res.status).toBe(204);
    expect(res.text).toBe('');
    expect((await getProcedure(owner, body.procedure.id)).status).toBe(404);
    expect((await listProcedures(owner)).body.procedures).toEqual([]);
  });

  it('procedimento de outro usuário responde 404 e continua existindo', async () => {
    const { body } = await createProcedure(other);
    const res = await deleteProcedure(owner, body.procedure.id);

    expect(res.status).toBe(404);
    expect(res.body).toEqual(notFoundBody);
    expect((await getProcedure(other, body.procedure.id)).status).toBe(200);
  });
});
