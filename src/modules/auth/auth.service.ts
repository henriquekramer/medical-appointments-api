import bcrypt from 'bcrypt';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { PG_UNIQUE_VIOLATION, pgErrorCode } from '../../db/pg-errors.ts';
import { users } from '../../db/schema.ts';
import { env } from '../../env.ts';
import { AppError, ConflictError } from '../../errors.ts';
import { signToken } from '../../lib/jwt.ts';
import { publicUserColumns, type PublicUser } from '../users/users.service.ts';
import type { LoginInput, RegisterInput } from './auth.schemas.ts';

const BCRYPT_COST = env.NODE_ENV === 'test' ? 4 : 10;

// Comparado quando o e-mail não existe, para o tempo de resposta não revelar contas.
const DUMMY_HASH = bcrypt.hashSync('dummy-password', BCRYPT_COST);

export async function register(input: RegisterInput): Promise<PublicUser> {
  const password = await bcrypt.hash(input.password, BCRYPT_COST);
  try {
    const [user] = await db
      .insert(users)
      .values({ ...input, password })
      .returning(publicUserColumns);
    return user!;
  } catch (err) {
    if (pgErrorCode(err) === PG_UNIQUE_VIOLATION) throw new ConflictError('E-mail já cadastrado.');
    throw err;
  }
}

export async function login(input: LoginInput): Promise<{ token: string; user: PublicUser }> {
  const [row] = await db.select().from(users).where(eq(users.email, input.email));
  const matches = await bcrypt.compare(input.password, row?.password ?? DUMMY_HASH);
  if (!row || !matches) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'E-mail ou senha inválidos.');
  }

  const user: PublicUser = {
    id: row.id,
    name: row.name,
    email: row.email,
    createdAt: row.createdAt,
  };
  return { token: await signToken(user.id), user };
}
