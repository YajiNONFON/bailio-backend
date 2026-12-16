import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Client, ORIGIN, PASSWORD, loggedIn, makeEnv, mkUser, reset, type TestEnv } from '../../../test/helpers.js';

let env: TestEnv;
beforeAll(() => { env = makeEnv(); });
beforeEach(async () => { await reset(env.db); env.clock.now = new Date('2026-11-25T10:00:00Z'); env.mail.sent.length = 0; });
afterAll(() => env.db.$disconnect());
const cookies = (r: request.Response) => (r.headers['set-cookie'] as unknown as string[]) ?? [];
// Rafraîchissement comme le fait le front : cookie rt + jeton CSRF (cookie et en-tête).
const refresh = (rt: string, csrf: string) => request(env.app).post('/api/auth/refresh').set('Origin', ORIGIN).set('Cookie', `${rt}; csrf=${csrf}`).set('X-CSRF-Token', csrf);

describe('connexion', () => {
  it('pose des cookies httpOnly + SameSite=Strict et ne renvoie jamais de hash', async () => {
    await mkUser(env.db, { role: 'OWNER', identifier: 'proprio' });
    const r = await new Client(env.app).login('proprio');
    expect(r.status).toBe(200);
    const at = cookies(r).find((c) => c.startsWith('at='))!, rt = cookies(r).find((c) => c.startsWith('rt='))!, csrf = cookies(r).find((c) => c.startsWith('csrf='))!;
    expect(at).toMatch(/HttpOnly/); expect(at).toMatch(/SameSite=Strict/); expect(rt).toMatch(/HttpOnly/); expect(rt).toMatch(/Path=\/api\/auth/); expect(csrf).not.toMatch(/HttpOnly/);
    expect(JSON.stringify(r.body)).not.toMatch(/passwordHash|argon2/);
    expect(r.body.user).toMatchObject({ role: 'OWNER', identifier: 'proprio' });
  });
  it('répond de la même façon pour un mauvais mot de passe et un identifiant inconnu', async () => {
    await mkUser(env.db, { role: 'OWNER', identifier: 'proprio' });
    const a = await new Client(env.app).login('proprio', 'FauxMotDePasse1'), b = await new Client(env.app).login('inconnu', 'FauxMotDePasse1');
    expect(a.status).toBe(401); expect(b.status).toBe(401); expect(a.body.error.message).toBe(b.body.error.message);
  });
  it('verrouille le compte après 5 échecs, même avec le bon mot de passe, puis le déverrouille à l’échéance', async () => {
    const u = await mkUser(env.db, { role: 'OWNER', identifier: 'proprio' });
    for (let i = 0; i < 5; i++) expect((await new Client(env.app).login('proprio', 'Faux1234567')).status).toBe(401);
    expect((await new Client(env.app).login('proprio')).status).toBe(401);
    env.clock.now = new Date('2026-11-25T10:20:00Z');
    expect((await new Client(env.app).login('proprio')).status).toBe(200);
    expect((await env.db.user.findUnique({ where: { id: u.id } }))!.failedAttempts).toBe(0);
  });
  it('refuse un compte désactivé', async () => {
    const u = await mkUser(env.db, { role: 'TENANT', identifier: 'loc' }); await env.db.user.update({ where: { id: u.id }, data: { active: false } });
    expect((await new Client(env.app).login('loc')).status).toBe(401);
  });
  it('journalise les échecs sans jamais stocker le mot de passe', async () => {
    await mkUser(env.db, { role: 'OWNER', identifier: 'proprio' }); await new Client(env.app).login('proprio', 'SecretTapé123');
    const logs = await env.db.auditLog.findMany(); expect(logs.some((l) => l.action === 'login' && l.result === 'ECHEC')).toBe(true);
    expect(JSON.stringify(logs)).not.toContain('SecretTapé123');
  });
  it('rejette les entrées invalides et les champs inconnus', async () => {
    expect((await request(env.app).post('/api/auth/login').set('Origin', ORIGIN).send({ identifier: 'a' })).status).toBe(400);
    expect((await request(env.app).post('/api/auth/login').set('Origin', ORIGIN).send({ identifier: 'proprio', password: 'x', admin: true })).status).toBe(400);
  });
});

describe('session et jetons', () => {
  it('/me exige un cookie valide', async () => {
    expect((await request(env.app).get('/api/auth/me')).status).toBe(401);
    expect((await request(env.app).get('/api/auth/me').set('Cookie', 'at=jeton.falsifie.xxx')).status).toBe(401);
    await mkUser(env.db, { role: 'OWNER', identifier: 'proprio' });
    expect((await (await loggedIn(env, 'proprio')).get('/api/auth/me')).body.user.identifier).toBe('proprio');
  });
  it('un jeton valide d’un utilisateur désactivé est refusé aussitôt', async () => {
    const u = await mkUser(env.db, { role: 'AGENCY', identifier: 'agence' }); const c = await loggedIn(env, 'agence');
    await env.db.user.update({ where: { id: u.id }, data: { active: false } });
    expect((await c.get('/api/auth/me')).status).toBe(401);
  });
  it('fait tourner le jeton de rafraîchissement et détecte sa réutilisation (famille révoquée)', async () => {
    await mkUser(env.db, { role: 'OWNER', identifier: 'proprio' });
    const c = new Client(env.app), l = await c.login('proprio'), rt1 = cookies(l).find((x) => x.startsWith('rt='))!.split(';')[0];
    const r2 = await refresh(rt1, c.csrf);
    expect(r2.status).toBe(200); const rt2 = cookies(r2).find((x) => x.startsWith('rt='))!.split(';')[0]; expect(rt2).not.toBe(rt1);
    expect((await refresh(rt1, c.csrf)).status).toBe(401);
    expect((await refresh(rt2, c.csrf)).status).toBe(401);
    expect((await env.db.auditLog.findMany()).some((a) => a.action === 'refresh_reuse_detected')).toBe(true);
  });
  it('la déconnexion révoque la session', async () => {
    await mkUser(env.db, { role: 'OWNER', identifier: 'proprio' });
    const c = new Client(env.app), l = await c.login('proprio'), rt = cookies(l).find((x) => x.startsWith('rt='))!.split(';')[0];
    expect((await c.post('/api/auth/logout')).status).toBe(204);
    expect((await refresh(rt, c.csrf)).status).toBe(401);
  });
  it('le rafraîchissement exige aussi le jeton CSRF', async () => {
    await mkUser(env.db, { role: 'OWNER', identifier: 'proprio' });
    const l = await new Client(env.app).login('proprio'), rt = cookies(l).find((x) => x.startsWith('rt='))!.split(';')[0];
    expect((await request(env.app).post('/api/auth/refresh').set('Origin', ORIGIN).set('Cookie', rt)).status).toBe(403);
  });
});

describe('protection CSRF et origine', () => {
  it('refuse une écriture authentifiée sans jeton CSRF ou avec un mauvais jeton', async () => {
    await mkUser(env.db, { role: 'OWNER', identifier: 'proprio' }); const c = await loggedIn(env, 'proprio');
    expect((await c.agent.post('/api/expenses/xx/cancel').set('Origin', ORIGIN).send({ reason: 'test test' })).status).toBe(403);
    expect((await c.agent.post('/api/expenses/xx/cancel').set('Origin', ORIGIN).set('X-CSRF-Token', 'faux').send({ reason: 'test test' })).status).toBe(403);
  });
  it('refuse une origine non autorisée, même pour la connexion', async () => {
    await mkUser(env.db, { role: 'OWNER', identifier: 'proprio' });
    expect((await request(env.app).post('/api/auth/login').set('Origin', 'https://evil.example').send({ identifier: 'proprio', password: PASSWORD })).status).toBe(403);
  });
});

describe('première connexion (mot de passe à usage unique)', () => {
  it('bloque tout sauf le changement de mot de passe, puis libère l’accès', async () => {
    await mkUser(env.db, { role: 'TENANT', identifier: 'loc', password: 'Temp-4821', mustChange: true });
    const c = await loggedIn(env, 'loc', 'Temp-4821');
    expect((await c.get('/api/leases')).status).toBe(403);
    expect((await c.get('/api/auth/me')).status).toBe(200);
    expect((await c.post('/api/auth/change-password', { currentPassword: 'Temp-4821', newPassword: 'court' })).status).toBe(400);
    expect((await c.post('/api/auth/change-password', { currentPassword: 'Faux-1234', newPassword: 'NouveauSecret9' })).status).toBe(401);
    const ok = await c.post('/api/auth/change-password', { currentPassword: 'Temp-4821', newPassword: 'NouveauSecret9' }); expect(ok.status).toBe(200); c.csrf = ok.body.csrfToken;
    expect((await c.get('/api/leases')).status).toBe(200);
    expect((await new Client(env.app).login('loc', 'Temp-4821')).status).toBe(401);
  });
  it('refuse un mot de passe temporaire expiré', async () => {
    await mkUser(env.db, { role: 'TENANT', identifier: 'loc', password: 'Temp-4821', mustChange: true });
    env.clock.now = new Date('2027-02-01T00:00:00Z');
    expect((await new Client(env.app).login('loc', 'Temp-4821')).status).toBe(401);
  });
  it('un changement de mot de passe déconnecte les autres appareils', async () => {
    await mkUser(env.db, { role: 'OWNER', identifier: 'proprio', email: 'p@example.com' });
    const a = new Client(env.app), la = await a.login('proprio'), rtA = cookies(la).find((x) => x.startsWith('rt='))!.split(';')[0];
    const b = await loggedIn(env, 'proprio');
    expect((await b.post('/api/auth/change-password', { currentPassword: PASSWORD, newPassword: 'AutreSecret22' })).status).toBe(200);
    expect((await refresh(rtA, a.csrf)).status).toBe(401);
    expect(env.mail.sent.some((m) => m.subject.includes('modifié'))).toBe(true);
  });
});

describe('mot de passe oublié (propriétaire)', () => {
  it('répond 204 que l’adresse existe ou non, et n’envoie un lien que si elle existe', async () => {
    await mkUser(env.db, { role: 'OWNER', identifier: 'proprio', email: 'p@example.com' });
    expect((await request(env.app).post('/api/auth/forgot').set('Origin', ORIGIN).send({ email: 'inconnu@example.com' })).status).toBe(204); expect(env.mail.sent).toHaveLength(0);
    expect((await request(env.app).post('/api/auth/forgot').set('Origin', ORIGIN).send({ email: 'p@example.com' })).status).toBe(204); expect(env.mail.sent).toHaveLength(1);
  });
  it('le lien est à usage unique, expire en 30 minutes et déconnecte les sessions', async () => {
    await mkUser(env.db, { role: 'OWNER', identifier: 'proprio', email: 'p@example.com' });
    const c = await loggedIn(env, 'proprio');
    await request(env.app).post('/api/auth/forgot').set('Origin', ORIGIN).send({ email: 'p@example.com' });
    const token = env.mail.sent[0].text.match(/token=([\w-]+)/)![1];
    expect((await request(env.app).post('/api/auth/reset').set('Origin', ORIGIN).send({ token, newPassword: 'faible' })).status).toBe(400);
    expect((await request(env.app).post('/api/auth/reset').set('Origin', ORIGIN).send({ token, newPassword: 'Reinitialise7' })).status).toBe(204);
    expect((await request(env.app).post('/api/auth/reset').set('Origin', ORIGIN).send({ token, newPassword: 'Reinitialise8' })).status).toBe(400);
    expect((await c.get('/api/auth/me')).status).toBe(200); // jeton d'accès court déjà émis ; le rafraîchissement, lui, est révoqué
    expect((await new Client(env.app).login('proprio', 'Reinitialise7')).status).toBe(200);
  });
  it('un lien expiré est refusé', async () => {
    await mkUser(env.db, { role: 'OWNER', identifier: 'proprio', email: 'p@example.com' });
    await request(env.app).post('/api/auth/forgot').set('Origin', ORIGIN).send({ email: 'p@example.com' });
    const token = env.mail.sent[0].text.match(/token=([\w-]+)/)![1];
    env.clock.now = new Date('2026-11-25T10:31:00Z');
    expect((await request(env.app).post('/api/auth/reset').set('Origin', ORIGIN).send({ token, newPassword: 'Reinitialise7' })).status).toBe(400);
  });
  it('ne fonctionne pas pour une agence ou un locataire (le propriétaire génère leur mot de passe)', async () => {
    await mkUser(env.db, { role: 'AGENCY', identifier: 'agence', email: 'a@example.com' });
    await request(env.app).post('/api/auth/forgot').set('Origin', ORIGIN).send({ email: 'a@example.com' }); expect(env.mail.sent).toHaveLength(0);
  });
});

describe('codes de secours (propriétaire)', () => {
  it('permettent de se reconnecter sans e-mail, une seule fois par code', async () => {
    await mkUser(env.db, { role: 'OWNER', identifier: 'proprio' }); const c = await loggedIn(env, 'proprio');
    expect((await c.post('/api/auth/backup-codes', { password: 'Faux123456' })).status).toBe(401);
    const { codes } = (await c.post('/api/auth/backup-codes', { password: PASSWORD })).body as { codes: string[] }; expect(codes).toHaveLength(8);
    expect((await env.db.recoveryCode.findMany()).every((r) => !codes.includes(r.codeHash))).toBe(true); // stockés hachés
    expect((await request(env.app).post('/api/auth/recover').set('Origin', ORIGIN).send({ identifier: 'proprio', code: codes[0], newPassword: 'Recupere12345' })).status).toBe(204);
    expect((await request(env.app).post('/api/auth/recover').set('Origin', ORIGIN).send({ identifier: 'proprio', code: codes[0], newPassword: 'Recupere99999' })).status).toBe(400);
    expect((await new Client(env.app).login('proprio', 'Recupere12345')).status).toBe(200);
  });
  it('sont réservés au propriétaire', async () => {
    await mkUser(env.db, { role: 'AGENCY', identifier: 'agence' });
    expect((await (await loggedIn(env, 'agence')).post('/api/auth/backup-codes', { password: PASSWORD })).status).toBe(403);
  });
});
