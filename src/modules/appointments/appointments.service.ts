import { and, eq, inArray, sql } from 'drizzle-orm';
import { db, type Database } from '../../db/index.ts';
import { PG_UNIQUE_VIOLATION, pgErrorCode } from '../../db/pg-errors.ts';
import { appointmentProcedures, appointments, patients, procedures } from '../../db/schema.ts';
import { ConflictError, NotFoundError } from '../../errors.ts';
import type {
  CreateAppointmentInput,
  UpdateAppointmentInput,
  UpdateStatusInput,
} from './appointments.schemas.ts';

/** `db` ou a transação corrente: as leituras servem para os dois. */
type Executor = Pick<Database, 'select' | 'query'>;
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];

export type AppointmentStatus = (typeof appointments.status.enumValues)[number];

export type Appointment = {
  id: number;
  scheduledAt: Date;
  status: AppointmentStatus;
  notes: string | null;
  createdAt: Date;
  patient: { id: number; name: string; phone: string | null; birthDate: string | null };
  procedures: { id: number; name: string; priceCents: number }[];
  totalCents: number;
};

/** Filtro de isolamento: a consulta `id` do usuário `userId`. */
function ownedBy(userId: number, id: number) {
  return and(eq(appointments.id, id), eq(appointments.userId, userId));
}

const notFound = () => new NotFoundError('Consulta não encontrada.');
const locked = () => new ConflictError('Consulta não pode mais ser alterada.');

/**
 * Conflito de horário vem do índice único parcial `(user_id, scheduled_at)`; é a única
 * restrição única que estas escritas podem violar (`procedureIds` já chega sem repetidos).
 */
async function translateSlotConflict<T>(operation: Promise<T>): Promise<T> {
  try {
    return await operation;
  } catch (err) {
    if (pgErrorCode(err) === PG_UNIQUE_VIOLATION) {
      throw new ConflictError('Já existe uma consulta neste horário.');
    }
    throw err;
  }
}

async function assertOwnPatient(tx: Executor, userId: number, patientId: number) {
  const [patient] = await tx
    .select({ id: patients.id })
    .from(patients)
    .where(and(eq(patients.id, patientId), eq(patients.userId, userId)));
  if (!patient) throw new NotFoundError('Paciente não encontrado.');
}

async function assertOwnProcedures(tx: Executor, userId: number, procedureIds: number[]) {
  if (procedureIds.length === 0) return;
  const found = await tx
    .select({ id: procedures.id })
    .from(procedures)
    .where(and(inArray(procedures.id, procedureIds), eq(procedures.userId, userId)));
  if (found.length !== procedureIds.length) {
    throw new NotFoundError('Procedimento não encontrado.');
  }
}

/** Substitui o conjunto de procedimentos da consulta. */
async function replaceProcedures(tx: Transaction, appointmentId: number, procedureIds: number[]) {
  await tx
    .delete(appointmentProcedures)
    .where(eq(appointmentProcedures.appointmentId, appointmentId));
  if (procedureIds.length > 0) {
    await tx
      .insert(appointmentProcedures)
      .values(procedureIds.map((procedureId) => ({ appointmentId, procedureId })));
  }
}

/** Detalhe da consulta: query relacional (paciente + procedimentos) e total agregado no banco. */
async function findAppointment(
  tx: Executor,
  userId: number,
  id: number,
): Promise<Appointment | undefined> {
  const row = await tx.query.appointments.findFirst({
    where: ownedBy(userId, id),
    columns: { id: true, scheduledAt: true, status: true, notes: true, createdAt: true },
    with: {
      patient: { columns: { id: true, name: true, phone: true, birthDate: true } },
      appointmentProcedures: {
        columns: {},
        with: { procedure: { columns: { id: true, name: true, priceCents: true } } },
      },
    },
  });
  if (!row) return undefined;

  const [{ totalCents }] = (await tx
    .select({
      totalCents: sql<number>`coalesce(sum(${procedures.priceCents}), 0)`.mapWith(Number),
    })
    .from(appointmentProcedures)
    .innerJoin(procedures, eq(procedures.id, appointmentProcedures.procedureId))
    .where(eq(appointmentProcedures.appointmentId, id))) as [{ totalCents: number }];

  const { appointmentProcedures: links, ...appointment } = row;
  const linked = links
    .map((link) => link.procedure)
    .sort((a, b) => (a.name === b.name ? a.id - b.id : a.name < b.name ? -1 : 1));

  return { ...appointment, procedures: linked, totalCents };
}

async function findOrFail(tx: Executor, userId: number, id: number): Promise<Appointment> {
  const appointment = await findAppointment(tx, userId, id);
  if (!appointment) throw notFound();
  return appointment;
}

export function createAppointment(
  userId: number,
  input: CreateAppointmentInput,
): Promise<Appointment> {
  const { procedureIds, ...fields } = input;
  return translateSlotConflict(
    db.transaction(async (tx) => {
      await assertOwnPatient(tx, userId, fields.patientId);
      await assertOwnProcedures(tx, userId, procedureIds);

      const [created] = await tx
        .insert(appointments)
        .values({ ...fields, userId })
        .returning({ id: appointments.id });
      await replaceProcedures(tx, created!.id, procedureIds);

      return findOrFail(tx, userId, created!.id);
    }),
  );
}

export function getAppointment(userId: number, id: number): Promise<Appointment> {
  return findOrFail(db, userId, id);
}

export function updateAppointment(
  userId: number,
  id: number,
  input: UpdateAppointmentInput,
): Promise<Appointment> {
  const { procedureIds, ...fields } = input;
  return translateSlotConflict(
    db.transaction(async (tx) => {
      // FOR UPDATE trava a linha: uma troca de status concorrente espera o fim desta edição.
      const [current] = await tx
        .select({ status: appointments.status })
        .from(appointments)
        .where(ownedBy(userId, id))
        .for('update');
      if (!current) throw notFound();
      if (current.status !== 'scheduled') throw locked();

      if (fields.patientId !== undefined) await assertOwnPatient(tx, userId, fields.patientId);
      if (procedureIds !== undefined) await assertOwnProcedures(tx, userId, procedureIds);

      if (Object.keys(fields).length > 0) {
        await tx.update(appointments).set(fields).where(ownedBy(userId, id));
      }
      if (procedureIds !== undefined) await replaceProcedures(tx, id, procedureIds);

      return findOrFail(tx, userId, id);
    }),
  );
}

export async function updateAppointmentStatus(
  userId: number,
  id: number,
  { status }: UpdateStatusInput,
): Promise<Appointment> {
  // Transição e verificação num único UPDATE: só sai de `scheduled`, sem corrida.
  const [updated] = await db
    .update(appointments)
    .set({ status })
    .where(and(ownedBy(userId, id), eq(appointments.status, 'scheduled')))
    .returning({ id: appointments.id });

  if (!updated) {
    // Nada mudou: ou a consulta não é do usuário (404) ou já saiu de `scheduled` (409).
    await findOrFail(db, userId, id);
    throw locked();
  }
  return findOrFail(db, userId, id);
}

export async function deleteAppointment(userId: number, id: number): Promise<void> {
  const [deleted] = await db
    .delete(appointments)
    .where(ownedBy(userId, id))
    .returning({ id: appointments.id });
  if (!deleted) throw notFound();
}
