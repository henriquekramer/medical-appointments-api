import { z } from 'zod';

const email = z.string().trim().toLowerCase().pipe(z.email());

export const registerSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email,
  password: z
    .string()
    .min(8)
    .max(72)
    // O bcrypt ignora o que passa de 72 bytes; acentos e emojis ocupam mais de 1 byte.
    .refine((value) => Buffer.byteLength(value) <= 72, 'A senha excede 72 bytes.'),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
