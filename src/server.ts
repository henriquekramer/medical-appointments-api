import { app } from './app.ts';
import { env } from './env.ts';

const server = app.listen(env.PORT, (error) => {
  if (error) throw error;
  console.log(`Servidor ouvindo na porta ${env.PORT} (${env.NODE_ENV})`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}
