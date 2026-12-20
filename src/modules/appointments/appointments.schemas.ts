import { z } from 'zod';
import { PG_INT_MAX } from '../../lib/schemas.ts';

const MAX_PROCEDURES = 20;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

const dbId = z.int().positive().max(PG_INT_MAX);

/** Instante ISO 8601 com fuso explícito (`Z` ou `-03:00`), convertido para `Date`. */
const instant = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

/** Inteiro positivo vindo da query string (sempre texto). */
const queryInt = z
  .string()
  .regex(/^[1-9]\d*$/, 'Deve ser um inteiro positivo.')
  .transform(Number)
  .pipe(z.number().max(PG_INT_MAX));

const fields = {
  patientId: dbId,
  // Exige fuso explícito (`Z` ou `-03:00`) para não depender do fuso do servidor.
  scheduledAt: instant.refine(
    (date) => date.getTime() > Date.now(),
    'A consulta precisa ser no futuro.',
  ),
  notes: z.string().trim().max(1000).nullable(),
  procedureIds: z
    .array(dbId)
    .max(MAX_PROCEDURES)
    .refine((ids) => new Set(ids).size === ids.length, 'Não repita procedimentos.'),
};

export const createAppointmentSchema = z.object({
  patientId: fields.patientId,
  scheduledAt: fields.scheduledAt,
  notes: fields.notes.default(null),
  procedureIds: fields.procedureIds.default([]),
});

export const updateAppointmentSchema = z
  .object(fields)
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Envie ao menos um campo.');

export const updateStatusSchema = z.object({
  // `scheduled` fica de fora: a consulta só sai desse estado, nunca volta.
  status: z.enum(['completed', 'canceled']),
});

// Valores repetidos na query viram array e caem no erro de tipo (string esperada) → 400.
export const listAppointmentsQuerySchema = z
  .object({
    from: instant.optional(),
    to: instant.optional(),
    status: z.enum(['scheduled', 'completed', 'canceled']).optional(),
    patientId: queryInt.optional(),
    page: queryInt.default(1),
    limit: queryInt.pipe(z.number().max(MAX_PAGE_SIZE)).default(DEFAULT_PAGE_SIZE),
  })
  .refine(({ from, to }) => !from || !to || from < to, {
    message: '`to` precisa ser depois de `from`.',
    path: ['to'],
  });

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type UpdateAppointmentInput = z.infer<typeof updateAppointmentSchema>;
export type UpdateStatusInput = z.infer<typeof updateStatusSchema>;
export type ListAppointmentsQuery = z.infer<typeof listAppointmentsQuerySchema>;
