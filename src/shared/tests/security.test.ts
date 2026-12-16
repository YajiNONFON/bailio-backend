import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { ORIGIN, assign, loggedIn, makeEnv, mkUser, reset, world, Client, type TestEnv } from '../../test/helpers.js';

let env: TestEnv, w: Awaited<ReturnType<typeof world>>;
beforeAll(() => { env = makeEnv(); });
afterAll(() => env.db.$disconnect());
beforeEach(async () => { await reset(env.db); w = await world(env); });
const UUID = '00000000-0000-4000-8000-000000000000';

/** Reconstitue la liste de TOUTES les routes depuis le code : une route ajoutée sans garde fait échouer ce test. */
function allRoutes() {
  const app = readFileSync('src/shared/app.ts', 'utf8');
  const dir = Object.fromEntries([...app.matchAll(/import \{ (create\w+Module) \} from '\.\.\/modules\/([\w-]+)\//g)].map((m) => [m[1], m[2]]));
  return [...app.matchAll(/m\('([\w-]+)', (create\w+Module)\(ctx\)\)/g)].flatMap(([, mount, fn]) => {
    const src = readFileSync(`src/modules/${dir[fn]}/${dir[fn]}.routes.ts`, 'utf8');
    return [...src.matchAll(/r\.(get|post|put|patch|delete)\('([^']*)'/g)].map(([, method, p]) => ({ method, path: `/api/${mount}${p === '/' ? '' : p}`.replace(/:\w+/g, UUID) }));
  });
}
const PUBLIC = new Set(['GET /api/auth/csrf', 'POST /api/auth/login', 'POST /api/auth/refresh', 'POST /api/auth/logout', 'POST /api/auth/forgot', 'POST /api/auth/reset', 'POST /api/auth/recover']);

describe('aucune route sans garde', () => {
  const routes = allRoutes();
  it('couvre toutes les routes du code', () => { expect(routes.length).toBeGreaterThan(60); });
  it.each(routes.filter((r) => !PUBLIC.has(`${r.method.toUpperCase()} ${r.path}`)))('$method $path exige une authentification', async ({ method, path }) => {
    const r = await (request(env.app) as unknown as Record<string, (u: string) => request.Test>)[method](path).send({});
    expect(r.status).toBe(401);
  });
  it('les seules routes publiques sont celles de l’authentification et /health', () => {
    expect(routes.filter((r) => !r.path.startsWith('/api/auth') ).length).toBeGreaterThan(50);
  });
});

describe('matrice des rôles', () => {
  it('le locataire est refusé sur les routes de gestion', async () => {
    await mkUser(env.db, { role: 'TENANT', identifier: 'loc' }); const c = await loggedIn(env, 'loc');
    for (const [m, p] of [['get', '/api/users'], ['post', '/api/users'], ['get', '/api/expenses'], ['get', '/api/audit'], ['put', '/api/settings'], ['post', '/api/assignments'], ['post', '/api/properties'], ['post', '/api/units'], ['get', '/api/reports/summary?from=2026-01-01&to=2026-12-31'], ['post', '/api/announcements'], ['post', `/api/users/${UUID}/reset-password`]] as const) {
      const r = await (c as unknown as Record<string, (u: string, b?: unknown) => request.Test>)[m](p, m === 'get' ? undefined : {});
      expect(r.status, `${m} ${p}`).toBe(403); // le rôle est contrôlé AVANT la validation du corps
    }
    expect((await c.get('/api/properties')).body.properties).toEqual([]);
  });
  it('l’agence n’accède ni aux dépenses, ni aux accès, ni au journal, ni aux paramètres, et ne crée ni maison ni unité', async () => {
    const c = await loggedIn(env, 'agence');
    for (const [m, p, b] of [['get', '/api/expenses'], ['get', '/api/audit'], ['put', '/api/settings', {}], ['post', '/api/users', {}], ['post', '/api/properties', {}], ['post', '/api/units', {}], ['post', '/api/assignments', {}], ['post', '/api/expenses', {}]] as const) {
      const r = await (c as unknown as Record<string, (u: string, b?: unknown) => request.Test>)[m](p, b);
      expect(r.status, `${m} ${p}`).toBe(403);
    }
  });
  it('le propriétaire génère un mot de passe à usage unique : l’ancien tombe, les sessions sont révoquées, changement imposé', async () => {
    const t = await mkUser(env.db, { role: 'TENANT', identifier: 'loc' }); const tc = await loggedIn(env, 'loc'); const o = await loggedIn(env, 'proprio');
    const r = await o.post(`/api/users/${t.id}/reset-password`); expect(r.status).toBe(200); expect(r.body.oneTimePassword).toHaveLength(10);
    expect((await new Client(env.app).login('loc')).status).toBe(401);
    const n = new Client(env.app), l = await n.login('loc', r.body.oneTimePassword); expect(l.body.user.mustChangePassword).toBe(true);
    expect((await n.get('/api/leases')).status).toBe(403); void tc;
    expect((await o.post(`/api/users/${w.owner.id}/reset-password`)).status).toBe(404); // le compte propriétaire n'est jamais réinitialisable par ce biais
  });
  it('l’agence ne voit que les locataires de ses maisons', async () => {
    const t1 = await mkUser(env.db, { role: 'TENANT', identifier: 'loc1' }), t2 = await mkUser(env.db, { role: 'TENANT', identifier: 'loc2' });
    await assign(env, w.property.id, w.agency.id, w.owner.id); const o = await loggedIn(env, 'proprio');
    await o.post('/api/leases', { unitId: w.unit.id, tenant: { existingId: t1.id }, startedOn: '2026-09-16', periodicity: 'MENSUELLE' });
    await o.post('/api/leases', { unitId: w.otherUnit.id, tenant: { existingId: t2.id }, startedOn: '2026-09-16', periodicity: 'MENSUELLE' });
    const a = await loggedIn(env, 'agence');
    expect((await a.get('/api/users?role=TENANT')).body.users.map((u: { identifier: string }) => u.identifier)).toEqual(['loc1']);
    expect((await a.get(`/api/reports/tenant-ledger?tenantId=${t2.id}`)).status).toBe(404);
  });
});

describe('accès à la ressource d’un autre (IDOR)', () => {
  it('un locataire ne lit ni l’unité, ni le registre, ni le bilan, ni l’incident d’un autre', async () => {
    const t1 = await mkUser(env.db, { role: 'TENANT', identifier: 'loc1' }), t2 = await mkUser(env.db, { role: 'TENANT', identifier: 'loc2' }); const o = await loggedIn(env, 'proprio');
    const l1 = (await o.post('/api/leases', { unitId: w.unit.id, tenant: { existingId: t1.id }, startedOn: '2026-09-16', periodicity: 'MENSUELLE' })).body.lease.id;
    await o.post('/api/leases', { unitId: w.unit2.id, tenant: { existingId: t2.id }, startedOn: '2026-09-16', periodicity: 'MENSUELLE' });
    const c2 = await loggedIn(env, 'loc2'); const inc = await (await loggedIn(env, 'loc1')).post('/api/incidents', { unitId: w.unit.id, category: 'Autre', description: 'Porte qui grince' });
    expect((await c2.get(`/api/units/${w.unit.id}`)).status).toBe(404); expect((await c2.get(`/api/ledger/${l1}`)).status).toBe(404);
    expect((await c2.get(`/api/reports/tenant-ledger?tenantId=${t1.id}`)).status).toBe(404); expect((await c2.get(`/api/incidents/${inc.body.incident.id}`)).status).toBe(404);
    expect((await c2.post(`/api/incidents/${inc.body.incident.id}/comments`, { text: 'intrus' })).status).toBe(404);
    expect((await c2.post('/api/incidents', { unitId: w.unit.id, category: 'Autre', description: 'Faux signalement' })).status).toBe(404);
  });
  it('les notifications sont strictement personnelles', async () => {
    const t = await mkUser(env.db, { role: 'TENANT', identifier: 'loc' }); const n = await env.db.notification.create({ data: { userId: w.owner.id, type: 't', title: 'x', body: 'y' } });
    const c = await loggedIn(env, 'loc'); expect((await c.get('/api/notifications')).body.notifications).toHaveLength(0);
    await c.post(`/api/notifications/${n.id}/read`); expect((await env.db.notification.findUnique({ where: { id: n.id } }))!.readAt).toBeNull(); void t;
  });
});

describe('durcissement HTTP', () => {
  it('envoie les en-têtes de sécurité et masque la technologie', async () => {
    const r = await request(env.app).get('/health'); expect(r.status).toBe(200);
    expect(r.headers['x-content-type-options']).toBe('nosniff'); expect(r.headers['content-security-policy']).toContain("default-src 'none'"); expect(r.headers['x-powered-by']).toBeUndefined(); expect(r.headers['x-request-id']).toBeTruthy(); expect(r.headers['x-frame-options']).toBeTruthy();
  });
  it('CORS : une origine étrangère n’obtient aucune autorisation ; l’origine du front oui, avec cookies', async () => {
    const bad = await request(env.app).get('/health').set('Origin', 'https://evil.example'); expect(bad.headers['access-control-allow-origin']).toBeUndefined();
    const ok = await request(env.app).get('/health').set('Origin', ORIGIN); expect(ok.headers['access-control-allow-origin']).toBe(ORIGIN); expect(ok.headers['access-control-allow-credentials']).toBe('true');
  });
  it('limite la taille des requêtes et rejette le JSON invalide, sans fuite technique', async () => {
    const big = await request(env.app).post('/api/auth/login').set('Origin', ORIGIN).send({ identifier: 'a'.repeat(200_000) }); expect(big.status).toBe(413);
    const bad = await request(env.app).post('/api/auth/login').set('Origin', ORIGIN).set('Content-Type', 'application/json').send('{oops'); expect(bad.status).toBe(400);
    const nf = await request(env.app).get('/api/inexistant'); expect(nf.status).toBe(404); expect(JSON.stringify(nf.body)).not.toMatch(/stack|at .*\.ts|prisma/i);
  });
  it('résiste aux tentatives d’injection SQL et de champs superflus', async () => {
    const inj = await request(env.app).post('/api/auth/login').set('Origin', ORIGIN).send({ identifier: "' OR 1=1 --", password: "' OR '1'='1" }); expect(inj.status).toBe(401); // requête paramétrée : traité comme un simple identifiant inconnu
    const o = await loggedIn(env, 'proprio');
    expect((await o.get("/api/leases?propertyId=' OR 1=1 --")).status).toBe(400); expect((await o.get("/api/units?propertyId=1;DROP TABLE \"User\"")).status).toBe(400);
    expect((await o.patch(`/api/properties/${w.property.id}`, { name: 'Ok', id: UUID, createdAt: '2020-01-01' })).status).toBe(400);
    expect(await env.db.user.count()).toBeGreaterThan(0);
  });
  it('les erreurs serveur ne divulguent rien (500 générique avec identifiant de requête)', async () => {
    const o = await loggedIn(env, 'proprio'); await env.db.$executeRawUnsafe('ALTER TABLE "Setting" RENAME TO "Setting_x"');
    try { const r = await o.get('/api/settings'); expect(r.status).toBe(500); expect(r.body.error).toMatchObject({ code: 'INTERNAL', message: 'Erreur interne' }); expect(JSON.stringify(r.body)).not.toMatch(/Setting|relation|SELECT/i); }
    finally { await env.db.$executeRawUnsafe('ALTER TABLE "Setting_x" RENAME TO "Setting"'); }
  });
});

describe('envois de fichiers', () => {
  it('ne signe rien sans configuration, réserve les logos au propriétaire et signe sans exposer le secret', async () => {
    const o = await loggedIn(env, 'proprio'); expect((await o.post('/api/uploads/sign', { folder: 'proofs' })).status).toBe(501);
    const e2 = makeEnv({ CLOUDINARY_CLOUD_NAME: 'demo', CLOUDINARY_API_KEY: 'key', CLOUDINARY_API_SECRET: 'sekret-sekret' });
    const o2 = await loggedIn(e2, 'proprio'); const r = await o2.post('/api/uploads/sign', { folder: 'proofs' });
    expect(r.status).toBe(200); expect(r.body.signature).toMatch(/^[a-f0-9]{40}$/); expect(JSON.stringify(r.body)).not.toContain('sekret');
    await mkUser(e2.db, { role: 'TENANT', identifier: 'loc' }); expect((await (await loggedIn(e2, 'loc')).post('/api/uploads/sign', { folder: 'logos' })).status).toBe(403);
    expect((await o2.post('/api/uploads/sign', { folder: '../../etc' })).status).toBe(400); await e2.db.$disconnect();
  });
});
