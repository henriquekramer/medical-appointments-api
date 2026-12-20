import { Router } from 'express';
import { UnauthorizedError } from '../../errors.ts';
import { authenticate, authUserId } from '../../middlewares/authenticate.ts';
import { findPublicUserById } from './users.service.ts';

export const usersRouter = Router();

usersRouter.get('/me', authenticate, async (req, res) => {
  const user = await findPublicUserById(authUserId(req));
  // Token ainda válido, mas a conta não existe mais.
  if (!user) throw new UnauthorizedError();
  res.json({ user });
});
