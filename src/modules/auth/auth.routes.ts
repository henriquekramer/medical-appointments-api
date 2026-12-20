import { Router } from 'express';
import { validate } from '../../middlewares/validate.ts';
import { loginSchema, registerSchema } from './auth.schemas.ts';
import { login, register } from './auth.service.ts';

export const authRouter = Router();

authRouter.post('/register', validate({ body: registerSchema }), async (req, res) => {
  const user = await register(req.body);
  res.status(201).json({ user });
});

authRouter.post('/login', validate({ body: loginSchema }), async (req, res) => {
  res.json(await login(req.body));
});
