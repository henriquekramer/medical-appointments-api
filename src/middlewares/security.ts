import cors from 'cors';
import type { RequestHandler } from 'express';
import helmet from 'helmet';
import { env } from '../env.ts';

/**
 * CORS sem `credentials`: a API autentica por `Authorization: Bearer`, não por cookie,
 * então liberar origens não expõe sessão (sem risco de CSRF).
 * Sem lista → qualquer origem (`*`). Com lista → só as listadas; as demais ficam sem o
 * header e o navegador bloqueia.
 */
export function createCors(origins?: string[]): RequestHandler {
  return cors({ origin: origins ?? '*' });
}

/** Headers de segurança (helmet) + CORS configurado pelo `env`. */
export const security: RequestHandler[] = [helmet(), createCors(env.CORS_ORIGINS)];
