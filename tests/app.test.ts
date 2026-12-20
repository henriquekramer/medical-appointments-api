import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../src/app.ts';

describe('app', () => {
  it('GET /health responde 200', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('rota inexistente responde 404 no formato padrão', async () => {
    const res = await request(app).get('/nao-existe');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: { code: 'ROUTE_NOT_FOUND', message: 'Rota GET /nao-existe não encontrada.' },
    });
  });

  it('JSON malformado responde 400', async () => {
    const res = await request(app)
      .post('/health')
      .set('Content-Type', 'application/json')
      .send('{"a":');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });
});
