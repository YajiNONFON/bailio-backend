import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';

const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1, algorithm: 2 as const }; // argon2id, recommandations OWASP
export const hashPassword = (p: string) => hash(p, ARGON);
export const verifyPassword = (h: string, p: string) => verify(h, p).catch(() => false);
export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
export const safeEqual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const oneTimePassword = () => Array.from({ length: 10 }, () => ALPHA[randomInt(ALPHA.length)]).join('');
export const backupCodes = (n = 8) => Array.from({ length: n }, () => `${randomToken(4).slice(0, 5).toUpperCase()}-${randomToken(4).slice(0, 5).toUpperCase()}`.replace(/[^A-Z0-9-]/g, 'X'));
// Hash factice : vérifié quand l'identifiant n'existe pas, pour égaliser le temps de réponse.
export const DUMMY_HASH = '$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzb21lc2FsdA$Hw4mR8zLrEFAQ3m5QvGxZ0yqV8K5y1VQe2nRwWv1o8A';
export const passwordPolicy = (p: string) => p.length >= 8 && p.length <= 128 && /[A-Za-z]/.test(p) && /\d/.test(p);
