import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { db } from '../src/db/index.ts';
import { users } from '../src/db/schema.ts';
import { NotFoundError } from '../src/errors.ts';
import { errorHandler } from '../src/middlewares/error-handler.ts';
import { validate } from '../src/middlewares/validate.ts';

/** App mínimo só para exercitar middlewares, sem rotas falsas no app real. */
function buildApp() {
  const app = express();
  app.use(express.json());

  app.post(
    '/items/:id',
    validate({
      params: z.object({ id: z.coerce.number().int().positive() }),
      query: z.object({ dry: z.enum(['true', 'false']).default('false') }),
      body: z.object({ name: z.string().min(1) }),
    }),
    (req, res) => {
      res.json({ params: req.params, query: req.query, body: req.body });
    },
  );

  app.get('/missing', () => {
    throw new NotFoundError('Paciente não encontrado.');
  });

  app.post('/users', async (_req, res) => {
    const values = { name: 'Ana', email: 'ana@example.com', password: 'hash' };
    await db.insert(users).values(values);
    await db.insert(users).values(values);
    res.status(201).end();
  });

  app.get('/boom', () => {
    throw new Error('segredo interno');
  });

  app.use(errorHandler);
  return app;
}

describe('validate', () => {
  it('substitui body, params e query pelos dados validados', async () => {
    const res = await request(buildApp()).post('/items/42').send({ name: 'x' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ params: { id: 42 }, query: { dry: 'false' }, body: { name: 'x' } });
  });

  it('dados inválidos respondem 400 com details', async () => {
    const res = await request(buildApp()).post('/items/abc?dry=talvez').send({ name: '' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const paths = res.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['params.id', 'query.dry', 'body.name']));
  });
});

describe('errorHandler', () => {
  it('AppError usa seu status e código', async () => {
    const res = await request(buildApp()).get('/missing');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Paciente não encontrado.' } });
  });

  it('violação de unique no Postgres responde 409', async () => {
    const res = await request(buildApp()).post('/users');

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('erro inesperado responde 500 genérico sem vazar detalhes', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(buildApp()).get('/boom');
    spy.mockRestore();

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Erro interno do servidor.' },
    });
  });
});
