import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';

/** Recrée la base de test et applique les migrations SQL dans l'ordre (comme `prisma migrate deploy`). */
export default async function setup() {
  const url = new URL(process.env.TEST_DATABASE_URL ?? 'postgresql://app:app@localhost:5432/immo_test');
  const dbName = url.pathname.slice(1);
  const admin = new pg.Client({ connectionString: `${url.protocol}//${url.username}:${url.password}@${url.host}/postgres` });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS "${dbName}" WITH (FORCE)`);
  await admin.query(`CREATE DATABASE "${dbName}"`);
  await admin.end();
  const c = new pg.Client({ connectionString: url.toString() });
  await c.connect();
  const dir = join(process.cwd(), 'prisma/migrations');
  for (const m of readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) await c.query(readFileSync(join(dir, m, 'migration.sql'), 'utf8'));
  await c.end();
}
