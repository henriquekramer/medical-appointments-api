import { afterAll, beforeEach } from 'vitest';
import { pool } from '../src/db/index.ts';
import { env } from '../src/env.ts';
import { assertTestDatabase } from './db-guard.ts';

assertTestDatabase(env.DATABASE_URL, env.NODE_ENV);

beforeEach(async () => {
  const { rows } = await pool.query<{ tablename: string }>(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public'",
  );
  if (rows.length === 0) return;
  const tables = rows.map((r) => `"public"."${r.tablename}"`).join(', ');
  await pool.query(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
});

afterAll(async () => {
  await pool.end();
});
