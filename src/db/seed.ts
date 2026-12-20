import { env } from '../env.ts';
import { db, pool } from './index.ts';
import { DEMO_EMAIL, DEMO_PASSWORD, seed } from './seeder.ts';

if (env.NODE_ENV === 'production') {
  console.error('db:seed é só para desenvolvimento: recusado com NODE_ENV=production.');
  process.exit(1);
}

try {
  await seed(db);
  console.log(`Seed aplicado. Login: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
} finally {
  await pool.end();
}
