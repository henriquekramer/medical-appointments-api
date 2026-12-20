import { Router } from 'express';
import { idParamsSchema, routeId } from '../../lib/schemas.ts';
import { authenticate, authUserId } from '../../middlewares/authenticate.ts';
import { validate } from '../../middlewares/validate.ts';
import { createProcedureSchema, updateProcedureSchema } from './procedures.schemas.ts';
import {
  createProcedure,
  deleteProcedure,
  getProcedure,
  listProcedures,
  updateProcedure,
} from './procedures.service.ts';

export const proceduresRouter = Router();

proceduresRouter.use(authenticate);

proceduresRouter.post('/', validate({ body: createProcedureSchema }), async (req, res) => {
  const procedure = await createProcedure(authUserId(req), req.body);
  res.status(201).json({ procedure });
});

proceduresRouter.get('/', async (req, res) => {
  res.json({ procedures: await listProcedures(authUserId(req)) });
});

proceduresRouter.get('/:id', validate({ params: idParamsSchema }), async (req, res) => {
  res.json({ procedure: await getProcedure(authUserId(req), routeId(req)) });
});

proceduresRouter.patch(
  '/:id',
  validate({ params: idParamsSchema, body: updateProcedureSchema }),
  async (req, res) => {
    const procedure = await updateProcedure(authUserId(req), routeId(req), req.body);
    res.json({ procedure });
  },
);

proceduresRouter.delete('/:id', validate({ params: idParamsSchema }), async (req, res) => {
  await deleteProcedure(authUserId(req), routeId(req));
  res.status(204).end();
});
