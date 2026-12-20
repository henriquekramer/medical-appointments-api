import type { ErrorRequestHandler } from 'express';
import {
  PG_FOREIGN_KEY_VIOLATION,
  PG_RESTRICT_VIOLATION,
  PG_UNIQUE_VIOLATION,
  pgErrorCode,
} from '../db/pg-errors.ts';
import { AppError, ConflictError } from '../errors.ts';

function toAppError(err: unknown): AppError | undefined {
  if (err instanceof AppError) return err;

  // Body com JSON malformado (lançado pelo express.json()).
  if (err instanceof SyntaxError && 'type' in err && err.type === 'entity.parse.failed') {
    return new AppError(400, 'INVALID_JSON', 'Corpo da requisição não é um JSON válido.');
  }

  switch (pgErrorCode(err)) {
    case PG_UNIQUE_VIOLATION:
      return new ConflictError('Registro já existe.');
    case PG_FOREIGN_KEY_VIOLATION:
    case PG_RESTRICT_VIOLATION:
      return new ConflictError('Operação viola um relacionamento entre registros.');
  }
  return undefined;
}

export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const appError = toAppError(err);

  if (!appError) {
    console.error(err);
    res
      .status(500)
      .json({ error: { code: 'INTERNAL_ERROR', message: 'Erro interno do servidor.' } });
    return;
  }

  const { statusCode, code, message, details } = appError;
  res.status(statusCode).json({ error: { code, message, ...(details && { details }) } });
};
