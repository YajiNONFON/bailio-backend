import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assign, loggedIn, makeEnv, mkUser, reset, world, Client, type TestEnv } from '../../../test/helpers.js';

let env: TestEnv, w: Awaited<ReturnType<typeof world>>, owner: Client, tenantId: string, leaseId: string;
beforeAll(() => { env = makeEnv(); });
afterAll(() => env.db.$disconnect());
beforeEach(async () => {
  await reset(env.db); env.clock.now = new Date('2026-11-25T10:00:00Z'); w = await world(env); owner = await loggedIn(env, 'proprio');
  tenantId = (await mkUser(env.db, { role: 'TENANT', identifier: 'awa', name: 'Awa Sow' })).id;
  leaseId = (await owner.post('/api/leases', { unitId: w.unit.id, tenant: { existingId: tenantId }, startedOn: '2026-09-16', periodicity: 'MENSUELLE' })).body.lease.id;
  await owner.post('/api/payments', { leaseId, mode: 'CASH', paidOn: '2026-09-18', amount: 167_000, record: true });
  await owner.post('/api/payments', { leaseId, mode: 'MOBILE_MONEY', paidOn: '2026-10-20', amount: 150_000, record: true });
});

describe('bilan par locataire', () => {
  it('liste chaque période avec payé, reste dû, statut, date de règlement et reçu', async () => {
    const r = await owner.get(`/api/reports/tenant-ledger?tenantId=${tenantId}`); expect(r.status).toBe(200);
    const rows = r.body.leases[0].rows;
    expect(rows.map((x: { status: string }) => x.status)).toEqual(['PAID', 'PARTIAL', 'LATE', 'UPCOMING']);
    expect(rows[0]).toMatchObject({ period: 'Septembre 2026', total: 167_000, paid: 167_000, remaining: 0, paidOn: '2026-09-18', mode: 'CASH', receipt: 'R-2026-00001' });
    expect(rows[1]).toMatchObject({ rent: 150_000, fees: 17_000, paid: 150_000, remaining: 17_000 });
    expect(r.body.leases[0].totals).toEqual({ total: 4 * 167_000, paid: 317_000, remaining: 4 * 167_000 - 317_000 });
  });
  it('le locataire lit son propre bilan, pas celui d’un autre', async () => {
    const t = await loggedIn(env, 'awa'); expect((await t.get(`/api/reports/tenant-ledger?tenantId=${tenantId}`)).status).toBe(200);
    expect((await t.get(`/api/reports/tenant-ledger?tenantId=${w.owner.id}`)).status).toBe(404);
  });
  it('l’export CSV est servi en pièce jointe et neutralise les formules', async () => {
    await env.db.user.update({ where: { id: tenantId }, data: { name: '=2+2 Awa' } });
    const r = await owner.get(`/api/reports/tenant-ledger?tenantId=${tenantId}&format=csv`);
    expect(r.headers['content-type']).toContain('text/csv'); expect(r.headers['content-disposition']).toContain('attachment'); expect(r.text).toContain(`"'=2+2 Awa"`); expect(r.text).not.toContain('"=2+2');
  });
});
describe('bilan mensuel d’une maison', () => {
  it('regroupe chaque mois et chaque locataire avec totaux', async () => {
    const r = await owner.get(`/api/reports/property-monthly?propertyId=${w.property.id}`); expect(r.status).toBe(200);
    expect(r.body.months.map((m: { month: string }) => m.month)).toEqual(['2026-12', '2026-11', '2026-10', '2026-09']);
    const sep = r.body.months.find((m: { month: string }) => m.month === '2026-09'); expect(sep.rows[0]).toMatchObject({ tenant: 'Awa Sow', unit: 'B3', status: 'PAID' }); expect(sep.totals).toEqual({ total: 167_000, paid: 167_000, remaining: 0 });
  });
  it('est limité au périmètre : agence non affectée refusée, affectée acceptée, locataire refusé', async () => {
    const a = await loggedIn(env, 'agence'); expect((await a.get(`/api/reports/property-monthly?propertyId=${w.property.id}`)).status).toBe(404);
    await assign(env, w.property.id, w.agency.id, w.owner.id); expect((await a.get(`/api/reports/property-monthly?propertyId=${w.property.id}`)).status).toBe(200);
    expect((await (await loggedIn(env, 'awa')).get(`/api/reports/property-monthly?propertyId=${w.property.id}`)).status).toBe(403);
  });
});
describe('synthèse financière', () => {
  it('sépare loyers, frais, impayés, dépenses ; avances et cautions restent hors revenus', async () => {
    await owner.post('/api/expenses', { propertyId: w.property.id, category: 'Plomberie', description: 'Siphon', amount: 45_000, spentOn: '2026-10-12' });
    const r = await owner.get('/api/reports/summary?from=2026-09-01&to=2026-11-30'); expect(r.status).toBe(200);
    const row = r.body.rows.find((x: { propertyName: string }) => x.propertyName === 'Résidence Téranga');
    expect(row).toMatchObject({ expected: 3 * 167_000, rentCollected: 300_000, feesCollected: 17_000, unpaid: 3 * 167_000 - 317_000, expenses: 45_000, result: 300_000 + 17_000 - 45_000 });
    expect(r.body.outsideRevenue).toMatchObject({ advancesReceived: 450_000, depositsReceived: 150_000 }); // jamais ajoutées aux revenus
    expect(r.body.totals.result).toBe(272_000);
  });
  it('masque les dépenses du propriétaire à l’agence', async () => {
    await assign(env, w.property.id, w.agency.id, w.owner.id); await owner.post('/api/expenses', { propertyId: w.property.id, category: 'Autre', description: 'Secret du propriétaire', amount: 10_000, spentOn: '2026-10-12' });
    const r = await (await loggedIn(env, 'agence')).get('/api/reports/summary?from=2026-09-01&to=2026-11-30');
    expect(r.body.rows[0].expenses).toBeNull(); expect(r.body.rows[0].result).toBeNull(); expect(r.body.totals.expenses).toBeNull();
  });
  it('rejette une période inversée et les dates invalides', async () => {
    expect((await owner.get('/api/reports/summary?from=2026-12-01&to=2026-01-01')).status).toBe(400); expect((await owner.get('/api/reports/summary?from=hier&to=demain')).status).toBe(400);
  });
});
describe('tableaux de bord', () => {
  it('propriétaire : indicateurs, trésorerie sur 12 mois, retards, avances hors revenus', async () => {
    const r = await owner.get('/api/dashboard'); expect(r.status).toBe(200); expect(r.body.role).toBe('OWNER');
    expect(r.body.kpis).toMatchObject({ activeTenants: 1, overdueTenants: 1 }); expect(r.body.cashflow).toHaveLength(12);
    expect(Object.fromEntries(r.body.cashflow.map((c: { month: string; income: number }) => [c.month, c.income]))).toMatchObject({ '2026-09': 167_000, '2026-10': 150_000, '2026-11': 0 }); expect(r.body.lateTenants[0]).toMatchObject({ name: 'Awa Sow', periodsLate: 2, amount: 184_000 }); expect(r.body.outsideRevenue).toEqual({ advancesReceived: 450_000, depositsReceived: 150_000 });
    expect(r.body.properties.find((p: { id: string }) => p.id === w.property.id)).toMatchObject({ units: 2, occupied: 1, late: 1 });
  });
  it('agence : uniquement ses maisons, sans dépenses', async () => {
    await assign(env, w.property.id, w.agency.id, w.owner.id); await owner.post('/api/expenses', { propertyId: w.property.id, category: 'Autre', description: 'Dépense', amount: 10_000, spentOn: '2026-11-02' });
    const r = await (await loggedIn(env, 'agence')).get('/api/dashboard'); expect(r.body.properties.map((p: { id: string }) => p.id)).toEqual([w.property.id]); expect(r.body.cashflow.every((c: { expenses: number }) => c.expenses === 0)).toBe(true);
  });
  it('locataire : ses logements, prochaine échéance, projection d’avance distincte de l’avance reçue', async () => {
    const r = await (await loggedIn(env, 'awa')).get('/api/dashboard'); expect(r.body.role).toBe('TENANT'); expect(r.body.leases).toHaveLength(1);
    expect(r.body.leases[0]).toMatchObject({ property: 'Résidence Téranga', unit: 'B3', overduePeriods: 2, advance: { initial: 450_000, unpaid: 184_000, projected: 266_000, shortfall: 0 } }); // l'avance reçue (450 000) reste inchangée ; seule la projection baisse
    expect(r.body.leases[0].nextDue.total).toBeGreaterThan(0); expect(r.body.recentPayments).toHaveLength(2);
  });
});
