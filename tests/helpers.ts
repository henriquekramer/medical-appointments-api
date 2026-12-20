import { db } from '../src/db/index.ts';
import { patients, procedures, users } from '../src/db/schema.ts';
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

/** Cria um paciente do usuário direto no banco e devolve o id. */
export async function createPatient(userId: number, name = 'Paciente de Teste') {
  const [patient] = await db
    .insert(patients)
    .values({ userId, name })
    .returning({ id: patients.id });
  return patient!.id;
}

/** Cria um procedimento do usuário direto no banco e devolve o id. */
export async function createProcedure(userId: number, name: string, priceCents: number) {
  const [procedure] = await db
    .insert(procedures)
    .values({ userId, name, priceCents })
    .returning({ id: procedures.id });
  return procedure!.id;
}
