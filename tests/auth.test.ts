import { eq } from 'drizzle-orm';
import { SignJWT } from 'jose';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../src/app.ts';
import { db } from '../src/db/index.ts';
import { users } from '../src/db/schema.ts';
import { env } from '../src/env.ts';

const valid = { name: 'Ana Souza', email: 'ana@example.com', password: 'senha-segura' };

function register(body: object = valid) {
  return request(app).post('/auth/register').send(body);
}

function login(body: object = { email: valid.email, password: valid.password }) {
  return request(app).post('/auth/login').send(body);
}

function me(authorization?: string) {
  const req = request(app).get('/users/me');
  return authorization ? req.set('Authorization', authorization) : req;
}

function signToken(sub: string, { secret = env.JWT_SECRET, exp = '1h' as string | number } = {}) {
  return new SignJWT()
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime(exp)
    .sign(new TextEncoder().encode(secret));
}

describe('POST /auth/register', () => {
  it('cria o usuário, responde 201 sem password e guarda hash bcrypt', async () => {
    const res = await register({ ...valid, email: '  Ana@Example.COM ' });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      user: {
        id: expect.any(Number),
        name: 'Ana Souza',
        email: 'ana@example.com',
        createdAt: expect.any(String),
      },
    });

    const [row] = await db.select().from(users).where(eq(users.id, res.body.user.id));
    expect(row?.password).not.toBe(valid.password);
    expect(row?.password).toMatch(/^\$2[aby]\$\d{2}\$/);
  });

  it('e-mail já cadastrado (mesmo com outra caixa) responde 409', async () => {
    await register();
    const res = await register({ ...valid, email: 'ANA@example.com' });

    expect(res.status).toBe(409);
    expect(res.body).toEqual({ error: { code: 'CONFLICT', message: 'E-mail já cadastrado.' } });
  });

  it('body inválido responde 400 com details', async () => {
    const res = await register({ name: '', email: 'não-é-email', password: 'curta' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const paths = res.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['body.name', 'body.email', 'body.password']));
  });

  it('senha acima de 72 caracteres responde 400', async () => {
    const res = await register({ ...valid, password: 'a'.repeat(73) });

    expect(res.status).toBe(400);
  });
});

describe('POST /auth/login', () => {
  it('credenciais corretas devolvem token e user; o token funciona em /users/me', async () => {
    await register();
    const res = await login({ email: 'ANA@example.com', password: valid.password });

    expect(res.status).toBe(200);
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ name: valid.name, email: valid.email });
    expect(res.body.user).not.toHaveProperty('password');

    const meRes = await me(`Bearer ${res.body.token}`);
    expect(meRes.status).toBe(200);
  });

  it('senha errada e e-mail inexistente respondem 401 com corpo idêntico', async () => {
    await register();
    const wrongPassword = await login({ email: valid.email, password: 'outra-senha' });
    const unknownEmail = await login({ email: 'ninguem@example.com', password: valid.password });

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(wrongPassword.body).toEqual({
      error: { code: 'INVALID_CREDENTIALS', message: 'E-mail ou senha inválidos.' },
    });
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it('body inválido responde 400', async () => {
    const res = await login({ email: 'ana@example.com' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /users/me', () => {
  it('token válido devolve o usuário do token sem password', async () => {
    const { body } = await register();
    const token = await signToken(String(body.user.id));
    const res = await me(`Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ user: body.user });
  });

  it.each([
    ['sem header', async () => undefined],
    ['esquema diferente de Bearer', async () => `Basic ${await signToken('1')}`],
    ['token malformado', async () => 'Bearer abc.def.ghi'],
    [
      'assinado com outro segredo',
      async () => `Bearer ${await signToken('1', { secret: 'x'.repeat(32) })}`,
    ],
    [
      'expirado',
      async () => `Bearer ${await signToken('1', { exp: Math.floor(Date.now() / 1000) - 60 })}`,
    ],
    ['sub não numérico', async () => `Bearer ${await signToken('abc')}`],
  ])('%s responde 401', async (_label, header) => {
    await register();
    const res = await me(await header());

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('token de usuário que não existe mais responde 401', async () => {
    const res = await me(`Bearer ${await signToken('999')}`);

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });
});
