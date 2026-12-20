import { Router } from 'express';
import { idParamsSchema, routeId } from '../../lib/schemas.ts';
import { authenticate, authUserId } from '../../middlewares/authenticate.ts';
import { validate } from '../../middlewares/validate.ts';
import {
  createAppointmentSchema,
  listAppointmentsQuerySchema,
  type ListAppointmentsQuery,
  updateAppointmentSchema,
  updateStatusSchema,
} from './appointments.schemas.ts';
import {
  createAppointment,
  deleteAppointment,
  getAppointment,
  listAppointments,
  updateAppointment,
  updateAppointmentStatus,
} from './appointments.service.ts';

export const appointmentsRouter = Router();

appointmentsRouter.use(authenticate);

appointmentsRouter.post('/', validate({ body: createAppointmentSchema }), async (req, res) => {
  const appointment = await createAppointment(authUserId(req), req.body);
  res.status(201).json({ appointment });
});

appointmentsRouter.get('/', validate({ query: listAppointmentsQuerySchema }), async (req, res) => {
  const query = req.query as unknown as ListAppointmentsQuery;
  res.json(await listAppointments(authUserId(req), query));
});

appointmentsRouter.get('/:id', validate({ params: idParamsSchema }), async (req, res) => {
  res.json({ appointment: await getAppointment(authUserId(req), routeId(req)) });
});

appointmentsRouter.patch(
  '/:id',
  validate({ params: idParamsSchema, body: updateAppointmentSchema }),
  async (req, res) => {
    const appointment = await updateAppointment(authUserId(req), routeId(req), req.body);
    res.json({ appointment });
  },
);

appointmentsRouter.patch(
  '/:id/status',
  validate({ params: idParamsSchema, body: updateStatusSchema }),
  async (req, res) => {
    const appointment = await updateAppointmentStatus(authUserId(req), routeId(req), req.body);
    res.json({ appointment });
  },
);

appointmentsRouter.delete('/:id', validate({ params: idParamsSchema }), async (req, res) => {
  await deleteAppointment(authUserId(req), routeId(req));
  res.status(204).end();
});
