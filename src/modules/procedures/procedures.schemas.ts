import { z } from 'zod';

/** Teto de preço: R$ 100 mil, em centavos. */
const MAX_PRICE_CENTS = 10_000_000;

const fields = {
  name: z.string().trim().min(1).max(100),
  // Dinheiro sempre em centavos inteiros: `z.int()` rejeita decimais como 150.5.
  priceCents: z.int().min(0).max(MAX_PRICE_CENTS),
};

export const createProcedureSchema = z.object(fields);

export const updateProcedureSchema = z
  .object(fields)
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Envie ao menos um campo.');

export type CreateProcedureInput = z.infer<typeof createProcedureSchema>;
export type UpdateProcedureInput = z.infer<typeof updateProcedureSchema>;
