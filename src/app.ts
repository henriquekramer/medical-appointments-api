import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { openApiDocument } from './docs/openapi.ts';
import { env } from './env.ts';
import { errorHandler } from './middlewares/error-handler.ts';
import { createLoginRateLimit } from './middlewares/login-rate-limit.ts';
import { notFound } from './middlewares/not-found.ts';
import { security } from './middlewares/security.ts';
import { appointmentsRouter } from './modules/appointments/appointments.routes.ts';
import { authRouter } from './modules/auth/auth.routes.ts';
import { patientsRouter } from './modules/patients/patients.routes.ts';
import { proceduresRouter } from './modules/procedures/procedures.routes.ts';
import { usersRouter } from './modules/users/users.routes.ts';

export const app = express();

// O Render fica atrás de um proxy: confia em 1 salto para `req.ip` ser o IP do cliente.
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(security);
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/openapi.json', (_req, res) => {
  res.json(openApiDocument);
});
app.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));

app.post('/auth/login', createLoginRateLimit({ limit: env.LOGIN_RATE_LIMIT_MAX }));
app.use('/auth', authRouter);
app.use('/users', usersRouter);
app.use('/patients', patientsRouter);
app.use('/procedures', proceduresRouter);
app.use('/appointments', appointmentsRouter);

app.use(notFound);
app.use(errorHandler);
