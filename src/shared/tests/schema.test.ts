import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { makeEnv, type TestEnv } from '../../test/helpers.js';

let env: TestEnv;
beforeAll(() => { env = makeEnv(); });
afterAll(() => env.db.$disconnect());

/** Garde-fou : le SQL des migrations doit rester fidèle à prisma/schema.prisma (tables, colonnes, nullabilité). */
describe('cohérence schéma Prisma ↔ base migrée', () => {
  const src = readFileSync('prisma/schema.prisma', 'utf8');
  const models = [...src.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].map(([, name, body]) => ({
    name,
    fields: body.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('@@') && !l.startsWith('//')).map((l) => l.match(/^(\w+)\s+(\w+)(\?|\[\])?/)!).filter(Boolean).map(([, f, t, m]) => ({ f, t, optional: m === '?', list: m === '[]' })),
  }));
  const enums = new Set([...src.matchAll(/^enum (\w+)/gm)].map((m) => m[1]));
  const modelNames = new Set(models.map((m) => m.name));
  const SCALAR = new Set(['String', 'Int', 'Boolean', 'DateTime', 'Json', ...enums]);
  it.each(models.map((m) => [m.name, m] as const))('table %s', async (_n, m) => {
    const cols = await env.db.$queryRaw<{ column_name: string; is_nullable: string }[]>`SELECT column_name, is_nullable FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ${m.name}`;
    expect(cols.length, `table ${m.name} absente`).toBeGreaterThan(0);
    for (const f of m.fields.filter((x) => SCALAR.has(x.t) && !x.list && !modelNames.has(x.t))) {
      const c = cols.find((x) => x.column_name === f.f);
      expect(c, `colonne ${m.name}.${f.f} absente`).toBeTruthy();
      expect(c!.is_nullable === 'YES', `nullabilité de ${m.name}.${f.f}`).toBe(f.optional);
    }
  });
  it('les énumérations existent', async () => {
    const e = (await env.db.$queryRaw<{ typname: string }[]>`SELECT typname FROM pg_type WHERE typtype = 'e'`).map((x) => x.typname);
    for (const n of enums) expect(e).toContain(n);
  });
  it('les contraintes d’intégrité non exprimables en Prisma sont présentes', async () => {
    const idx = (await env.db.$queryRaw<{ indexname: string }[]>`SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`).map((x) => x.indexname);
    expect(idx).toContain('Lease_one_open_per_unit'); expect(idx).toContain('AgencyAssignment_one_active_per_property');
    const trg = (await env.db.$queryRaw<{ tgname: string }[]>`SELECT tgname FROM pg_trigger WHERE NOT tgisinternal`).map((x) => x.tgname);
    for (const t of ['ledger_append_only', 'allocation_append_only', 'audit_append_only', 'incident_comment_append_only']) expect(trg).toContain(t);
  });
});
