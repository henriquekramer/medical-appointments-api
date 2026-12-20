import { count, eq } from 'drizzle-orm';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app } from '../src/app.ts';
import { db } from '../src/db/index.ts';
import { appointments, patients, procedures, users } from '../src/db/schema.ts';
import { DEMO_EMAIL, DEMO_PASSWORD, seed } from '../src/db/seeder.ts';
import { createPatient, createUser } from './helpers.ts';

async function loginAsDemo() {
  const res = await request(app)
    .post('/auth/login')
    .send({ email: DEMO_EMAIL, password: DEMO_PASSWORD });
  expect(res.status).toBe(200);
  return `Bearer ${res.body.token as string}`;
}

async function countRows() {
  const [u] = await db.select({ n: count() }).from(users);
  const [p] = await db.select({ n: count() }).from(patients);
  const [pr] = await db.select({ n: count() }).from(procedures);
  const [a] = await db.select({ n: count() }).from(appointments);
  return { users: u!.n, patients: p!.n, procedures: pr!.n, appointments: a!.n };
}

describe('seed', () => {
  it('cria o usuário demo, que consegue logar e ver a agenda com dados de exemplo', async () => {
    await seed(db);

    const auth = await loginAsDemo();

    const patientsRes = await request(app).get('/patients').set('Authorization', auth);
    expect(patientsRes.body.patients.length).toBeGreaterThan(0);

    const proceduresRes = await request(app).get('/procedures').set('Authorization', auth);
    expect(proceduresRes.body.procedures.length).toBeGreaterThan(0);

    const list = await request(app).get('/appointments').set('Authorization', auth);
    expect(list.status).toBe(200);
    const statuses = new Set(list.body.appointments.map((a: { status: string }) => a.status));
    expect(statuses).toEqual(new Set(['scheduled', 'completed', 'canceled']));
    expect(list.body.appointments.some((a: { totalCents: number }) => a.totalCents > 0)).toBe(true);

    // Há consultas futuras e passadas.
    const now = Date.now();
    const times = list.body.appointments.map((a: { scheduledAt: string }) =>
      new Date(a.scheduledAt).getTime(),
    );
    expect(times.some((t: number) => t > now)).toBe(true);
    expect(times.some((t: number) => t < now)).toBe(true);
  });

  it('é idempotente: rodar de novo recria os dados do demo sem duplicar', async () => {
    await seed(db);
    const first = await countRows();

    await seed(db);
    expect(await countRows()).toEqual(first);

    await loginAsDemo();
  });

  it('não mexe em dados de outros usuários', async () => {
    const other = await createUser('Outro Profissional');
    const patientId = await createPatient(other.id, 'Paciente Alheio');

    await seed(db);
    await seed(db);

    const [row] = await db.select().from(patients).where(eq(patients.id, patientId));
    expect(row?.userId).toBe(other.id);
  });
});
