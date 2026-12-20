import type { Request } from 'express';
import { z } from 'zod';

export const PG_INT_MAX = 2_147_483_647;

/** `:id` de rota: inteiro positivo que cabe numa coluna `integer` do Postgres. */
export const idParamsSchema = z.object({
  id: z
    .string()
    .regex(/^[1-9]\d*$/, 'Deve ser um inteiro positivo.')
    .transform(Number)
    .pipe(z.number().max(PG_INT_MAX)),
});

/** `id` já validado por `validate({ params: idParamsSchema })`; o tipo do Express ainda diz `string`. */
export function routeId(req: Request): number {
  return (req.params as unknown as z.output<typeof idParamsSchema>).id;
}
