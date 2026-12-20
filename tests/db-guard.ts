/** Impede que os testes (que truncam tabelas) rodem fora do banco de teste. */
export function assertTestDatabase(databaseUrl: string, nodeEnv: string): void {
  if (nodeEnv !== 'test') {
    throw new Error(`Testes exigem NODE_ENV=test (atual: ${nodeEnv}).`);
  }
  const dbName = new URL(databaseUrl).pathname.slice(1);
  if (!dbName.includes('test')) {
    throw new Error(`Banco "${dbName}" não parece de teste: o nome precisa conter "test".`);
  }
}
