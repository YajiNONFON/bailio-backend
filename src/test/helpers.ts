import request from 'supertest';
import type { Express } from 'express';
import { loadConfig } from '../shared/config.js';
import { createDb, type Db } from '../shared/db.js';
import { createLogger } from '../shared/logger.js';
import { ConsoleMail } from '../shared/mail.js';
import { createStorage } from '../shared/storage.js';
import { createApp } from '../shared/app.js';
import { hashPassword } from '../shared/crypto.js';
import type { Ctx } from '../shared/context.js';

export const PASSWORD = 'Motdepasse1';
export const ORIGIN = 'http://localhost:3000';
export interface TestEnv { ctx: Ctx; app: Express; db: Db; mail: ConsoleMail; clock: { now: Date } }

export function makeEnv(overrides: Record<string, string> = {}): TestEnv {
  const config = loadConfig({ ...process.env, ...overrides });
  const log = createLogger('silent'), db = createDb(config.DATABASE_URL), mail = new ConsoleMail(log), clock = { now: new Date('2026-11-25T10:00:00Z') };
  const ctx: Ctx = { db, config, log, mail, storage: createStorage(config), now: () => clock.now };
  return { ctx, app: createApp(ctx), db, mail, clock };
}
export async function reset(db: Db) {
  const t = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename NOT LIKE '\_prisma%'`;
  await db.$executeRawUnsafe(`TRUNCATE ${t.map((x) => `"${x.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`);
  await db.$executeRawUnsafe('ALTER SEQUENCE receipt_seq RESTART WITH 1'); // la séquence des reçus n'appartient à aucune table : on la remet à zéro explicitement
}
export async function mkUser(db: Db, d: { role: 'OWNER' | 'AGENCY' | 'TENANT'; identifier: string; name?: string; email?: string; password?: string; mustChange?: boolean }) {
  return db.user.create({ data: { role: d.role, identifier: d.identifier, name: d.name ?? d.identifier, email: d.email, passwordHash: await hashPassword(d.password ?? PASSWORD), mustChangePassword: d.mustChange ?? false, oneTimeExpiresAt: d.mustChange ? new Date('2026-12-30') : null } });
}

/** Client HTTP qui se comporte comme le front : cookies conservés, jeton CSRF et origine envoyés. */
export class Client {
  agent; csrf = '';
  constructor(public app: Express) { this.agent = request.agent(app); }
  async login(identifier: string, password = PASSWORD) { const r = await this.agent.post('/api/auth/login').set('Origin', ORIGIN).send({ identifier, password }); if (r.status === 200) this.csrf = r.body.csrfToken; return r; }
  private w = (m: 'post' | 'patch' | 'put' | 'delete', url: string, body?: unknown, headers: Record<string, string> = {}) => { const r = this.agent[m](url).set('Origin', ORIGIN).set('X-CSRF-Token', this.csrf); for (const [k, v] of Object.entries(headers)) r.set(k, v); return body === undefined ? r : r.send(body as object); };
  get = (url: string) => this.agent.get(url).set('Origin', ORIGIN);
  post = (url: string, body?: unknown, headers?: Record<string, string>) => this.w('post', url, body, headers);
  patch = (url: string, body?: unknown) => this.w('patch', url, body);
  put = (url: string, body?: unknown) => this.w('put', url, body);
}
export async function loggedIn(env: TestEnv, identifier: string, password = PASSWORD) { const c = new Client(env.app); const r = await c.login(identifier, password); if (r.status !== 200) throw new Error(`Connexion impossible pour ${identifier} (${r.status})`); return c; }

/** Jeu de données minimal : propriétaire, agence, une maison, une unité libre. */
export async function world(env: TestEnv) {
  const owner = await mkUser(env.db, { role: 'OWNER', identifier: 'proprio', name: 'Mamadou Diallo', email: 'proprio@example.com' });
  const agency = await mkUser(env.db, { role: 'AGENCY', identifier: 'agence', name: 'Agence Baobab' });
  const property = await env.db.property.create({ data: { name: 'Résidence Téranga', kind: 'Immeuble', address: 'Rue 12', city: 'Dakar' } });
  const other = await env.db.property.create({ data: { name: 'Villa Almadies', kind: 'Villa', address: 'Route', city: 'Dakar' } });
  const mkUnit = (propertyId: string, number: string, rent = 150_000) => env.db.unit.create({ data: { propertyId, number, type: 'Appartement', rent, deposit: rent, advanceMonths: 3, fees: { create: [{ label: 'Eau', amount: 5_000 }, { label: 'Électricité', amount: 12_000 }] } } });
  const unit = await mkUnit(property.id, 'B3'), unit2 = await mkUnit(property.id, 'B4'), otherUnit = await mkUnit(other.id, 'A1');
  return { owner, agency, property, other, unit, unit2, otherUnit, mkUnit };
}
export const assign = (env: TestEnv, propertyId: string, agencyId: string, by: string) => env.db.agencyAssignment.create({ data: { propertyId, agencyId, assignedById: by } });
