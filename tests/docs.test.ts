import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../src/app.ts';

const PUBLIC = ['GET /health', 'POST /auth/register', 'POST /auth/login'];

const PROTECTED = [
  'GET /users/me',
  'POST /patients',
  'GET /patients',
  'GET /patients/{id}',
  'PATCH /patients/{id}',
  'DELETE /patients/{id}',
  'POST /procedures',
  'GET /procedures',
  'GET /procedures/{id}',
  'PATCH /procedures/{id}',
  'DELETE /procedures/{id}',
  'POST /appointments',
  'GET /appointments',
  'GET /appointments/{id}',
  'PATCH /appointments/{id}',
  'PATCH /appointments/{id}/status',
  'DELETE /appointments/{id}',
];

type Operation = { security?: Record<string, string[]>[]; requestBody?: unknown };
type Document = {
  openapi: string;
  paths: Record<string, Record<string, Operation>>;
  components: { securitySchemes: Record<string, unknown> };
};

async function fetchDocument(): Promise<Document> {
  const res = await request(app).get('/openapi.json');
  expect(res.status).toBe(200);
  return res.body as Document;
}

function operations(doc: Document) {
  return Object.entries(doc.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, op]) => ({
      key: `${method.toUpperCase()} ${path}`,
      op,
    })),
  );
}

describe('GET /openapi.json', () => {
  it('documenta exatamente as rotas da API, com bearerAuth nas protegidas', async () => {
    const doc = await fetchDocument();

    expect(doc.openapi).toBe('3.1.0');
    expect(doc.components.securitySchemes.bearerAuth).toMatchObject({
      type: 'http',
      scheme: 'bearer',
    });

    const ops = operations(doc);
    expect(ops.map((o) => o.key).sort()).toEqual([...PUBLIC, ...PROTECTED].sort());

    for (const { key, op } of ops) {
      if (PROTECTED.includes(key)) {
        expect(op.security, key).toEqual([{ bearerAuth: [] }]);
      } else {
        expect(op.security, key).toBeUndefined();
      }
    }
  });

  it('body do register reflete o schema Zod', async () => {
    const doc = await fetchDocument();
    const body = doc.paths['/auth/register']!.post!.requestBody as {
      content: { 'application/json': { schema: { properties: Record<string, unknown> } } };
    };

    expect(body.content['application/json'].schema.properties.password).toMatchObject({
      type: 'string',
      minLength: 8,
      maxLength: 72,
    });
  });

  it('sem `pattern` junto de `format` nem limites automáticos do `z.int()` (exemplos ilegíveis no Swagger UI)', async () => {
    const doc = await fetchDocument();
    const formats: string[] = [];

    (function walk(node: unknown) {
      if (Array.isArray(node)) return node.forEach(walk);
      if (!node || typeof node !== 'object') return;
      const record = node as Record<string, unknown>;
      // Limites automáticos do `z.int()`: o Swagger UI os usaria como exemplo.
      expect(record.minimum).not.toBe(Number.MIN_SAFE_INTEGER);
      expect(record.maximum).not.toBe(Number.MAX_SAFE_INTEGER);
      if (typeof record.format === 'string') {
        formats.push(record.format);
        expect(record.pattern, `format ${record.format}`).toBeUndefined();
      }
      Object.values(record).forEach(walk);
    })(doc);

    expect(formats).toContain('email');
    expect(formats).toContain('date-time');
  });
});

describe('exemplos do Swagger UI', () => {
  it('todo campo de body e de query tem exemplo', async () => {
    const doc = await fetchDocument();
    const missing: string[] = [];

    for (const { key, op } of operations(doc)) {
      const typed = op as Operation & {
        parameters?: { name: string; in: string; schema: { examples?: unknown[] } }[];
        requestBody?: {
          content: {
            'application/json': {
              schema: { properties: Record<string, { examples?: unknown[] }> };
            };
          };
        };
      };
      for (const p of typed.parameters ?? []) {
        if (p.in === 'query' && !p.schema.examples) missing.push(`${key} ?${p.name}`);
      }
      const props = typed.requestBody?.content['application/json'].schema.properties ?? {};
      for (const [name, schema] of Object.entries(props)) {
        if (!schema.examples) missing.push(`${key} body.${name}`);
      }
    }

    expect(missing).toEqual([]);
  });

  it('exemplo de agendamento está no futuro (passa na validação)', async () => {
    const doc = await fetchDocument();
    const body = doc.paths['/appointments']!.post!.requestBody as {
      content: {
        'application/json': { schema: { properties: { scheduledAt: { examples: string[] } } } };
      };
    };
    const [scheduledAt] = body.content['application/json'].schema.properties.scheduledAt.examples;

    expect(new Date(scheduledAt!).getTime()).toBeGreaterThan(Date.now());
  });
});

describe('GET /docs', () => {
  it('serve o Swagger UI', async () => {
    const res = await request(app).get('/docs/');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.text).toContain('swagger-ui');
  });
});
