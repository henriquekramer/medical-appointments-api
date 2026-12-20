import express from 'express';
import { errorHandler } from './middlewares/error-handler.ts';
import { notFound } from './middlewares/not-found.ts';
import { appointmentsRouter } from './modules/appointments/appointments.routes.ts';
import { authRouter } from './modules/auth/auth.routes.ts';
import { patientsRouter } from './modules/patients/patients.routes.ts';
import { proceduresRouter } from './modules/procedures/procedures.routes.ts';
import { usersRouter } from './modules/users/users.routes.ts';

export const app = express();

app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/auth', authRouter);
app.use('/users', usersRouter);
app.use('/patients', patientsRouter);
app.use('/procedures', proceduresRouter);
app.use('/appointments', appointmentsRouter);

app.use(notFound);
app.use(errorHandler);
