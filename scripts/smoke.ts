// Smoke test do deploy: health → register → login → me → paciente → procedimento → consulta.
// Uso: npm run smoke -- https://sua-api.onrender.com
// Cria um usuário descartável a cada execução.

const baseUrl = process.argv[2]?.replace(/\/+$/, '');
if (!baseUrl) {
  console.error('Uso: npm run smoke -- <url-base>');
  process.exit(1);
}

let token = '';

async function call(method: string, path: string, expected: number, body?: unknown) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (res.status !== expected) {
    throw new Error(
      `${method} ${path}: esperado ${expected}, veio ${res.status}\n${JSON.stringify(data)}`,
    );
  }
  console.log(`✓ ${method} ${path} → ${res.status}`);
  return data;
}

try {
  await call('GET', '/health', 200);

  const email = `smoke-${Date.now()}@example.com`;
  const password = 'smoke-test-123';
  await call('POST', '/auth/register', 201, { name: 'Smoke Test', email, password });
  ({ token } = await call('POST', '/auth/login', 200, { email, password }));
  await call('GET', '/users/me', 200);

  const { patient } = await call('POST', '/patients', 201, { name: 'Paciente Smoke' });
  const { procedure } = await call('POST', '/procedures', 201, {
    name: 'Consulta',
    priceCents: 15000,
  });

  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  const { appointment } = await call('POST', '/appointments', 201, {
    patientId: patient.id,
    scheduledAt: tomorrow,
    procedureIds: [procedure.id],
  });

  const detail = await call('GET', `/appointments/${appointment.id}`, 200);
  if (detail.appointment.totalCents !== 15000) {
    throw new Error(`totalCents esperado 15000, veio ${detail.appointment.totalCents}`);
  }

  console.log('\nSmoke test OK.');
} catch (err) {
  console.error(`\n✗ ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
}
