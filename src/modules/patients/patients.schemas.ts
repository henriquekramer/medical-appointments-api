import { z } from 'zod';

/** Hoje em UTC, no formato `YYYY-MM-DD` (comparável como string). */
function today(): string {
  return new Date().toISOString().slice(0, 10);
}

const fields = {
  name: z.string().trim().min(1).max(100),
  phone: z
    .string()
    .trim()
    .min(8)
    .max(20)
    .regex(/^[\d\s+()-]+$/, 'Use só dígitos, espaço, +, -, ( e ).')
    .nullable(),
  birthDate: z.iso
    .date()
    .refine((value) => value <= today(), 'A data de nascimento não pode ser futura.')
    .nullable(),
};

export const createPatientSchema = z.object({
  name: fields.name,
  phone: fields.phone.default(null),
  birthDate: fields.birthDate.default(null),
});

export const updatePatientSchema = z
  .object(fields)
  .partial()
  .refine((value) => Object.keys(value).length > 0, 'Envie ao menos um campo.');

export type CreatePatientInput = z.infer<typeof createPatientSchema>;
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>;
