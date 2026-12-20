import type { Request, RequestHandler } from 'express';
import { UnauthorizedError } from '../errors.ts';
import { verifyToken } from '../lib/jwt.ts';

/** Exige `Authorization: Bearer <token>` válido e expõe `req.userId`. */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const [scheme, token, ...rest] = req.headers.authorization?.split(' ') ?? [];
  if (scheme !== 'Bearer' || !token || rest.length > 0) throw new UnauthorizedError();

  const userId = await verifyToken(token);
  if (!userId) throw new UnauthorizedError('Token inválido ou expirado.');

  req.userId = userId;
  next();
};

/** Id do usuário autenticado; só use em rotas atrás de `authenticate`. */
export function authUserId(req: Request): number {
  if (req.userId === undefined) throw new UnauthorizedError();
  return req.userId;
}
