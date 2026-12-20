import { db, pool } from './index.ts';
import { runMigrations } from './migrator.ts';

try {
  await runMigrations(db);
  console.log('Migrations aplicadas.');
} finally {
  await pool.end();
}
