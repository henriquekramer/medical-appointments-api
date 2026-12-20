import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { AppError } from '../errors.ts';

const WINDOW_MS = 15 * 60 * 1000;

/**
 * Limita tentativas de login **falhas** por IP (freia força bruta sem atrapalhar quem
 * acerta a senha). Store em memória: serve para uma instância; com várias, seria Redis.
 * Cada chamada cria uma store nova (os testes montam limites pequenos e isolados).
 */
export function createLoginRateLimit({ limit }: { limit: number }): RequestHandler {
  return rateLimit({
    windowMs: WINDOW_MS,
    limit,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(
        new AppError(
          429,
          'TOO_MANY_REQUESTS',
          'Muitas tentativas de login. Tente novamente mais tarde.',
        ),
      );
    },
  });
}
