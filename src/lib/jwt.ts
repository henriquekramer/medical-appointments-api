import { errors, jwtVerify, SignJWT } from 'jose';
import { env } from '../env.ts';

const ALG = 'HS256';
const secret = new TextEncoder().encode(env.JWT_SECRET);

export function signToken(userId: number): Promise<string> {
  return new SignJWT()
    .setProtectedHeader({ alg: ALG })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime(env.JWT_EXPIRES_IN)
    .sign(secret);
}

/** Id do usuário do token, ou `undefined` se o token for inválido, expirado ou sem `sub` numérico. */
export async function verifyToken(token: string): Promise<number | undefined> {
  try {
    const { payload } = await jwtVerify(token, secret, {
      algorithms: [ALG],
      requiredClaims: ['sub', 'exp'],
    });
    return payload.sub && /^[1-9]\d*$/.test(payload.sub) ? Number(payload.sub) : undefined;
  } catch (err) {
    if (err instanceof errors.JOSEError) return undefined;
    throw err;
  }
}
