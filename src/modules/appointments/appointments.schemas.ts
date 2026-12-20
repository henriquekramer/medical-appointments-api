import { z } from 'zod';
import { PG_INT_MAX } from '../../lib/schemas.ts';

const MAX_PROCEDURES = 20;

const dbId = z.int().positive().max(PG_INT_MAX);

const fields = {
  patientId: dbId,
  // Exige fuso explícito (`Z` ou `-03:00`) para não depender do fuso do servidor.
  scheduledAt: z.iso
    .datetime({ offset: true })
    .transform((value) => new Date(value))
    .refine((date) => date.getTime() > Date.now(), 'A consulta precisa ser no futuro.'),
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

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type UpdateAppointmentInput = z.infer<typeof updateAppointmentSchema>;
export type UpdateStatusInput = z.infer<typeof updateStatusSchema>;
