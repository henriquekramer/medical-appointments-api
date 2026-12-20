import { assertTestDatabase } from './db-guard.ts';

export default async function setup(): Promise<void> {
  // Importa depois do env carregado; a trava roda antes de qualquer conexão útil.
  const { env } = await import('../src/env.ts');
  assertTestDatabase(env.DATABASE_URL, env.NODE_ENV);

  const { db, pool } = await import('../src/db/index.ts');
  const { runMigrations } = await import('../src/db/migrator.ts');
  try {
    await runMigrations(db);
  } finally {
    await pool.end();
  }
}
