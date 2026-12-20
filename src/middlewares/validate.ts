import type { RequestHandler } from 'express';
import type { z } from 'zod';
import { ValidationError, type ErrorDetail } from '../errors.ts';

type Schemas = {
  body?: z.ZodType;
  params?: z.ZodType;
  query?: z.ZodType;
};

/**
 * Valida body/params/query com Zod e substitui cada um pelos dados parseados
 * (com coerções e defaults aplicados). Falhas viram `ValidationError` (400).
 */
export function validate(schemas: Schemas): RequestHandler {
  return (req, _res, next) => {
    const details: ErrorDetail[] = [];
    const parsed: Partial<Record<keyof Schemas, unknown>> = {};

    for (const key of ['params', 'query', 'body'] as const) {
      const schema = schemas[key];
      if (!schema) continue;
      const result = schema.safeParse(req[key]);
      if (result.success) {
        parsed[key] = result.data;
      } else {
        for (const issue of result.error.issues) {
          details.push({ path: [key, ...issue.path].join('.'), message: issue.message });
        }
      }
    }

    if (details.length > 0) return next(new ValidationError(details));

    if ('body' in parsed) req.body = parsed.body;
    // No Express 5, `req.query` é um getter e `req.params` pode ser recalculado: redefine como valor.
    for (const key of ['params', 'query'] as const) {
      if (key in parsed) {
        Object.defineProperty(req, key, { value: parsed[key], writable: true, configurable: true });
      }
    }
    next();
  };
}
