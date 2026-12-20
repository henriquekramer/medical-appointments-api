import { db } from '../src/db/index.ts';
import { users } from '../src/db/schema.ts';
import { signToken } from '../src/lib/jwt.ts';

let sequence = 0;

/** Cria um usuário direto no banco e devolve o id e o header `Authorization` pronto. */
export async function createUser(name = 'Usuário de Teste') {
  sequence += 1;
  const [user] = await db
    .insert(users)
    .values({ name, email: `user${sequence}@example.com`, password: 'hash-irrelevante' })
    .returning({ id: users.id });
  const token = await signToken(user!.id);
  return { id: user!.id, auth: `Bearer ${token}` };
}
