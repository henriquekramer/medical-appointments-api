import { and, asc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { procedures } from '../../db/schema.ts';
import { NotFoundError } from '../../errors.ts';
import type { CreateProcedureInput, UpdateProcedureInput } from './procedures.schemas.ts';

/** Colunas da resposta: `userId` fica de fora. */
const publicColumns = {
  id: procedures.id,
  name: procedures.name,
  priceCents: procedures.priceCents,
  createdAt: procedures.createdAt,
};

export type Procedure = {
  id: number;
  name: string;
  priceCents: number;
  createdAt: Date;
};

/** Filtro de isolamento: o procedimento `id` do usuário `userId`. */
function ownedBy(userId: number, id: number) {
  return and(eq(procedures.id, id), eq(procedures.userId, userId));
}

function orNotFound(procedure: Procedure | undefined): Procedure {
  if (!procedure) throw new NotFoundError('Procedimento não encontrado.');
  return procedure;
}

export async function createProcedure(
  userId: number,
  input: CreateProcedureInput,
): Promise<Procedure> {
  const [procedure] = await db
    .insert(procedures)
    .values({ ...input, userId })
    .returning(publicColumns);
  return procedure!;
}

export function listProcedures(userId: number): Promise<Procedure[]> {
  return db
    .select(publicColumns)
    .from(procedures)
    .where(eq(procedures.userId, userId))
    .orderBy(asc(procedures.name), asc(procedures.id));
}

export async function getProcedure(userId: number, id: number): Promise<Procedure> {
  const [procedure] = await db.select(publicColumns).from(procedures).where(ownedBy(userId, id));
  return orNotFound(procedure);
}

export async function updateProcedure(
  userId: number,
  id: number,
  input: UpdateProcedureInput,
): Promise<Procedure> {
  const [procedure] = await db
    .update(procedures)
    .set(input)
    .where(ownedBy(userId, id))
    .returning(publicColumns);
  return orNotFound(procedure);
}

export async function deleteProcedure(userId: number, id: number): Promise<void> {
  const [deleted] = await db
    .delete(procedures)
    .where(ownedBy(userId, id))
    .returning({ id: procedures.id });
  if (!deleted) throw new NotFoundError('Procedimento não encontrado.');
}
