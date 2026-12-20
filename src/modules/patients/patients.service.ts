import { and, asc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { patients } from '../../db/schema.ts';
import { NotFoundError } from '../../errors.ts';
import type { CreatePatientInput, UpdatePatientInput } from './patients.schemas.ts';

/** Colunas da resposta: `userId` fica de fora. */
const publicColumns = {
  id: patients.id,
  name: patients.name,
  phone: patients.phone,
  birthDate: patients.birthDate,
  createdAt: patients.createdAt,
};

export type Patient = {
  id: number;
  name: string;
  phone: string | null;
  birthDate: string | null;
  createdAt: Date;
};

/** Filtro de isolamento: o paciente `id` do usuário `userId`. */
function ownedBy(userId: number, id: number) {
  return and(eq(patients.id, id), eq(patients.userId, userId));
}

function orNotFound(patient: Patient | undefined): Patient {
  if (!patient) throw new NotFoundError('Paciente não encontrado.');
  return patient;
}

export async function createPatient(userId: number, input: CreatePatientInput): Promise<Patient> {
  const [patient] = await db
    .insert(patients)
    .values({ ...input, userId })
    .returning(publicColumns);
  return patient!;
}

export function listPatients(userId: number): Promise<Patient[]> {
  return db
    .select(publicColumns)
    .from(patients)
    .where(eq(patients.userId, userId))
    .orderBy(asc(patients.name), asc(patients.id));
}

export async function getPatient(userId: number, id: number): Promise<Patient> {
  const [patient] = await db.select(publicColumns).from(patients).where(ownedBy(userId, id));
  return orNotFound(patient);
}

export async function updatePatient(
  userId: number,
  id: number,
  input: UpdatePatientInput,
): Promise<Patient> {
  const [patient] = await db
    .update(patients)
    .set(input)
    .where(ownedBy(userId, id))
    .returning(publicColumns);
  return orNotFound(patient);
}

export async function deletePatient(userId: number, id: number): Promise<void> {
  const [deleted] = await db
    .delete(patients)
    .where(ownedBy(userId, id))
    .returning({ id: patients.id });
  if (!deleted) throw new NotFoundError('Paciente não encontrado.');
}
