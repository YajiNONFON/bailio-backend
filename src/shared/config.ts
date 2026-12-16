import { z } from 'zod';

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().url(),
  // TLS vers la base : 'verify' (défaut hors local), 'no-verify' (démo : chiffré mais certificat non vérifié), 'off'.
  DATABASE_SSL: z.enum(['verify', 'no-verify', 'off']).optional(),
  DATABASE_CA_FILE: z.string().optional(),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET doit contenir au moins 32 caractères'),
  ACCESS_TTL_MIN: z.coerce.number().int().min(1).default(15),
  REFRESH_TTL_DAYS: z.coerce.number().int().min(1).default(7),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  APP_URL: z.string().url().default('http://localhost:3000'),
  COOKIE_SECURE: bool.optional(),
  COOKIE_DOMAIN: z.string().optional(),
  TRUST_PROXY: z.coerce.number().int().default(0),
  RATE_LIMIT_ENABLED: bool.default(true),
  LOCKOUT_THRESHOLD: z.coerce.number().int().default(5),
  LOCKOUT_MINUTES: z.coerce.number().int().default(15),
  ONE_TIME_PASSWORD_HOURS: z.coerce.number().int().default(72),
  RESET_TOKEN_MINUTES: z.coerce.number().int().default(30),
  MAIL_PROVIDER: z.enum(['console', 'resend']).default('console'),
  MAIL_FROM: z.string().default('Immo Gestion <no-reply@example.com>'),
  RESEND_API_KEY: z.string().optional(),
  CLOUDINARY_CLOUD_NAME: z.string().optional(),
  CLOUDINARY_API_KEY: z.string().optional(),
  CLOUDINARY_API_SECRET: z.string().optional(),
  LOG_LEVEL: z.string().default('info'),
});
export type Config = ReturnType<typeof loadConfig>;
export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const p = schema.safeParse(env);
  if (!p.success) throw new Error(`Configuration invalide : ${p.error.issues.map((i) => `${i.path.join('.')} (${i.message})`).join(', ')}`);
  const c = p.data;
  return { ...c, corsOrigins: c.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean), cookieSecure: c.COOKIE_SECURE ?? c.NODE_ENV === 'production', isProd: c.NODE_ENV === 'production' };
}
