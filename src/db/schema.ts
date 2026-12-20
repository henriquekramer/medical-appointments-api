import { relations, sql } from 'drizzle-orm';
import {
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  password: text('password').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const patients = pgTable(
  'patients',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    phone: text('phone'),
    birthDate: date('birth_date', { mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('patients_user_id_idx').on(table.userId)],
);

export const procedures = pgTable(
  'procedures',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    priceCents: integer('price_cents').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  // Nome único por usuário; começa por user_id, então também atende ao filtro de isolamento.
  (table) => [uniqueIndex('procedures_user_id_name_idx').on(table.userId, table.name)],
);

export const appointmentStatus = pgEnum('appointment_status', [
  'scheduled',
  'completed',
  'canceled',
]);

export const appointments = pgTable(
  'appointments',
  {
    id: integer('id').primaryKey().generatedAlwaysAsIdentity(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    // restrict: paciente com consultas não pode ser apagado (409).
    patientId: integer('patient_id')
      .notNull()
      .references(() => patients.id, { onDelete: 'restrict' }),
    scheduledAt: timestamp('scheduled_at', { withTimezone: true }).notNull(),
    status: appointmentStatus('status').notNull().default('scheduled'),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    // Conflito de horário garantido pelo banco; consulta cancelada libera o horário.
    // Começa por user_id, então também atende ao filtro de isolamento.
    uniqueIndex('appointments_user_id_scheduled_at_idx')
      .on(table.userId, table.scheduledAt)
      .where(sql`${table.status} <> 'canceled'`),
    // Listagem por período: o índice parcial acima não cobre consultas canceladas.
    index('appointments_user_id_scheduled_at_list_idx').on(table.userId, table.scheduledAt),
    index('appointments_patient_id_idx').on(table.patientId),
  ],
);

export const appointmentProcedures = pgTable(
  'appointment_procedures',
  {
    // cascade: apagar a consulta remove os vínculos.
    appointmentId: integer('appointment_id')
      .notNull()
      .references(() => appointments.id, { onDelete: 'cascade' }),
    // restrict: procedimento usado em consulta não pode ser apagado (preserva o histórico).
    procedureId: integer('procedure_id')
      .notNull()
      .references(() => procedures.id, { onDelete: 'restrict' }),
  },
  (table) => [
    primaryKey({ columns: [table.appointmentId, table.procedureId] }),
    index('appointment_procedures_procedure_id_idx').on(table.procedureId),
  ],
);

export const appointmentsRelations = relations(appointments, ({ one, many }) => ({
  patient: one(patients, { fields: [appointments.patientId], references: [patients.id] }),
  appointmentProcedures: many(appointmentProcedures),
}));

export const appointmentProceduresRelations = relations(appointmentProcedures, ({ one }) => ({
  appointment: one(appointments, {
    fields: [appointmentProcedures.appointmentId],
    references: [appointments.id],
  }),
  procedure: one(procedures, {
    fields: [appointmentProcedures.procedureId],
    references: [procedures.id],
  }),
}));
