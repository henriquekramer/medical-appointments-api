import { db } from '../src/db/index.ts';
import {
  appointmentProcedures,
  appointments,
  patients,
  procedures,
  users,
} from '../src/db/schema.ts';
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

type AppointmentSeed = {
  patientId: number;
  scheduledAt: string;
  status?: 'scheduled' | 'completed' | 'canceled';
  procedureIds?: number[];
};

/**
 * Cria uma consulta direto no banco e devolve o id. Pula as regras da API (ex.: data no
 * passado) para montar cenários de listagem.
 */
export async function createAppointment(userId: number, seed: AppointmentSeed) {
  const { procedureIds = [], scheduledAt, ...fields } = seed;
  const [appointment] = await db
    .insert(appointments)
    .values({ ...fields, userId, scheduledAt: new Date(scheduledAt) })
    .returning({ id: appointments.id });
  if (procedureIds.length > 0) {
    await db
      .insert(appointmentProcedures)
      .values(procedureIds.map((procedureId) => ({ appointmentId: appointment!.id, procedureId })));
  }
  return appointment!.id;
}
