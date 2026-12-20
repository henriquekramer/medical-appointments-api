import { Router } from 'express';
import { idParamsSchema, routeId } from '../../lib/schemas.ts';
import { authenticate, authUserId } from '../../middlewares/authenticate.ts';
import { validate } from '../../middlewares/validate.ts';
import { createPatientSchema, updatePatientSchema } from './patients.schemas.ts';
import {
  createPatient,
  deletePatient,
  getPatient,
  listPatients,
  updatePatient,
} from './patients.service.ts';

export const patientsRouter = Router();

patientsRouter.use(authenticate);

patientsRouter.post('/', validate({ body: createPatientSchema }), async (req, res) => {
  const patient = await createPatient(authUserId(req), req.body);
  res.status(201).json({ patient });
});

patientsRouter.get('/', async (req, res) => {
  res.json({ patients: await listPatients(authUserId(req)) });
});

patientsRouter.get('/:id', validate({ params: idParamsSchema }), async (req, res) => {
  res.json({ patient: await getPatient(authUserId(req), routeId(req)) });
});

patientsRouter.patch(
  '/:id',
  validate({ params: idParamsSchema, body: updatePatientSchema }),
  async (req, res) => {
    const patient = await updatePatient(authUserId(req), routeId(req), req.body);
    res.json({ patient });
  },
);

patientsRouter.delete('/:id', validate({ params: idParamsSchema }), async (req, res) => {
  await deletePatient(authUserId(req), routeId(req));
  res.status(204).end();
});
