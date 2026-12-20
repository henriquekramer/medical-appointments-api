import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../src/app.ts';
import { errorHandler } from '../src/middlewares/error-handler.ts';
import { createLoginRateLimit } from '../src/middlewares/login-rate-limit.ts';
import { createCors } from '../src/middlewares/security.ts';
import { authRouter } from '../src/modules/auth/auth.routes.ts';

describe('helmet', () => {
  it('envia headers de segurança e esconde X-Powered-By', async () => {
    const res = await request(app).get('/health');

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('CORS', () => {
  it('sem CORS_ORIGINS libera qualquer origem', async () => {
    const res = await request(app).get('/health').set('Origin', 'https://qualquer.com');

    expect(res.headers['access-control-allow-origin']).toBe('*');
  });

  it('preflight responde 204 com os métodos permitidos', async () => {
    const res = await request(app)
      .options('/patients')
      .set('Origin', 'https://qualquer.com')
      .set('Access-Control-Request-Method', 'PATCH');

    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-methods']).toContain('PATCH');
  });

  describe('com lista de origens', () => {
    const listed = express()
      .use(createCors(['https://a.com', 'https://b.com']))
      .get('/', (_req, res) => {
        res.json({ ok: true });
      });

    it('origem listada recebe o próprio valor', async () => {
      const res = await request(listed).get('/').set('Origin', 'https://b.com');

      expect(res.headers['access-control-allow-origin']).toBe('https://b.com');
    });

    it('origem fora da lista não recebe o header', async () => {
      const res = await request(listed).get('/').set('Origin', 'https://intruso.com');

      expect(res.status).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    });
  });
});

describe('rate limit no login', () => {
  const LIMIT = 3;
  const credentials = { name: 'Ana', email: 'ana@example.com', password: 'senha-segura' };

  /** App mínima com a mesma montagem do `app.ts`, mas com limite pequeno e store própria. */
  function buildApp() {
    return express()
      .use(express.json())
      .post('/auth/login', createLoginRateLimit({ limit: LIMIT }))
      .use('/auth', authRouter)
      .get('/health', (_req, res) => {
        res.json({ status: 'ok' });
      })
      .use(errorHandler);
  }

  const wrong = { email: credentials.email, password: 'senha-errada' };
  const right = { email: credentials.email, password: credentials.password };

  it('bloqueia com 429 depois de N falhas; logins certos não contam', async () => {
    const limited = buildApp();
    await request(limited).post('/auth/register').send(credentials).expect(201);

    for (let i = 0; i < LIMIT + 2; i++) {
      await request(limited).post('/auth/login').send(right).expect(200);
    }
    for (let i = 0; i < LIMIT; i++) {
      await request(limited).post('/auth/login').send(wrong).expect(401);
    }

    const res = await request(limited).post('/auth/login').send(right);

    expect(res.status).toBe(429);
    expect(res.body).toEqual({
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Muitas tentativas de login. Tente novamente mais tarde.',
      },
    });
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    expect(res.headers['ratelimit']).toBeDefined();
  });

  it('não bloqueia outras rotas', async () => {
    const limited = buildApp();
    for (let i = 0; i <= LIMIT; i++) {
      await request(limited).post('/auth/login').send(wrong);
    }

    await request(limited).get('/health').expect(200);
    await request(limited).post('/auth/register').send(credentials).expect(201);
  });

  it('está montado no login da app real', async () => {
    const res = await request(app).post('/auth/login').send(wrong);

    expect(res.headers['ratelimit-policy']).toBeDefined();
  });
});
