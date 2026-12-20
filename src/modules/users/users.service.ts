import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { users } from '../../db/schema.ts';

/** Colunas seguras para resposta: nunca inclui `password`. */
export const publicUserColumns = {
  id: users.id,
  name: users.name,
  email: users.email,
  createdAt: users.createdAt,
};

export type PublicUser = {
  id: number;
  name: string;
  email: string;
  createdAt: Date;
};

export async function findPublicUserById(id: number): Promise<PublicUser | undefined> {
  const [user] = await db.select(publicUserColumns).from(users).where(eq(users.id, id));
  return user;
}
