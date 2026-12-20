import type { RequestHandler } from 'express';
import { AppError } from '../errors.ts';

export const notFound: RequestHandler = (req, _res, next) => {
  next(new AppError(404, 'ROUTE_NOT_FOUND', `Rota ${req.method} ${req.path} não encontrada.`));
};
