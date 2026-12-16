import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { assign, loggedIn, makeEnv, mkUser, reset, world, Client, type TestEnv } from '../../../test/helpers.js';

let env: TestEnv, w: Awaited<ReturnType<typeof world>>, owner: Client, tenant: Client, agency: Client, leaseId: string, tenantId: string, assignmentId: string;
beforeAll(() => { env = makeEnv(); });
afterAll(() => env.db.$disconnect());
beforeEach(async () => {
  await reset(env.db); env.clock.now = new Date('2026-11-25T10:00:00Z'); w = await world(env);
  const t = await mkUser(env.db, { role: 'TENANT', identifier: 'awa', name: 'Awa Sow' }); tenantId = t.id;
  assignmentId = (await assign(env, w.property.id, w.agency.id, w.owner.id)).id;
  owner = await loggedIn(env, 'proprio'); agency = await loggedIn(env, 'agence'); tenant = await loggedIn(env, 'awa');
  leaseId = (await owner.post('/api/leases', { unitId: w.unit.id, tenant: { existingId: tenantId }, startedOn: '2026-09-16', periodicity: 'MENSUELLE' })).body.lease.id;
});
const lines = async (month: string) => env.db.installmentLine.findMany({ where: { installment: { leaseId, periodStart: new Date(month) } }, orderBy: { position: 'asc' } });
const detail = async () => (await owner.get(`/api/leases/${leaseId}`)).body;
const pay = (c: Client, body: object, h?: Record<string, string>) => c.post('/api/payments', { leaseId, mode: 'CASH', paidOn: '2026-11-25', ...body }, h);

describe('déclaration puis confirmation', () => {
  it('un paiement déclaré ne compte pas ; une fois confirmé il génère reçu, affectations et écriture au registre', async () => {
    const [rent] = await lines('2026-09-16');
    const d = await pay(tenant, { lines: [{ lineId: rent.id, amount: 150_000 }] }); expect(d.status).toBe(201); expect(d.body.payment).toMatchObject({ status: 'DECLARED', amount: 150_000, receiptNumber: null, declaredBy: { role: 'TENANT' } });
    expect((await detail()).installments[0].paid).toBe(0);
    const c = await owner.post(`/api/payments/${d.body.payment.id}/confirm`); expect(c.status).toBe(200); expect(c.body.payment).toMatchObject({ status: 'CONFIRMED', receiptNumber: 'R-2026-00001', confirmedBy: { role: 'OWNER' } });
    const inst = (await detail()).installments[0]; expect(inst.paid).toBe(150_000); expect(inst.status).toBe('PARTIAL');
    expect(inst.lines.map((l: { label: string; remaining: number }) => [l.label, l.remaining])).toEqual([['Loyer', 0], ['Eau', 5_000], ['Électricité', 12_000]]); // payer le loyer seul ne le rend pas impayé à cause des frais
    expect((await env.db.ledgerEntry.findMany({ where: { type: 'PAYMENT' } })).map((e) => e.amount)).toEqual([150_000]);
  });
  it('un montant seul est réparti sur les échéances les plus anciennes, loyer avant frais', async () => {
    await pay(owner, { amount: 167_000 + 22_000, record: true });
    const d = await detail();
    expect(d.installments[0].status).toBe('PAID');
    expect(d.installments[1].lines.map((l: { label: string; paid: number }) => [l.label, l.paid])).toEqual([['Loyer', 22_000], ['Eau', 0], ['Électricité', 0]]); // le reliquat va au loyer d'octobre, avant ses frais
  });
  it('règle plusieurs mois d’un coup : « payé jusqu’au »', async () => {
    const r = await pay(agency, { amount: 3 * 167_000, record: true }); expect(r.status).toBe(201);
    const d = await detail(); expect(d.lease.paidUntil.slice(0, 10)).toBe('2026-12-15'); expect(d.installments.slice(0, 3).every((i: { status: string }) => i.status === 'PAID')).toBe(true);
  });
  it('un paiement d’avance génère les échéances futures nécessaires, dans la limite de 24 périodes', async () => {
    expect((await pay(owner, { amount: 12 * 167_000 + 3 * 167_000, record: true })).status).toBe(201);
    expect((await detail()).lease.paidUntil.slice(0, 10)).toBe('2027-12-15');
    expect((await pay(owner, { amount: 100 * 167_000, record: true })).body.error.code).toBe('AMOUNT_EXCEEDS_SCHEDULE');
  });
  it('refuse dépassement, doublon, ligne d’un autre contrat, montants et dates invalides', async () => {
    const [rent] = await lines('2026-09-16'); const other = (await env.db.installmentLine.findFirst())!;
    expect((await pay(tenant, { lines: [{ lineId: rent.id, amount: 150_001 }] })).body.error.code).toBe('OVERPAYMENT');
    expect((await pay(tenant, { lines: [{ lineId: rent.id, amount: 1 }, { lineId: rent.id, amount: 1 }] })).body.error.code).toBe('DUPLICATE_LINE');
    const lease2 = (await owner.post('/api/leases', { unitId: w.unit2.id, tenant: { name: 'Autre Loc', identifier: 'autre' }, startedOn: '2026-10-01', periodicity: 'MENSUELLE' })).body.lease.id;
    const foreign = (await env.db.installmentLine.findFirst({ where: { installment: { leaseId: lease2 } } }))!;
    expect((await pay(tenant, { lines: [{ lineId: foreign.id, amount: 100 }] })).body.error.code).toBe('UNKNOWN_LINE');
    expect((await pay(tenant, { amount: -5 })).status).toBe(400);
    expect((await pay(tenant, { amount: 100, lines: [{ lineId: rent.id, amount: 1 }] })).status).toBe(400);
    expect((await pay(tenant, {})).status).toBe(400);
    expect((await pay(tenant, { amount: 100, paidOn: '2027-12-01' })).status).toBe(400);
    expect(other.id).toBeTruthy();
  });
  it('idempotence : la même clé ne crée jamais deux paiements', async () => {
    const [rent] = await lines('2026-09-16'), body = { lines: [{ lineId: rent.id, amount: 100_000 }] };
    const a = await pay(tenant, body, { 'Idempotency-Key': 'clef-unique-123' }), b = await pay(tenant, body, { 'Idempotency-Key': 'clef-unique-123' });
    expect(a.status).toBe(201); expect(b.status).toBe(200); expect(b.body.replayed).toBe(true); expect(b.body.payment.id).toBe(a.body.payment.id); expect(await env.db.payment.count()).toBe(1);
  });
});

describe('droits sur les paiements', () => {
  it('le locataire ne peut ni enregistrer, ni confirmer, ni rejeter, ni annuler', async () => {
    const [rent] = await lines('2026-09-16'); const d = await pay(tenant, { lines: [{ lineId: rent.id, amount: 1000 }] }); const id = d.body.payment.id;
    expect((await pay(tenant, { amount: 1000, record: true })).status).toBe(403);
    for (const a of ['confirm', 'reject', 'reverse']) expect((await tenant.post(`/api/payments/${id}/${a}`, { reason: 'test test' })).status).toBe(403);
  });
  it('un locataire ne peut pas payer ni lire le contrat d’un autre', async () => {
    await mkUser(env.db, { role: 'TENANT', identifier: 'intrus' }); const intrus = await loggedIn(env, 'intrus');
    expect((await pay(intrus, { amount: 1000 })).status).toBe(404);
    const [rent] = await lines('2026-09-16'); const p = (await pay(tenant, { lines: [{ lineId: rent.id, amount: 1000 }] })).body.payment.id;
    expect((await intrus.get(`/api/payments/${p}`)).status).toBe(404); expect((await intrus.get('/api/payments')).body.payments).toHaveLength(0);
  });
  it('l’agence affectée peut confirmer ; une fois retirée, plus du tout', async () => {
    const [rent] = await lines('2026-09-16'); const p = (await pay(tenant, { lines: [{ lineId: rent.id, amount: 1000 }] })).body.payment.id, p2 = (await pay(tenant, { lines: [{ lineId: rent.id, amount: 2000 }] })).body.payment.id;
    expect((await agency.post(`/api/payments/${p}/confirm`)).body.payment.confirmedBy.role).toBe('AGENCY');
    await owner.post(`/api/assignments/${assignmentId}/end`);
    expect((await agency.post(`/api/payments/${p2}/confirm`)).status).toBe(404); expect((await agency.get('/api/payments')).body.payments).toHaveLength(0);
  });
  it('seul le propriétaire annule un paiement confirmé', async () => {
    const id = (await pay(agency, { amount: 167_000, record: true })).body.payment.id;
    expect((await agency.post(`/api/payments/${id}/reverse`, { reason: 'erreur de saisie' })).status).toBe(403);
  });
});

describe('intégrité financière', () => {
  it('deux confirmations simultanées : une seule passe, une seule série d’affectations', async () => {
    const [rent] = await lines('2026-09-16'); const id = (await pay(tenant, { lines: [{ lineId: rent.id, amount: 150_000 }] })).body.payment.id;
    const res = await Promise.all([owner.post(`/api/payments/${id}/confirm`), agency.post(`/api/payments/${id}/confirm`)]);
    expect(res.map((r) => r.status).sort()).toEqual([200, 409]); expect(await env.db.paymentAllocation.count()).toBe(1); expect(await env.db.ledgerEntry.count({ where: { type: 'PAYMENT' } })).toBe(1);
  });
  it('deux paiements déclarés pour la même ligne : le second est refusé à la confirmation (aucun double paiement)', async () => {
    const [rent] = await lines('2026-09-16');
    const a = (await pay(tenant, { lines: [{ lineId: rent.id, amount: 150_000 }] })).body.payment.id, b = (await pay(tenant, { lines: [{ lineId: rent.id, amount: 150_000 }] })).body.payment.id;
    expect((await owner.post(`/api/payments/${a}/confirm`)).status).toBe(200);
    const r = await owner.post(`/api/payments/${b}/confirm`); expect(r.status).toBe(409); expect(r.body.error.code).toBe('PLAN_OUTDATED');
    expect((await detail()).installments[0].lines[0].paid).toBe(150_000);
  });
  it('rejeter est définitif ; un paiement rejeté ne peut plus être confirmé', async () => {
    const [rent] = await lines('2026-09-16'); const id = (await pay(tenant, { lines: [{ lineId: rent.id, amount: 1000 }] })).body.payment.id;
    expect((await owner.post(`/api/payments/${id}/reject`, { reason: 'Rien reçu' })).body.payment).toMatchObject({ status: 'REJECTED', rejectedReason: 'Rien reçu' });
    expect((await owner.post(`/api/payments/${id}/confirm`)).status).toBe(409);
  });
  it('l’annulation passe par une écriture inverse : le reste dû est rétabli, rien n’est effacé', async () => {
    const id = (await pay(owner, { amount: 167_000, record: true })).body.payment.id;
    expect((await detail()).installments[0].status).toBe('PAID');
    const r = await owner.post(`/api/payments/${id}/reverse`, { reason: 'Erreur de saisie' }); expect(r.status).toBe(200); expect(r.body.payment.status).toBe('REVERSED');
    expect((await detail()).installments[0].remaining).toBe(167_000);
    expect((await env.db.ledgerEntry.findMany({ where: { paymentId: id }, orderBy: { amount: 'desc' } })).map((e) => [e.type, e.amount])).toEqual([['PAYMENT', 167_000], ['REVERSAL', -167_000]]);
    expect((await env.db.paymentAllocation.findMany({ where: { paymentId: id } })).reduce((s, a) => s + a.amount, 0)).toBe(0);
    expect((await owner.post(`/api/payments/${id}/reverse`, { reason: 'Encore une fois' })).status).toBe(409);
  });
  it('la base refuse toute modification ou suppression des tables en ajout seul, même en SQL direct', async () => {
    await pay(owner, { amount: 167_000, record: true }); await tenant.post('/api/incidents', { unitId: w.unit.id, category: 'Plomberie', description: 'Fuite sous évier' });
    const inc = (await env.db.incident.findFirst())!; await owner.post(`/api/incidents/${inc.id}/comments`, { text: 'Pris en compte' });
    for (const t of ['LedgerEntry', 'PaymentAllocation', 'AuditLog', 'IncidentComment']) {
      await expect(env.db.$executeRawUnsafe(`DELETE FROM "${t}"`)).rejects.toThrow(/ajout seul/);
      await expect(env.db.$executeRawUnsafe(`UPDATE "${t}" SET "createdAt" = now()`)).rejects.toThrow(/ajout seul/);
    }
  });
  it('la base refuse deux contrats ouverts sur une unité et deux agences actives sur une maison', async () => {
    await expect(env.db.lease.create({ data: { unitId: w.unit.id, tenantId, startedOn: new Date(), periodicity: 'MENSUELLE', advanceAmount: 0, depositAmount: 0, createdById: w.owner.id } })).rejects.toThrow();
    const a2 = await mkUser(env.db, { role: 'AGENCY', identifier: 'agence2' });
    await expect(env.db.agencyAssignment.create({ data: { propertyId: w.property.id, agencyId: a2.id, assignedById: w.owner.id } })).rejects.toThrow();
  });
});

describe('notifications et signalements', () => {
  it('un paiement confirmé notifie en même temps le locataire, le propriétaire et l’agence', async () => {
    await pay(agency, { amount: 167_000, record: true });
    const n = await env.db.notification.findMany({ where: { type: 'payment' } });
    expect(new Set(n.map((x) => x.userId))).toEqual(new Set([tenantId, w.owner.id, w.agency.id]));
  });
  it('l’encaissement par l’agence est visible du propriétaire avec le rôle du confirmateur', async () => {
    await pay(agency, { amount: 167_000, record: true });
    const p = (await owner.get('/api/payments?status=CONFIRMED')).body.payments[0]; expect(p.confirmedBy).toMatchObject({ role: 'AGENCY' }); expect(p.declaredBy.role).toBe('AGENCY');
  });
  it('un signalement n’est jamais converti en paiement et ne modifie aucun solde', async () => {
    const r = await tenant.post('/api/payments/reports', { leaseId, amount: 150_000, paidOn: '2026-11-21', mode: 'CASH', description: 'Remis à l’agence, non enregistré' });
    expect(r.status).toBe(201); expect(await env.db.payment.count()).toBe(0); expect(await env.db.ledgerEntry.count({ where: { type: 'PAYMENT' } })).toBe(0); expect((await detail()).installments[0].paid).toBe(0);
    expect((await owner.get('/api/payments/reports')).body.reports).toHaveLength(1);
    expect((await tenant.post(`/api/payments/reports/${r.body.report.id}/resolve`, { status: 'RESOLVED' })).status).toBe(403);
    expect((await agency.post('/api/payments/reports', { leaseId, amount: 1, paidOn: '2026-11-21', mode: 'CASH', description: 'test' })).status).toBe(403);
    expect((await owner.post(`/api/payments/reports/${r.body.report.id}/resolve`, { status: 'RESOLVED' })).status).toBe(200);
    expect((await owner.post(`/api/payments/reports/${r.body.report.id}/resolve`, { status: 'DISMISSED' })).status).toBe(409);
    expect((await env.db.notification.findMany({ where: { type: 'payment_report' } })).map((n) => n.userId).sort()).toEqual([w.owner.id, w.agency.id].sort());
  });
});
