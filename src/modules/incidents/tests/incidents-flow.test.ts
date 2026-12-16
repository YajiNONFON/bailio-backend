import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assign, loggedIn, makeEnv, mkUser, reset, world, Client, type TestEnv } from '../../../test/helpers.js';

let env: TestEnv, w: Awaited<ReturnType<typeof world>>, owner: Client, tenant: Client, tenantId: string;
beforeAll(() => { env = makeEnv(); });
afterAll(() => env.db.$disconnect());
beforeEach(async () => {
  await reset(env.db); w = await world(env); owner = await loggedIn(env, 'proprio');
  tenantId = (await mkUser(env.db, { role: 'TENANT', identifier: 'awa', name: 'Awa Sow' })).id;
  await owner.post('/api/leases', { unitId: w.unit.id, tenant: { existingId: tenantId }, startedOn: '2026-09-16', periodicity: 'MENSUELLE' }); tenant = await loggedIn(env, 'awa');
});
describe('incidents', () => {
  it('le locataire signale, le propriétaire est notifié, chacun commente ; les commentaires sont figés', async () => {
    const r = await tenant.post('/api/incidents', { unitId: w.unit.id, category: 'Plomberie', description: 'Fuite sous l’évier', urgency: 'URGENTE' }); expect(r.status).toBe(201);
    const id = r.body.incident.id; expect((await env.db.notification.findMany({ where: { type: 'incident' } })).map((n) => n.userId)).toContain(w.owner.id);
    await owner.post(`/api/incidents/${id}/comments`, { text: 'Plombier prévenu' }); await tenant.post(`/api/incidents/${id}/comments`, { text: 'Merci' });
    const d = await tenant.get(`/api/incidents/${id}`); expect(d.body.comments.map((c: { text: string; author: { role: string } }) => [c.text, c.author.role])).toEqual([['Plombier prévenu', 'OWNER'], ['Merci', 'TENANT']]);
    await expect(env.db.$executeRawUnsafe(`UPDATE "IncidentComment" SET text = 'falsifié'`)).rejects.toThrow(/ajout seul/);
  });
  it('seuls les gestionnaires changent le statut ; le locataire est prévenu', async () => {
    const id = (await tenant.post('/api/incidents', { unitId: w.unit.id, category: 'Autre', description: 'Porte qui grince' })).body.incident.id;
    expect((await tenant.patch(`/api/incidents/${id}/status`, { status: 'RESOLU' })).status).toBe(403);
    expect((await owner.patch(`/api/incidents/${id}/status`, { status: 'EN_COURS' })).body.incident.status).toBe('EN_COURS');
    expect((await env.db.notification.findMany({ where: { userId: tenantId, type: 'incident' } })).length).toBe(1);
  });
  it('un locataire ne signale que sur son logement ; l’agence selon son périmètre', async () => {
    expect((await tenant.post('/api/incidents', { unitId: w.unit2.id, category: 'Autre', description: 'Pas mon unité' })).status).toBe(404);
    const id = (await tenant.post('/api/incidents', { unitId: w.unit.id, category: 'Autre', description: 'Porte qui grince' })).body.incident.id; const a = await loggedIn(env, 'agence');
    expect((await a.get(`/api/incidents/${id}`)).status).toBe(404); expect((await a.get('/api/incidents')).body.incidents).toHaveLength(0);
    await assign(env, w.property.id, w.agency.id, w.owner.id); expect((await a.get('/api/incidents')).body.incidents).toHaveLength(1);
  });
  it('valide les entrées (description trop courte, urgence inconnue, champ superflu)', async () => {
    expect((await tenant.post('/api/incidents', { unitId: w.unit.id, category: 'Autre', description: 'x' })).status).toBe(400);
    expect((await tenant.post('/api/incidents', { unitId: w.unit.id, category: 'Autre', description: 'Description valide', urgency: 'MAX' })).status).toBe(400);
    expect((await tenant.post('/api/incidents', { unitId: w.unit.id, category: 'Autre', description: 'Description valide', status: 'RESOLU' })).status).toBe(400);
  });
});
describe('annonces', () => {
  it('une annonce notifie les locataires de la maison, et eux seuls la voient', async () => {
    const other = await mkUser(env.db, { role: 'TENANT', identifier: 'autre' });
    await owner.post('/api/leases', { unitId: w.otherUnit.id, tenant: { existingId: other.id }, startedOn: '2026-09-16', periodicity: 'MENSUELLE' });
    const r = await owner.post('/api/announcements', { propertyId: w.property.id, title: 'Coupure d’eau', text: 'Jeudi de 9 h à 14 h' }); expect(r.status).toBe(201);
    expect((await tenant.get('/api/announcements')).body.announcements).toHaveLength(1); expect((await (await loggedIn(env, 'autre')).get('/api/announcements')).body.announcements).toHaveLength(0);
    expect((await env.db.notification.findMany({ where: { type: 'announcement' } })).map((n) => n.userId)).toEqual([tenantId]);
    expect((await tenant.post('/api/announcements', { propertyId: w.property.id, title: 'Faux', text: 'Faux message' })).status).toBe(403);
  });
});
describe('dépenses', () => {
  it('réservées au propriétaire ; l’annulation garde la trace et se fait une seule fois', async () => {
    const r = await owner.post('/api/expenses', { propertyId: w.property.id, unitId: w.unit.id, category: 'Plomberie', description: 'Siphon', amount: 45_000, spentOn: '2026-11-12' }); expect(r.status).toBe(201);
    expect((await tenant.get('/api/expenses')).status).toBe(403);
    const c = await owner.post(`/api/expenses/${r.body.expense.id}/cancel`, { reason: 'Saisie en double' }); expect(c.body.expense).toMatchObject({ status: 'CANCELLED', cancelReason: 'Saisie en double' });
    expect((await owner.post(`/api/expenses/${r.body.expense.id}/cancel`, { reason: 'Encore une fois' })).status).toBe(409); expect(await env.db.expense.count()).toBe(1);
  });
  it('refuse une unité d’une autre maison, un montant négatif et une pièce jointe non https', async () => {
    const base = { propertyId: w.property.id, category: 'Autre', description: 'Dépense', amount: 100, spentOn: '2026-11-12' };
    expect((await owner.post('/api/expenses', { ...base, unitId: w.otherUnit.id })).status).toBe(404); expect((await owner.post('/api/expenses', { ...base, amount: -1 })).status).toBe(400); expect((await owner.post('/api/expenses', { ...base, proofUrl: 'http://x.test/a.png' })).status).toBe(400);
  });
});
describe('paramètres, journal et occupations', () => {
  it('les paramètres sont lisibles par tous, modifiables par le propriétaire seul, et validés', async () => {
    expect((await tenant.get('/api/settings')).body.settings.platformName).toBe('Immo Gestion');
    const s = (await owner.get('/api/settings')).body.settings; expect((await owner.put('/api/settings', { ...s, platformName: 'Mon Parc', primaryColor: '#112233' })).body.settings.platformName).toBe('Mon Parc');
    expect((await tenant.get('/api/settings')).body.settings.primaryColor).toBe('#112233');
    expect((await owner.put('/api/settings', { ...s, primaryColor: 'rouge' })).status).toBe(400); expect((await tenant.put('/api/settings', s)).status).toBe(403);
  });
  it('le journal d’audit trace les actions sensibles, sans secret, et reste réservé au propriétaire', async () => {
    const id = (await owner.post('/api/units', { propertyId: w.property.id, number: 'Z9', type: 'Studio', rent: 80_000 })).body.unit.id; await owner.patch(`/api/units/${id}`, { rent: 85_000 });
    const e = (await owner.get('/api/audit?limit=100')).body.entries; expect(e.map((x: { action: string }) => x.action)).toEqual(expect.arrayContaining(['login', 'lease_created', 'unit_created', 'unit_updated']));
    expect(JSON.stringify(e)).not.toMatch(/passwordHash|Motdepasse1/); expect((await tenant.get('/api/audit')).status).toBe(403); expect((await owner.get('/api/audit?limit=1000')).status).toBe(400);
  });
  it('l’historique d’occupation d’une unité survit au départ du locataire', async () => {
    const leaseId = (await env.db.lease.findFirst())!.id; await owner.post(`/api/leases/${leaseId}/confirm-departure`, { departedOn: '2026-11-25' });
    await owner.post('/api/leases', { unitId: w.unit.id, tenant: { name: 'Nouveau', identifier: 'nouveau' }, startedOn: '2026-12-01', periodicity: 'MENSUELLE' });
    const h = (await owner.get(`/api/occupancies?unitId=${w.unit.id}`)).body.occupancies; expect(h).toHaveLength(2); expect(h.map((o: { current: boolean }) => o.current)).toEqual([true, false]); expect(h[1].tenant.name).toBe('Awa Sow'); expect(h[1].departedOn).toBeTruthy();
    expect((await tenant.get(`/api/occupancies?unitId=${w.unit.id}`)).status).toBe(401); // compte de l'ancien locataire désactivé
    const t2 = await mkUser(env.db, { role: 'TENANT', identifier: 'autre.loc' }); expect((await (await loggedIn(env, 'autre.loc')).get(`/api/occupancies?unitId=${w.unit.id}`)).status).toBe(403); void t2;
  });
  it('les notifications sont lisibles puis marquées lues', async () => {
    await owner.post('/api/announcements', { propertyId: w.property.id, title: 'Info', text: 'Message pour tous' });
    const n = await tenant.get('/api/notifications'); expect(n.body.unread).toBeGreaterThan(0); await tenant.post('/api/notifications/read-all'); expect((await tenant.get('/api/notifications')).body.unread).toBe(0);
  });
});
