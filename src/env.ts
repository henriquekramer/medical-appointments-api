import { z } from 'zod';

/** `https://a.com` sim; `https://a.com/x` ou com query não (o header `Origin` nunca tem path). */
function isOrigin(value: string): boolean {
  return URL.parse(value)?.origin === value;
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  JWT_SECRET: z.string().min(32),
  // Duração aceita pelo jose: "15m", "2h", "1d", "7 days"...
  JWT_EXPIRES_IN: z
    .string()
    .regex(/^\d+\s?[a-z]+$/i)
    .default('1d'),
  // Origens liberadas no CORS, separadas por vírgula. Ausente → qualquer origem.
  CORS_ORIGINS: z
    .string()
    .optional()
    .transform((value) =>
      value
        ?.split(',')
        .map((origin) => origin.trim())
        .filter(Boolean),
    )
    .pipe(
      z
        .array(z.url({ protocol: /^https?$/ }).refine(isOrigin, 'Use só a origem (sem path).'))
        .optional(),
    ),
  // Falhas de login permitidas por IP a cada 15 minutos.
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(5),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error(`Variáveis de ambiente inválidas:\n${z.prettifyError(parsed.error)}`);
  process.exit(1);
}

export const env = parsed.data;
