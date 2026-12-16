import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PASSWORD, assign, loggedIn, makeEnv, mkUser, reset, world, Client, type TestEnv } from '../../../test/helpers.js';

let env: TestEnv, w: Awaited<ReturnType<typeof world>>, owner: Client;
beforeAll(() => { env = makeEnv(); });
beforeEach(async () => { await reset(env.db); env.clock.now = new Date('2026-11-25T10:00:00Z'); w = await world(env); owner = await loggedIn(env, 'proprio'); });
afterAll(() => env.db.$disconnect());
const lease = (unitId: string, extra: object = {}, tenant: object = { name: 'Awa Sow', identifier: 'awa.sow', phone: '+221770000000' }) => ({ unitId, tenant, startedOn: '2026-09-16', periodicity: 'MENSUELLE', ...extra });

describe('création d’un contrat', () => {
  it('crée le locataire (mot de passe à usage unique), les conditions, l’échéancier, l’occupation et le registre d’entrée', async () => {
    const r = await owner.post('/api/leases', lease(w.unit.id));
    expect(r.status).toBe(201);
    expect(r.body.oneTimePassword).toHaveLength(10);
    expect(r.body.installments.map((i: { periodStart: string }) => i.periodStart.slice(0, 10))).toEqual(['2026-09-16', '2026-10-16', '2026-11-16', '2026-12-16']);
    expect(r.body.installments[0].lines.map((l: { label: string; amount: number }) => [l.label, l.amount])).toEqual([['Loyer', 150_000], ['Eau', 5_000], ['Électricité', 12_000]]);
    expect(r.body.lease).toMatchObject({ advance: { initial: 450_000 }, depositAmount: 150_000, status: 'ACTIVE', rent: 150_000 });
    expect((await env.db.unit.findUnique({ where: { id: w.unit.id } }))!.status).toBe('OCCUPEE');
    expect((await env.db.occupancy.findMany()).length).toBe(1);
    expect((await env.db.ledgerEntry.findMany({ orderBy: { amount: 'desc' } })).map((e) => [e.type, e.amount])).toEqual([['ADVANCE_IN', 450_000], ['DEPOSIT_IN', 150_000]]);
    const tenant = await env.db.user.findUnique({ where: { identifier: 'awa.sow' } });
    expect(tenant).toMatchObject({ role: 'TENANT', mustChangePassword: true }); expect(tenant!.passwordHash).not.toContain(r.body.oneTimePassword);
    const first = await new Client(env.app).login('awa.sow', r.body.oneTimePassword); expect(first.status).toBe(200); expect(first.body.user.mustChangePassword).toBe(true);
  });
  it('enregistre les conditions d’entrée comme dues quand « déjà payées » est décoché', async () => {
    await owner.post('/api/leases', lease(w.unit.id, { entryPaid: false })); expect(await env.db.ledgerEntry.count()).toBe(0);
  });
  it('refuse un second contrat sur une unité occupée', async () => {
    expect((await owner.post('/api/leases', lease(w.unit.id))).status).toBe(201);
    const r = await owner.post('/api/leases', lease(w.unit.id, {}, { name: 'Autre', identifier: 'autre.loc' })); expect(r.status).toBe(409); expect(r.body.error.code).toBe('UNIT_NOT_AVAILABLE');
  });
  it('deux créations simultanées sur la même unité : une seule réussit', async () => {
    const res = await Promise.all([owner.post('/api/leases', lease(w.unit.id)), owner.post('/api/leases', lease(w.unit.id, {}, { name: 'Autre', identifier: 'autre.loc' }))]);
    expect(res.map((r) => r.status).sort()).toEqual([201, 409]); expect(await env.db.lease.count()).toBe(1);
  });
  it('un identifiant déjà pris est refusé sans créer de contrat', async () => {
    await mkUser(env.db, { role: 'TENANT', identifier: 'awa.sow' });
    const r = await owner.post('/api/leases', lease(w.unit.id)); expect(r.status).toBe(409); expect(await env.db.lease.count()).toBe(0);
    expect((await env.db.unit.findUnique({ where: { id: w.unit.id } }))!.status).toBe('LIBRE');
  });
  it('un contrat annuel a une date de fin et des périodes d’un an', async () => {
    const r = await owner.post('/api/leases', lease(w.unit.id, { periodicity: 'ANNUELLE', startedOn: '2026-04-01' }));
    expect(r.body.lease.endsOn.slice(0, 10)).toBe('2027-03-31'); expect(r.body.installments[0].lines[0].amount).toBe(1_800_000);
  });
  it('valide les entrées (date, périodicité, champs inconnus)', async () => {
    expect((await owner.post('/api/leases', lease(w.unit.id, { startedOn: '16/09/2026' }))).status).toBe(400);
    expect((await owner.post('/api/leases', lease(w.unit.id, { periodicity: 'HEBDO' }))).status).toBe(400);
    expect((await owner.post('/api/leases', lease(w.unit.id, { isAdmin: true }))).status).toBe(400);
    expect((await owner.post('/api/leases', lease(w.unit.id, { endsOn: '2026-01-01' }))).status).toBe(422);
  });
});

describe('règles par défaut et paramètres', () => {
  it('applique le jour d’échéance par défaut de la maison, sauf si le contrat le précise (null = date d’entrée)', async () => {
    await env.db.property.update({ where: { id: w.property.id }, data: { dueDay: 5 } });
    const a = await owner.post('/api/leases', lease(w.unit.id));
    expect(a.body.installments[0].dueOn.slice(0, 10)).toBe('2026-10-05'); expect(a.body.lease.dueDay).toBe(5);
    const b = await owner.post('/api/leases', lease(w.unit2.id, { dueDay: null }, { name: 'Autre', identifier: 'autre.loc' }));
    expect(b.body.installments[0].dueOn.slice(0, 10)).toBe('2026-09-16'); expect(b.body.lease.dueDay).toBeNull();
  });
  it('refuse une périodicité désactivée dans les paramètres', async () => {
    const s = (await owner.get('/api/settings')).body.settings;
    await owner.put('/api/settings', { ...s, periodicities: { ...s.periodicities, ANNUELLE: false } });
    expect((await owner.post('/api/leases', lease(w.unit.id, { periodicity: 'ANNUELLE' }))).body.error.code).toBe('PERIODICITY_DISABLED');
    expect((await owner.post('/api/leases', lease(w.unit.id))).status).toBe(201);
  });
});

describe('périmètre des agences', () => {
  it('une agence non affectée ne peut pas créer de contrat ; affectée, elle le peut ; après retrait, plus rien', async () => {
    const a = await loggedIn(env, 'agence');
    expect((await a.post('/api/leases', lease(w.unit.id))).status).toBe(404);
    const asg = await assign(env, w.property.id, w.agency.id, w.owner.id);
    const ok = await a.post('/api/leases', lease(w.unit.id)); expect(ok.status).toBe(201);
    expect((await a.get('/api/leases')).body.leases).toHaveLength(1);
    expect((await a.post('/api/leases', lease(w.otherUnit.id, {}, { name: 'X Y', identifier: 'x.y' }))).status).toBe(404);
    await owner.post(`/api/assignments/${asg.id}/end`);
    expect((await a.get('/api/leases')).body.leases).toHaveLength(0);
    expect((await a.get(`/api/leases/${ok.body.lease.id}`)).status).toBe(404);
  });
  it('un locataire ne voit que ses contrats', async () => {
    const t1 = await mkUser(env.db, { role: 'TENANT', identifier: 'loc1' }), t2 = await mkUser(env.db, { role: 'TENANT', identifier: 'loc2' });
    const l1 = await owner.post('/api/leases', lease(w.unit.id, {}, { existingId: t1.id })), l2 = await owner.post('/api/leases', lease(w.unit2.id, {}, { existingId: t2.id }));
    const c1 = await loggedIn(env, 'loc1');
    expect((await c1.get('/api/leases')).body.leases.map((l: { id: string }) => l.id)).toEqual([l1.body.lease.id]);
    expect((await c1.get(`/api/leases/${l2.body.lease.id}`)).status).toBe(404);
    expect((await c1.post('/api/leases', lease(w.unit.id))).status).toBe(403);
  });
});

describe('vie du contrat', () => {
  it('préavis : le contrat est « en fin », l’unité reste occupée (départ en cours)', async () => {
    const id = (await owner.post('/api/leases', lease(w.unit.id))).body.lease.id;
    const r = await owner.post(`/api/leases/${id}/notice`, { expectedDepartureOn: '2026-12-31' });
    expect(r.status).toBe(200); expect(r.body.lease.status).toBe('ENDING');
    expect((await env.db.unit.findUnique({ where: { id: w.unit.id } }))!.status).toBe('DEPART_EN_COURS');
    expect((await owner.post(`/api/leases/${id}/notice`, { expectedDepartureOn: '2026-12-31' })).status).toBe(409);
  });
  it('changement de loyer : jamais rétroactif, anciennes conditions conservées, échéances futures régénérées', async () => {
    const id = (await owner.post('/api/leases', lease(w.unit.id))).body.lease.id;
    const r = await owner.post(`/api/leases/${id}/rent-change`, { newRent: 160_000, reason: 'Accord' });
    expect(r.status).toBe(200);
    expect(r.body.terms).toHaveLength(2); expect(r.body.terms[1].effectiveOn.slice(0, 10)).toBe('2026-12-16');
    expect(r.body.installments.map((i: { lines: { amount: number }[] }) => i.lines[0].amount)).toEqual([150_000, 150_000, 150_000, 160_000]);
    expect(r.body.lease.rent).toBe(150_000); // le mois en cours garde l'ancien loyer
    expect((await (await loggedIn(env, 'agence')).post(`/api/leases/${id}/rent-change`, { newRent: 1 })).status).toBe(403);
  });
  it('un loyer déjà réglé n’est jamais réécrit par un changement de loyer', async () => {
    const id = (await owner.post('/api/leases', lease(w.unit.id))).body.lease.id;
    const line = (await env.db.installmentLine.findMany({ where: { installment: { leaseId: id, periodStart: new Date('2026-12-16') }, type: 'RENT' } }))[0];
    await owner.post('/api/payments', { leaseId: id, mode: 'CASH', paidOn: '2026-11-25', lines: [{ lineId: line.id, amount: 150_000 }], record: true });
    const r = await owner.post(`/api/leases/${id}/rent-change`, { newRent: 160_000 });
    expect(r.body.installments[3].lines[0].amount).toBe(150_000);
  });
  it('contrat à durée déterminée : le loyer ne change qu’au renouvellement, qui garde l’historique', async () => {
    const id = (await owner.post('/api/leases', lease(w.unit.id, { periodicity: 'ANNUELLE', startedOn: '2026-04-01' }))).body.lease.id;
    expect((await owner.post(`/api/leases/${id}/rent-change`, { newRent: 170_000 })).body.error.code).toBe('RENT_CHANGE_AT_RENEWAL');
    expect((await owner.post(`/api/leases/${id}/renew`, { newEndsOn: '2027-03-01' })).status).toBe(422);
    const r = await owner.post(`/api/leases/${id}/renew`, { newEndsOn: '2028-03-31', rent: 170_000 });
    expect(r.status).toBe(200); expect(r.body.terms).toHaveLength(2); expect(r.body.terms[1].effectiveOn.slice(0, 10)).toBe('2027-04-01'); expect(await env.db.lease.count()).toBe(1);
  });
  it('contrat échu mais locataire présent : signalé, sans décision automatique', async () => {
    const id = (await owner.post('/api/leases', lease(w.unit.id, { periodicity: 'ANNUELLE', startedOn: '2025-09-01' }))).body.lease.id;
    const r = await owner.get(`/api/leases/${id}`); expect(r.body.lease.expiredStillOccupied).toBe(true); expect(r.body.lease.status).toBe('ACTIVE');
    expect((await env.db.unit.findUnique({ where: { id: w.unit.id } }))!.status).toBe('OCCUPEE');
  });
});

describe('départ effectif et décompte', () => {
  it('l’aperçu et le décompte définitif suivent la règle avance − impayés ; l’unité n’est libérée qu’à la confirmation', async () => {
    const created = await owner.post('/api/leases', lease(w.unit.id)); const id = created.body.lease.id;
    const prev = await owner.get(`/api/leases/${id}/exit-preview?repairs=25000`);
    expect(prev.body.settlement).toMatchObject({ advance: 450_000, unpaidRent: 450_000, unpaidFees: 51_000, advanceApplied: 450_000, tenantOwes: 51_000, depositRetained: 25_000, depositRefund: 125_000 });
    expect((await env.db.unit.findUnique({ where: { id: w.unit.id } }))!.status).toBe('OCCUPEE');
    expect((await (await loggedIn(env, 'agence')).post(`/api/leases/${id}/confirm-departure`, { departedOn: '2026-11-25' })).status).toBe(403);
    const r = await owner.post(`/api/leases/${id}/confirm-departure`, { departedOn: '2026-11-25', repairs: 25_000, notes: 'RAS' });
    expect(r.status).toBe(200); expect(r.body.computed.netToTenant).toBe(125_000 - 51_000); expect(r.body.lease.status).toBe('CLOSED');
    expect((await env.db.unit.findUnique({ where: { id: w.unit.id } }))!.status).toBe('LIBRE');
    expect((await env.db.exitSettlement.findUnique({ where: { leaseId: id } }))).toMatchObject({ advanceApplied: 450_000, tenantOwes: 51_000, depositRefund: 125_000 });
    expect((await env.db.ledgerEntry.findMany({ where: { type: 'ADVANCE_IN' } }))[0].amount).toBe(450_000); // l'avance reçue reste inchangée
    expect((await env.db.ledgerEntry.findMany({ where: { type: 'ADVANCE_APPLIED' } }))[0].amount).toBe(-450_000);
    expect((await env.db.installment.findMany({ where: { leaseId: id, cancelled: true } })).length).toBe(1); // l'échéance de décembre est annulée
    expect((await env.db.occupancy.findFirst({ where: { leaseId: id } }))!.departedOn).not.toBeNull();
    expect((await env.db.user.findUnique({ where: { identifier: 'awa.sow' } }))!.active).toBe(false);
    expect((await owner.post(`/api/leases/${id}/confirm-departure`, { departedOn: '2026-11-25' })).status).toBe(409);
    expect((await owner.post('/api/leases', lease(w.unit.id, {}, { name: 'Nouveau', identifier: 'nouveau.loc' }))).status).toBe(201); // l'unité peut être relouée
    expect(await env.db.lease.count()).toBe(2); // l'historique est conservé
  });
});
