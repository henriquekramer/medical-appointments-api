import bcrypt from 'bcrypt';
import { eq } from 'drizzle-orm';
import type { Database } from './index.ts';
import { appointmentProcedures, appointments, patients, procedures, users } from './schema.ts';

export const DEMO_EMAIL = 'demo@example.com';
export const DEMO_PASSWORD = 'demo12345';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Hoje às `hourUtc`:00 UTC, deslocado `days` dias. Datas relativas mantêm a agenda sempre atual. */
function at(days: number, hourUtc: number): Date {
  const date = new Date();
  date.setUTCHours(hourUtc, 0, 0, 0);
  return new Date(date.getTime() + days * DAY_MS);
}

/**
 * Recria os dados de exemplo do usuário demo. Idempotente: apaga o demo (e tudo dele) e insere
 * de novo, sem tocar em outros usuários. Insere direto no banco, então pode criar consultas no
 * passado (concluídas/canceladas), que a API não deixaria agendar.
 */
export async function seed(db: Database): Promise<void> {
  const password = await bcrypt.hash(DEMO_PASSWORD, 10);

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, DEMO_EMAIL));
    if (existing) {
      // Consultas primeiro: o vínculo consulta → paciente é `restrict`.
      await tx.delete(appointments).where(eq(appointments.userId, existing.id));
      await tx.delete(users).where(eq(users.id, existing.id));
    }

    const [user] = await tx
      .insert(users)
      .values({ name: 'Dra. Demo', email: DEMO_EMAIL, password })
      .returning({ id: users.id });
    const userId = user!.id;

    const [ana, bruno, carla] = await tx
      .insert(patients)
      .values([
        { userId, name: 'Ana Souza', phone: '(11) 91234-5678', birthDate: '1988-04-12' },
        { userId, name: 'Bruno Lima', phone: '(21) 99876-5432', birthDate: '1975-11-30' },
        { userId, name: 'Carla Mendes', phone: null, birthDate: null },
      ])
      .returning({ id: patients.id });

    const [consulta, retorno, eletro, curativo] = await tx
      .insert(procedures)
      .values([
        { userId, name: 'Consulta', priceCents: 25000 },
        { userId, name: 'Retorno', priceCents: 0 },
        { userId, name: 'Eletrocardiograma', priceCents: 12000 },
        { userId, name: 'Curativo', priceCents: 8000 },
      ])
      .returning({ id: procedures.id });

    const rows = [
      { patient: ana, at: at(-14, 12), status: 'completed', items: [consulta, eletro] },
      { patient: bruno, at: at(-7, 13), status: 'completed', items: [consulta] },
      { patient: carla, at: at(-3, 17), status: 'canceled', items: [curativo] },
      { patient: ana, at: at(1, 12), status: 'scheduled', items: [retorno] },
      { patient: bruno, at: at(2, 14), status: 'scheduled', items: [consulta, curativo] },
      { patient: carla, at: at(7, 12), status: 'scheduled', items: [] },
    ] as const;

    const created = await tx
      .insert(appointments)
      .values(
        rows.map((row) => ({
          userId,
          patientId: row.patient!.id,
          scheduledAt: row.at,
          status: row.status,
          notes: row.status === 'canceled' ? 'Paciente desmarcou.' : null,
        })),
      )
      .returning({ id: appointments.id });

    const links = rows.flatMap((row, i) =>
      row.items.map((procedure) => ({
        appointmentId: created[i]!.id,
        procedureId: procedure!.id,
      })),
    );
    await tx.insert(appointmentProcedures).values(links);
  });
}
