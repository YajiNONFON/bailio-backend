import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assign, loggedIn, makeEnv, mkUser, reset, world, type TestEnv } from '../../../test/helpers.js';

let env: TestEnv, w: Awaited<ReturnType<typeof world>>;
beforeAll(() => { env = makeEnv(); });
afterAll(() => env.db.$disconnect());
beforeEach(async () => { await reset(env.db); w = await world(env); });

describe('maisons et affectations d’agences', () => {
  it('le propriétaire crée et modifie une maison ; les entrées sont validées', async () => {
    const o = await loggedIn(env, 'proprio');
    const r = await o.post('/api/properties', { name: 'Cité Baobab', kind: 'Chambres', address: 'Randoulène', city: 'Thiès', dueDay: 5 }); expect(r.status).toBe(201); expect(r.body.property).toMatchObject({ unitCount: 0, agency: null, dueDay: 5 });
    expect((await o.post('/api/properties', { name: 'X', kind: 'Villa', address: 'a', city: 'b' })).status).toBe(400);
    expect((await o.post('/api/properties', { name: 'Maison ok', kind: 'Villa', address: 'adresse', city: 'ville', dueDay: 31 })).status).toBe(400);
    expect((await o.post('/api/properties', { name: 'Maison ok', kind: 'Villa', address: 'adresse', city: 'ville', photoUrl: 'javascript:alert(1)' })).status).toBe(400);
    expect((await o.patch(`/api/properties/${r.body.property.id}`, { city: 'Dakar' })).body.property.city).toBe('Dakar');
  });
  it('l’agence ne voit que ses maisons affectées, et le retrait est immédiat', async () => {
    const a = await loggedIn(env, 'agence'), o = await loggedIn(env, 'proprio');
    expect((await a.get('/api/properties')).body.properties).toHaveLength(0);
    const asg = await o.post('/api/assignments', { propertyId: w.property.id, agencyId: w.agency.id }); expect(asg.status).toBe(201);
    expect((await a.get('/api/properties')).body.properties.map((p: { id: string }) => p.id)).toEqual([w.property.id]);
    expect((await a.get(`/api/properties/${w.other.id}`)).status).toBe(404);
    expect((await a.get(`/api/units?propertyId=${w.property.id}`)).body.units).toHaveLength(2);
    expect((await o.post(`/api/assignments/${asg.body.assignment.id}/end`)).status).toBe(200);
    expect((await a.get('/api/properties')).body.properties).toHaveLength(0); expect((await a.get(`/api/units?propertyId=${w.property.id}`)).status).toBe(404);
    expect((await o.post(`/api/assignments/${asg.body.assignment.id}/end`)).status).toBe(409);
  });
  it('une seule agence active par maison ; l’historique des affectations est conservé et la réaffectation possible', async () => {
    const o = await loggedIn(env, 'proprio'), a2 = await mkUser(env.db, { role: 'AGENCY', identifier: 'agence2' });
    const first = await o.post('/api/assignments', { propertyId: w.property.id, agencyId: w.agency.id });
    expect((await o.post('/api/assignments', { propertyId: w.property.id, agencyId: a2.id })).body.error.code).toBe('ALREADY_ASSIGNED');
    await o.post(`/api/assignments/${first.body.assignment.id}/end`);
    expect((await o.post('/api/assignments', { propertyId: w.property.id, agencyId: a2.id })).status).toBe(201);
    const h = (await o.get(`/api/assignments?propertyId=${w.property.id}`)).body.assignments; expect(h).toHaveLength(2); expect(h.map((x: { status: string }) => x.status).sort()).toEqual(['ACTIVE', 'ENDED']);
    expect((await o.post('/api/assignments', { propertyId: w.other.id, agencyId: w.owner.id })).status).toBe(404); // seul un compte agence peut être affecté
    expect((await env.db.notification.findMany({ where: { type: 'assignment' } })).length).toBe(3);
  });
});

describe('unités', () => {
  it('création en lot : numérotation, mêmes caractéristiques, refus en cas de doublon (tout ou rien)', async () => {
    const o = await loggedIn(env, 'proprio');
    const r = await o.post('/api/units/bulk', { propertyId: w.other.id, count: 4, prefix: 'D', startAt: 1, type: 'Chambre', rent: 60_000, fees: [{ label: 'Eau', amount: 3_000 }] });
    expect(r.status).toBe(201); expect(r.body.units.map((u: { number: string }) => u.number)).toEqual(['D1', 'D2', 'D3', 'D4']); expect(r.body.units[0].fees).toEqual([{ label: 'Eau', amount: 3_000 }]);
    const clash = await o.post('/api/units/bulk', { propertyId: w.other.id, count: 3, prefix: 'D', startAt: 3, type: 'Chambre', rent: 60_000 }); expect(clash.status).toBe(409); expect(await env.db.unit.count({ where: { propertyId: w.other.id } })).toBe(5);
    expect((await o.post('/api/units/bulk', { propertyId: w.other.id, count: 101, type: 'Chambre', rent: 1 })).status).toBe(400);
  });
  it('modification en lot appliquée à toutes les unités ou à aucune ; statut d’une unité occupée protégé', async () => {
    const o = await loggedIn(env, 'proprio');
    const ok = await o.patch('/api/units/bulk', { ids: [w.unit.id, w.unit2.id], patch: { rent: 175_000, fees: [{ label: 'Poubelle', amount: 3_000 }] } }); expect(ok.status).toBe(200); expect(ok.body.units.every((u: { rent: number }) => u.rent === 175_000)).toBe(true);
    expect((await o.patch('/api/units/bulk', { ids: [w.unit.id, UUID0], patch: { rent: 1 } })).status).toBe(404); expect((await env.db.unit.findUnique({ where: { id: w.unit.id } }))!.rent).toBe(175_000);
    await o.post('/api/leases', { unitId: w.unit.id, tenant: { name: 'Awa Sow', identifier: 'awa' }, startedOn: '2026-09-16', periodicity: 'MENSUELLE' });
    expect((await o.patch(`/api/units/${w.unit.id}`, { status: 'EN_TRAVAUX' })).body.error.code).toBe('UNIT_OCCUPIED');
    expect((await o.patch(`/api/units/${w.unit2.id}`, { status: 'EN_TRAVAUX' })).body.unit.status).toBe('EN_TRAVAUX');
    expect((await o.patch(`/api/units/${w.unit2.id}`, { status: 'OCCUPEE' })).status).toBe(400); // jamais d'état « occupée » posé à la main
  });
  it('les agences et locataires ne modifient pas les unités', async () => {
    await assign(env, w.property.id, w.agency.id, w.owner.id); const a = await loggedIn(env, 'agence');
    expect((await a.patch(`/api/units/${w.unit.id}`, { rent: 1 })).status).toBe(403); expect((await a.post('/api/units/bulk', {})).status).toBe(403);
  });
});
const UUID0 = '00000000-0000-4000-8000-000000000000';
