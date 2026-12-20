export const PG_UNIQUE_VIOLATION = '23505';
export const PG_FOREIGN_KEY_VIOLATION = '23503';

/** Código SQLSTATE do Postgres, inclusive quando o Drizzle embrulha o erro do pg em `cause`. */
export function pgErrorCode(err: unknown): string | undefined {
  for (let current = err; current instanceof Error; current = current.cause) {
    if (
      'code' in current &&
      typeof current.code === 'string' &&
      /^[0-9A-Z]{5}$/.test(current.code)
    ) {
      return current.code;
    }
  }
  return undefined;
}
